import { spawn } from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';
import { projectSchema, type Project, type Scene } from '../shared/project';
import { compileSceneCaptions } from '../shared/captions';
import { layoutCaption } from '../shared/caption-style';
import { mediaCheckErrors, type MediaCheckItem, type MediaCheckReport } from '../shared/media-check';
import { assertMedia, AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, resolveFfmpeg } from './media-files';
import { sceneWave } from './audio/scene-wave';
import { inspectVideo } from './video-clips';
import { videoSourceDuration } from '../shared/video-clip';

/** 完整解码到空输出；强制本地音频 demuxer，不接受伪装成音频的播放列表／远程资源。 */
export async function decodeLocalAudio(filePath: string, binary: string, signal?: AbortSignal, timeoutMs = 30000): Promise<number> {
  const formats: Record<string, string> = { '.mp3': 'mp3', '.wav': 'wav', '.m4a': 'mov', '.aac': 'aac', '.flac': 'flac', '.ogg': 'ogg' };
  const format = formats[path.extname(filePath).toLowerCase()];
  if (!path.isAbsolute(filePath) || !format) throw new Error('不支持的本地音频路径。');
  signal?.throwIfAborted();
  return new Promise<number>((resolve, reject) => {
    const child = spawn(binary, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-max_alloc', '268435456', '-progress', 'pipe:1', '-nostats', '-protocol_whitelist', 'file,pipe', '-f', format, '-err_detect', 'explode', '-threads', '1', '-i', filePath, '-map', '0:a:0', '-vn', '-sn', '-dn', '-af', 'asetpts=N/SR/TB', '-threads', '1', '-f', 'null', '-'], { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let progress = ''; let duration = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      progress += chunk.toString();
      const lines = progress.split('\n'); progress = lines.pop()!.slice(-1024);
      for (const line of lines) {
        if (!line.startsWith('out_time_us=')) continue;
        const seconds = Number(line.slice(12)) / 1_000_000;
        if (Number.isFinite(seconds)) duration = Math.max(duration, seconds);
      }
    });
    let timedOut = false;
    const stop = () => { child.kill('SIGKILL'); };
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    timer.unref(); signal?.addEventListener('abort', stop, { once: true });
    if (signal?.aborted) stop();
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); };
    child.once('error', () => { cleanup(); reject(new Error('无法启动 FFmpeg 音频检查，请检查安装。')); });
    child.once('close', (code) => {
      cleanup();
      if (signal?.aborted) reject(signal.reason);
      else if (timedOut) reject(new Error('音频检查超时，未确认可用；请缩短音频或转换后重新导入。'));
      else if (code !== 0 || !duration) reject(new Error('音频损坏、为空、无音轨或不是支持的格式，请转换后重新导入。'));
      else resolve(duration);
    });
  });
}

export async function checkProjectMedia(raw: Project, options: { signal?: AbortSignal; ffmpegPath?: string; audioTimeoutMs?: number; kinds?: readonly MediaCheckItem['kind'][]; effectDurations?: Map<string, number> } = {}): Promise<MediaCheckReport> {
  const project = projectSchema.parse(raw);
  const items: MediaCheckItem[] = [];
  // 单次扫描串行、同路径去重，不缓存跨扫描文件；总预算两分钟，超时项明确失败。
  const deadline = Date.now() + 120000;
  const cache = new Map<string, Promise<void>>();
  let binary: Promise<string> | undefined;
  const includes = (kind: MediaCheckItem['kind']) => !options.kinds || options.kinds.includes(kind);
  async function inspect(item: MediaCheckItem, check: () => Promise<void>) {
    options.signal?.throwIfAborted();
    try {
      if (Date.now() > deadline) throw new Error('本次素材检查超过两分钟，未确认此项；请减少素材后重新检查。');
      await check(); item.status = 'ok';
    } catch (error) {
      options.signal?.throwIfAborted();
      item.status = item.active ? 'error' : 'warning';
      item.messages.push(error instanceof Error ? error.message : '素材检查未完成，请重新检查。');
    }
    items.push(item);
  }
  function cached(kind: string, file: string, check: () => Promise<void>) {
    const key = `${kind}:${file}`;
    let result = cache.get(key);
    if (!result) { result = check(); cache.set(key, result); }
    return result;
  }
  for (const [index, scene] of project.scenes.entries()) {
    if (scene.video && (includes('image') || includes('video'))) await inspect({ kind: 'video', sceneId: scene.id, sceneIndex: index, path: scene.video.path, active: true, status: 'ok', messages: [] }, async () => {
      await cached(`video:${scene.video!.start}:${scene.duration}:${scene.video!.speed}:${scene.video!.volume > 0}`, scene.video!.path, async () => { await inspectVideo(scene.video!.path, { start: scene.video!.start, duration: videoSourceDuration(scene.duration, scene.video!.speed), requireAudio: scene.video!.volume > 0, signal: options.signal, timeoutMs: Math.max(1, Math.min(30000, deadline - Date.now())) }); });
    });
    if (!scene.video && includes('image')) await inspect({ kind: 'image', sceneId: scene.id, sceneIndex: index, path: scene.imagePath, active: true, status: 'ok', messages: [] }, async () => {
      if (!scene.imagePath) throw new Error(`分镜 ${index + 1} 尚未导入图片。`);
      await cached('image', scene.imagePath, async () => {
        await assertMedia(scene.imagePath!, IMAGE_EXTENSIONS);
        try {
          const image = sharp(scene.imagePath!, { limitInputPixels: 80_000_000 });
          const metadata = await image.metadata();
          if (!['png', 'jpeg', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) > 1) throw new Error('不是静态图片');
          await image.timeout({ seconds: 10 }).rotate().resize(1, 1).raw().toBuffer();
        }
        catch { throw new Error('图片损坏、解码超时或超过 8000 万像素，请重新导入。'); }
      });
    });
    const active = project.narrationMode === 'scenes';
    const speech: MediaCheckItem = { kind: 'speech', sceneId: scene.id, sceneIndex: index, path: scene.speech?.path ?? null, active, status: 'skipped', messages: [] };
    if (includes('speech')) {
      if (scene.speech) await inspect(speech, async () => { await sceneWave(scene, index); });
      else { speech.status = active ? 'warning' : 'skipped'; speech.messages.push(active ? '未采用按镜配音，本镜将静音。' : '未启用按镜配音。'); items.push(speech); }
    }
    if (includes('captions') && project.captions) await inspect({ kind: 'captions', sceneId: scene.id, sceneIndex: index, path: null, active: true, status: 'ok', messages: [] }, async () => {
      const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
      const roundedScene: Scene = { ...scene, duration: Math.round(scene.duration * 30) / 30 };
      for (const cue of compileSceneCaptions(roundedScene, project.narrationMode, project.captionStyle)) {
        layoutCaption(cue.text, project.aspect === 'portrait' ? short : long, project.aspect === 'portrait' ? long : short, project.captionStyle);
      }
    });
    if (includes('soundEffect')) for (const [effectIndex, effect] of (scene.soundEffects ?? []).entries()) {
      await inspect({ kind: 'soundEffect', sceneId: scene.id, sceneIndex: index, path: effect.path, active: true, status: 'ok', messages: [] }, async () => {
        const duration = Math.round(scene.duration * 30) / 30;
        if (effect.start >= duration) throw new Error(`第 ${effectIndex + 1} 条音效起点超过镜头时长。`);
        await cached('soundEffect', effect.path, async () => {
          await assertMedia(effect.path, AUDIO_EXTENSIONS);
          binary ??= options.ffmpegPath ? Promise.resolve(options.ffmpegPath) : resolveFfmpeg();
          const seconds = await decodeLocalAudio(effect.path, await binary, options.signal, Math.max(1, Math.min(options.audioTimeoutMs ?? 30000, deadline - Date.now())));
          options.effectDurations?.set(effect.path, seconds);
        });
      });
    }
  }
  for (const [kind, file, active] of [['narration', project.narrationPath, project.narrationMode !== 'scenes'], ['bgm', project.bgmPath, true]] as const) {
    if (!includes(kind)) continue;
    const item: MediaCheckItem = { kind, path: file, active, status: 'skipped', messages: [] };
    if (!file) { item.messages.push('未设置，不要求此音轨。'); items.push(item); continue; }
    await inspect(item, async () => {
      await cached('audio', file, async () => {
        await assertMedia(file, AUDIO_EXTENSIONS);
        binary ??= options.ffmpegPath ? Promise.resolve(options.ffmpegPath) : resolveFfmpeg();
        await decodeLocalAudio(file, await binary, options.signal, Math.max(1, Math.min(options.audioTimeoutMs ?? 30000, deadline - Date.now())));
      });
    });
  }
  options.signal?.throwIfAborted();
  return { checkedAt: new Date().toISOString(), canExport: !items.some((item) => item.status === 'error'), items };
}

export function assertMediaReport(report: MediaCheckReport): void {
  if (!report.canExport) throw new Error(`素材检查未通过：\n${mediaCheckErrors(report)}`);
}
