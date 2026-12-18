import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { release } from 'node:os';
import sharp from 'sharp';
import { projectSchema, type Project, type Scene } from '../shared/project';
import { assertSeparateOutput, projectVisualFiles, resolveFfmpeg } from './media-files';
import { prepareAudioMix } from './audio/mix';
import { assertMediaReport, checkProjectMedia } from './media-check';
export { assertMedia, AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, resolveFfmpeg } from './media-files';
import { compileSceneCaptions, compileProjectCaptions, sceneFrameCount } from '../shared/captions';
import { cameraAt, cameraFilter, DISSOLVE_FRAMES } from '../shared/camera';
import { cropWindow } from '../shared/image-crop';
import type { TaskPhase } from '../shared/recovery';
import { fileDigest, RenderCache } from './render-cache';
import { captionSvg } from '../shared/caption-style';
import { watermarkSvg } from '../shared/branding';
import { assertDiskBudget, DISK_RESERVE, exportBudget } from './resources';
import { videoInput } from './video-clips';
import { videoSourceDuration } from '../shared/video-clip';
export { captionSvg } from '../shared/caption-style';

export interface RenderOptions {
  diskAvailable?: (directory: string) => Promise<number>;
  project: Project;
  outputPath: string;
  signal: AbortSignal;
  onProgress: (percent: number, message: string) => void;
  ffmpegPath?: string;
  size?: { width: number; height: number };
  onPhase?(phase: TaskPhase): Promise<void>;
  cacheDirectory?: string;
  onCache?(event: { scene: number; result: 'reused' | 'saved' | 'unavailable' }): void;
}

export class ExportCancelled extends Error {
  constructor() { super('已取消导出'); this.name = 'ExportCancelled'; }
}

const diskFullMessage = '处理过程中磁盘空间不足。请释放空间或选择其他磁盘，再试一次。';

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw new ExportCancelled();
}

/** 运镜和字幕都按输出帧编号工作，先变速并采样到项目帧率，补齐片尾舍入差。 */
function clipTimeline(scene: Scene): string {
  if (!scene.video) return '';
  const sourceDuration = videoSourceDuration(scene.duration, scene.video.speed);
  return `trim=duration=${sourceDuration},settb=1/900000,setpts=(PTS-STARTPTS)/${scene.video.speed},`
    + `fps=30,tpad=stop_mode=clone:stop=4,trim=end_frame=${sceneFrameCount(scene.duration)},`;
}

export async function runFfmpeg(binary: string, args: string[], options: {
  signal: AbortSignal;
  cwd: string;
  duration: number;
  progress: (fraction: number) => void;
}): Promise<void> {
  checkAbort(options.signal);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, ['-nostdin', '-hide_banner', '-loglevel', 'warning', '-y', '-progress', 'pipe:1', '-nostats', ...args], {
      cwd: options.cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: false,
    });
    let stderr = '';
    let stdout = '';
    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      child.kill('SIGTERM');
      killTimer ??= setTimeout(() => child.kill('SIGKILL'), 1500);
      killTimer.unref();
    };
    const timeout = setTimeout(() => { timedOut = true; stop(); }, 60 * 60 * 1000);
    timeout.unref();
    options.signal.addEventListener('abort', stop, { once: true });
    if (options.signal.aborted) stop();
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      const lines = stdout.split('\n');
      stdout = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const value = Number(line.slice(12));
          if (Number.isFinite(value)) options.progress(Math.max(0, Math.min(1, value / 1_000_000 / options.duration)));
        }
      }
    });
    child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-8000); });
    const cleanup = () => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      options.signal.removeEventListener('abort', stop);
    };
    child.once('error', (error) => { cleanup(); reject(new Error(`无法启动 FFmpeg：${error.message}`)); });
    child.once('close', (code) => {
      cleanup();
      if (options.signal.aborted) reject(new ExportCancelled());
      else if (timedOut) reject(new Error('媒体处理超时，请减少分镜数量或降低分辨率。'));
      else if (code !== 0) {
        const failure = new Error(`FFmpeg 处理失败：\n${stderr || `退出码 ${code}`}`);
        reject(/No space left on device\s*$/imu.test(stderr) ? new Error(diskFullMessage, { cause: failure }) : failure);
      }
      else resolve();
    });
  });
}

export async function exportVideo(options: RenderOptions): Promise<string> {
  const parsed = projectSchema.parse(options.project);
  const project: Project = { ...parsed, scenes: parsed.scenes.map((scene): Scene => ({ ...scene, duration: Math.round(scene.duration * 30) / 30 })) };
  checkAbort(options.signal);
  if (project.captions) compileProjectCaptions(project);
  if (!path.isAbsolute(options.outputPath) || path.extname(options.outputPath).toLowerCase() !== '.mp4') {
    throw new Error('导出目标必须是本地 MP4 文件。');
  }
  const visualFiles = projectVisualFiles(project);
  await assertSeparateOutput(options.outputPath, visualFiles);
  await options.onPhase?.('validating');
  const effectDurations = new Map<string, number>();
  try { assertMediaReport(await checkProjectMedia(project, { signal: options.signal, ffmpegPath: options.ffmpegPath, effectDurations })); }
  catch (error) { checkAbort(options.signal); throw error; }
  const binary = options.ffmpegPath ?? await resolveFfmpeg();
  const short = project.resolution === '1080p' ? 1080 : 720;
  const long = project.resolution === '1080p' ? 1920 : 1280;
  const { width, height } = options.size ?? (project.aspect === 'portrait' ? { width: short, height: long } : { width: long, height: short });
  const cache = options.cacheDirectory ? new RenderCache(options.cacheDirectory) : undefined;
  const engine = cache ? await fileDigest(binary, options.signal) : '';
  if (![width, height].every((value) => Number.isInteger(value) && value >= 160 && value <= 1920 && value % 2 === 0)) {
    throw new Error('视频尺寸必须是 160–1920 范围内的偶数。');
  }
  const outputDirectory = path.dirname(options.outputPath);
  let workDirectory: string | undefined;
  const total = project.scenes.reduce((sum, scene) => sum + scene.duration, 0);
  let completed = 0;
  let lastPercent = -1;
  const report = (percent: number, message: string) => {
    const next = Math.max(lastPercent, Math.min(100, Math.floor(percent)));
    if (next !== lastPercent) { lastPercent = next; options.onProgress(next, message); }
  };
  try {
    await mkdir(outputDirectory, { recursive: true });
    await assertDiskBudget(outputDirectory, exportBudget(project, width, height), options.diskAvailable);
    const work = await mkdtemp(path.join(outputDirectory, '.yingxu-export-'));
    workDirectory = work;
    await options.onPhase?.('rendering');
    checkAbort(options.signal);
    report(0, '准备素材');
    const watermark = project.watermark?.enabled ? path.join(work, 'watermark.png') : null;
    if (watermark) await sharp(Buffer.from(watermarkSvg(project.watermark!, width, height))).png().toFile(watermark);
    const watermarkHash = watermark ? await fileDigest(watermark, options.signal) : '';
    const segmentNames: string[] = [];
    for (const [index, scene] of project.scenes.entries()) {
      checkAbort(options.signal);
      await assertDiskBudget(work, DISK_RESERVE, options.diskAvailable);
      const name = `scene-${String(index).padStart(3, '0')}.mp4`;
      segmentNames.push(name);
      const captions = project.captions ? compileSceneCaptions(scene, project.narrationMode, project.captionStyle) : [];
      const normalizedImage = path.join(work, `image-${index}.png`);
      if (!scene.video) {
        const source = sharp(scene.imagePath!, { limitInputPixels: 80_000_000 }).autoOrient();
        if (scene.imageCrop) {
          const { autoOrient } = await source.metadata();
          source.extract(cropWindow(autoOrient.width, autoOrient.height, width / height, scene.imageCrop));
        }
        await source.resize(width, height, { fit: scene.imageCrop ? 'fill' : 'cover' }).png().toFile(normalizedImage);
      }
      checkAbort(options.signal);
      const input = scene.video ? videoInput(scene.video.path, scene.video.start) : ['-loop', '1', '-framerate', '30', '-i', normalizedImage];
      const overlays: { x: number; y: number }[] = [];
      const captionHashes: string[] = [];
      for (const [cueIndex, cue] of captions.entries()) {
        checkAbort(options.signal);
        const captionPath = path.join(work, `caption-${index}-${cueIndex}.png`);
        // 静态单帧输入，不循环解码整幅透明画布；仅保留有字区域降低多条字幕内存。
        const { data, info } = await sharp(Buffer.from(captionSvg(cue.text, width, height, project.captionStyle))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        let left = width; let right = -1; let top = height; let bottom = -1;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * info.channels + 3]) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
        }
        if (right < 0) throw new Error(`分镜 ${index + 1} 的第 ${cueIndex + 1} 条字幕无法绘制。`);
        await sharp(data, { raw: info }).extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toFile(captionPath);
        if (cache) captionHashes.push(await fileDigest(captionPath, options.signal));
        overlays.push({ x: left, y: top });
        input.push('-framerate', '30', '-i', captionPath);
      }
      // 叠化保留既有音频／字幕时间轴：前镜尾帧在后镜前 9 帧逐渐透明，不缩短片长。
      const previousFrame = project.transition === 'dissolve' && index > 0 ? path.join(work, `previous-${index}.png`) : null;
      if (previousFrame) {
        const previous = project.scenes[index - 1]; const frames = sceneFrameCount(previous.duration);
        const point = previous.camera ? cameraAt(previous.camera, frames - 1, frames) : { zoom: previous.motion === 'zoom' ? Math.min(1 + (frames - 1) * 0.0004, 1.08) : 1, x: 0.5, y: 0.5 };
        const previousInput = previous.video ? videoInput(previous.video.path, previous.video.start) : ['-i', path.join(work, `image-${index - 1}.png`)];
        const tail = previous.video ? `${clipTimeline(previous)}trim=start_frame=${frames - 1},setpts=PTS-STARTPTS,` : '';
        await runFfmpeg(binary, [...previousInput, '-an', '-vf', `${tail}scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1${cameraFilter({ from: point, to: point }, 1, width, height)}`, '-frames:v', '1', previousFrame], { signal: options.signal, cwd: work, duration: 1 / 30, progress() {} });
      }
      const previousHash = previousFrame && cache ? await fileDigest(previousFrame, options.signal) : '';
      // 使用实际栅格字幕指纹，字体安装变化也会失效；音轨每次重新合成。
      const key = cache ? createHash('sha256').update(JSON.stringify({ version: scene.video ? 5 : 4, engine, os: release(), sharp: sharp.versions,
        image: await fileDigest(scene.video?.path ?? normalizedImage, options.signal), ...(scene.video ? { videoStart: scene.video.start, videoSpeed: scene.video.speed } : {}), width, height, duration: scene.duration,
          motion: scene.motion, transition: project.transition, captions, captionHashes, overlays, ...(scene.camera ? { camera: scene.camera } : {}), ...(previousFrame ? { previousHash, dissolveFrames: DISSOLVE_FRAMES } : {}), ...(watermark ? { watermarkHash } : {}) })).digest('hex') : '';
      if (cache && await cache.restore(key, path.join(work, name), options.signal, () => runFfmpeg(binary,
        ['-xerror', '-i', name, '-map', '0:v:0', '-f', 'null', '-'],
        { signal: options.signal, cwd: work, duration: scene.duration, progress: () => undefined }))) {
        completed += scene.duration; options.onCache?.({ scene: index, result: 'reused' });
        report(completed / total * 85, `复用已核验分镜 ${index + 1}/${project.scenes.length}`); continue;
      }
      const base = `${clipTimeline(scene)}scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
      const motion = scene.camera ? cameraFilter(scene.camera, sceneFrameCount(scene.duration), width, height) : scene.motion === 'zoom'
        ? `,zoompan=z='min(1+on*0.0004,1.08)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${width}x${height}:fps=30`
        : '';
      const fade = project.transition === 'fade'
        ? `,fade=t=in:st=0:d=0.2,fade=t=out:st=${Math.max(0, scene.duration - 0.2)}:d=0.2`
        : '';
      const filters = [`[0:v]${base}${motion}[${previousFrame ? 'source' : 'picture0'}]`];
      if (previousFrame) {
        const previousIndex = captions.length + 1 + (watermark ? 1 : 0);
        filters.push(`[${previousIndex}:v]format=rgba,fade=t=out:st=0:d=${DISSOLVE_FRAMES / 30}:alpha=1[previous]`);
        filters.push('[source][previous]overlay=0:0:eof_action=repeat:repeatlast=1[picture0]');
      }
      captions.forEach((cue, cueIndex) => {
        const { x, y } = overlays[cueIndex];
        filters.push(`[picture${cueIndex}][${cueIndex + 1}:v]overlay=${x}:${y}:eof_action=repeat:repeatlast=1:enable='gte(n,${cue.startFrame})*lt(n,${cue.endFrame})'[picture${cueIndex + 1}]`);
      });
      if (watermark) {
        input.push('-framerate', '30', '-i', watermark);
        filters.push(`[picture${captions.length}][${captions.length + 1}:v]overlay=0:0:eof_action=repeat:repeatlast=1[branded]`);
      }
      const currentPicture = watermark ? 'branded' : `picture${captions.length}`;
      if (previousFrame) {
        input.push('-loop', '1', '-framerate', '30', '-i', previousFrame);
      }
      filters.push(`[${currentPicture}]null${fade},format=yuv420p[v]`);
      await runFfmpeg(binary, [
        ...input, '-filter_complex_threads', '1', '-filter_complex', filters.join(';'), '-map', '[v]', '-an', '-t', String(scene.duration),
        '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-maxrate', '12M', '-bufsize', '24M', '-threads', '2', name,
      ], {
        signal: options.signal, cwd: work, duration: scene.duration,
        progress: (fraction) => report((completed + fraction * scene.duration) / total * 85, `渲染分镜 ${index + 1}/${project.scenes.length}`),
      });
      if (cache) {
        try {
          const saved = await cache.save(key, path.join(work, name), options.signal);
          options.onCache?.({ scene: index, result: saved ? 'saved' : 'unavailable' });
        }
        catch { checkAbort(options.signal); options.onCache?.({ scene: index, result: 'unavailable' }); }
      }
      completed += scene.duration;
      report(completed / total * 85, `完成分镜 ${index + 1}/${project.scenes.length}`);
    }
    await options.onPhase?.('assembling');
    checkAbort(options.signal);
    await writeFile(path.join(work, 'segments.txt'), segmentNames.map((name) => `file '${name}'`).join('\n'));
    const audio = await prepareAudioMix(project, work, options.signal, (args, duration) => runFfmpeg(binary, args, { signal: options.signal, cwd: work, duration, progress: () => undefined }), effectDurations, 1);
    const inputs = ['-f', 'concat', '-safe', '1', '-i', 'segments.txt', ...audio.inputs];
    report(86, '合成音轨与 MP4');
    await runFfmpeg(binary, [
      ...inputs, '-filter_complex', audio.filters.join(';'), '-map', '0:v:0', '-map', '[audio]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-t', String(total),
      '-movflags', '+faststart', 'final.mp4',
    ], {
      signal: options.signal, cwd: work, duration: total,
      progress: (fraction) => report(86 + fraction * 13, '合成音轨与 MP4'),
    });
    checkAbort(options.signal);
    await assertSeparateOutput(options.outputPath, visualFiles);
    checkAbort(options.signal);
    await rename(path.join(work, 'final.mp4'), options.outputPath);
    report(100, 'MP4 导出完成');
    return options.outputPath;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOSPC') throw new Error(diskFullMessage, { cause: error });
    throw error;
  } finally {
    if (workDirectory) await rm(workDirectory, { recursive: true, force: true });
  }
}
