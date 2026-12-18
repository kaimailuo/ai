/** 十分钟多种画面组合的真实媒体验收；所有输入自建，不调用模型。 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { createDemo } from '../src/main/demo';
import { exportVideo, resolveFfmpeg } from '../src/main/exporter';
import { createTitleCard } from '../src/main/branding';
import { fileDigest } from '../src/main/render-cache';
import { resourceSummary } from '../src/main/resources';
import { RecoveryStore } from '../src/main/recovery-store';
import { ProjectCatalog } from '../src/main/project-catalog';
import { defaultCaptionStyle } from '../src/shared/caption-style';
import { defaultCover, insertTitleCard } from '../src/shared/branding';
import { projectSchema } from '../src/shared/project';
import type { Scene } from '../src/shared/project';

const exec = promisify(execFile);
interface Probe { streams: { codec_type: string; codec_name: string; width?: number; height?: number; nb_read_frames?: string }[]; format: { duration: string } }
async function main() {
  const directory = path.resolve('artifacts', `complex-long-v89-${randomUUID()}`); await mkdir(directory, { mode: 0o700 });
  console.log(JSON.stringify({ directory }));
  const signal = new AbortController().signal; const binary = await resolveFfmpeg();
  const inputs = path.join(directory, '独立测试素材'); let project = await createDemo(inputs);
  project.title = 'V89十分钟运镜字幕混剪'; project.script = '本地几何图案、测试视频与音调；不使用模型或用户素材。';
  project.aspect = 'landscape'; project.resolution = '720p'; project.transition = 'dissolve'; project.captions = true;
  project.captionStyle = { ...defaultCaptionStyle, color: '#ffffff', position: 'bottom' };
  project.watermark = { text: 'V89 LOCAL', enabled: true, color: '#ff2020', position: 'top', opacity: 1 };
  project.narrationPath = null; project.bgmVolume = 0.15;
  const patterned: string[] = [];
  for (const [index, color] of ['#102040', '#402010', '#104020'].entries()) {
    const file = path.join(inputs, `运镜图案-${index}.png`);
    await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="${color}"/><rect x="220" y="220" width="140" height="230" fill="#b08030"/><rect x="750" y="260" width="240" height="160" fill="#3070a0"/><path d="M480 180 L650 480 L350 480 Z" fill="#709030"/></svg>`)).png().toFile(file);
    patterned.push(file);
  }
  const video = path.join(inputs, '动态测试片36秒.mp4');
  await exec(binary, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=36', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=36', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-n', video], { timeout: 60000 });
  project.scenes = Array.from({ length: 18 }, (_, index): Scene => {
    const text = `第${index + 1}镜：本地几何运镜与字幕间隙。`;
    return { id: randomUUID(), text, prompt: '', description: '本地明示测试', imagePath: patterned[index % 3], duration: 33, motion: 'still',
      ...(index === 8 || index === 16 ? { video: { path: video, start: 1, volume: 0.2, speed: 1 } } : { camera: { from: { zoom: 1.3, x: index % 2, y: 0.5 }, to: { zoom: 1.1, x: 1 - index % 2, y: 0.5 } } }),
      subtitleTimeline: { sourceText: text, sourceSpeechId: null, sourceMode: 'global', timing: 'manual', cues: [
        { id: randomUUID(), text: `第${index + 1}镜前段字幕`, start: 5, end: 15 },
        { id: randomUUID(), text: `第${index + 1}镜后段字幕`, start: 20, end: 25 },
      ] },
    };
  });
  project.cover = { ...defaultCover(project), title: '本地十分钟组合验收', subtitle: 'V89 · 标题卡／运镜／字幕／叠化／水印／视频', useSceneImage: false };
  const card = await createTitleCard(project, 0, path.join(inputs, '标题卡'));
  project = insertTitleCard(insertTitleCard(project, card, 'intro', 3), card, 'outro', 3);
  projectSchema.parse(project); assert.equal(project.scenes.reduce((sum, scene) => sum + scene.duration, 0), 600);
  const sourcePaths = [...new Set([...project.scenes.map((scene) => scene.imagePath!), video, project.bgmPath!])];
  const sources = await Promise.all(sourcePaths.map(async (file) => ({ file, sha256: await fileDigest(file, signal) })));
  const projectFile = path.join(directory, '十分钟组合项目.json'); await writeFile(projectFile, JSON.stringify(project, null, 2), { flag: 'wx' });
  const projectBytes = await readFile(projectFile); const before = await resourceSummary(directory);
  await writeFile(path.join(directory, '输入基线.json'), JSON.stringify({ source: '独立生成几何图、testsrc2、音调及本地标题卡，无用户媒体／模型／凭据', sources, before }, null, 2), { flag: 'wx' });
  const phases: string[] = []; const progress: number[] = []; const cache = { reused: 0, saved: 0, unavailable: 0 };
  const output = path.join(directory, '十分钟组合720p.mp4'); const start = Date.now();
  try {
    await exportVideo({ project, outputPath: output, signal, cacheDirectory: path.join(directory, '显式镜头缓存'), onProgress: (value) => progress.push(value), onPhase: async (phase) => { phases.push(phase); }, onCache: (event) => { cache[event.result]++; } });
    const elapsedMs = Date.now() - start;
    assert.equal(progress.at(-1), 100); assert.ok(progress.every((value, index) => !index || value >= progress[index - 1]));
    assert.equal(cache.saved + cache.reused, 20); assert.equal(cache.unavailable, 0);
    await exec(binary, ['-nostdin', '-v', 'error', '-xerror', '-i', output, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], { timeout: 180000 });
    const probe: Probe = JSON.parse((await exec('/usr/local/bin/ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', output], { timeout: 180000 })).stdout);
    const v = probe.streams.find((stream) => stream.codec_type === 'video')!;
    assert.equal(v.width, 1280); assert.equal(v.height, 720); assert.equal(Number(v.nb_read_frames), 18000); assert.equal(Number(probe.format.duration), 600);
    const frame = async (second: number, name: string) => {
      const file = path.join(directory, `${name}.png`);
      await exec(binary, ['-nostdin', '-v', 'error', '-ss', String(second), '-i', output, '-frames:v', '1', '-n', file], { timeout: 15000 });
      return { file, raw: await sharp(file).removeAlpha().raw().toBuffer() };
    };
    const white = (data: Buffer) => { let count = 0; for (let y = 540; y < 710; y++) for (let x = 0; x < 1280; x++) { const i = (y * 1280 + x) * 3; if (data[i] > 215 && data[i + 1] > 215 && data[i + 2] > 215) count++; } return count; };
    const subtitleSamples = [];
    for (const second of [7, 9, 19, 24, 29, 3 + 14 * 33 + 6, 3 + 14 * 33 + 16]) {
      const sample = await frame(second, `字幕核对-${second}秒`); const count = white(sample.raw);
      const local = (second - 3) % 33; const expected = local >= 5 && local < 15 || local >= 20 && local < 25;
      assert.ok(expected ? count > 100 : count < 30, `${second} 秒字幕显示不符：${count}`);
      subtitleSamples.push({ second, whitePixels: count, expected });
    }
    const a = await frame(4, '首镜运镜起点'); const b = await frame(34, '首镜运镜终点');
    let changedPixels = 0; for (let y = 180; y < 500; y++) for (let x = 0; x < 1280; x++) { const i = (y * 1280 + x) * 3; if (Math.abs(a.raw[i] - b.raw[i]) + Math.abs(a.raw[i + 1] - b.raw[i + 1]) + Math.abs(a.raw[i + 2] - b.raw[i + 2]) > 60) changedPixels++; }
    assert.ok(changedPixels > 10000, '运镜应改变几何图案位置');
    const dissolve = [];
    for (const second of [36, 36 + 5 / 30, 36 + 10 / 30]) {
      const sample = await frame(second, `叠化-${Math.round(second * 30)}帧`); const i = (360 * 1280 + 10) * 3;
      dissolve.push({ second, rgb: [...sample.raw.subarray(i, i + 3)] });
    }
    assert.ok(dissolve[0].rgb[2] - dissolve[0].rgb[0] > 20, '叠化初帧应保留前镜蓝底');
    assert.ok(dissolve[2].rgb[0] - dissolve[2].rgb[2] > 20, '叠化结束应为当前镜红底');
    assert.ok(dissolve[1].rgb[0] > dissolve[0].rgb[0] + 5 && dissolve[1].rgb[0] < dissolve[2].rgb[0] - 5, '中间帧应混合');
    let watermarkPixels = 0; for (let y = 0; y < 160; y++) for (let x = 0; x < 1280; x++) { const i = (y * 1280 + x) * 3; if (a.raw[i] > 160 && a.raw[i + 1] < 100 && a.raw[i + 2] < 100) watermarkPixels++; }
    assert.ok(watermarkPixels > 100, '水印应烧录');
    await frame(0.5, '片头标题卡'); await frame(599, '片尾标题卡'); await frame(3 + 8 * 33 + 10, '中段视频素材');
    for (const source of sources) assert.equal(await fileDigest(source.file, signal), source.sha256);
    assert.deepEqual(await readFile(projectFile), projectBytes); assert.ok(!(await readdir(directory)).some((name) => name.startsWith('.yingxu-export-')));
    const profile = path.join(directory, 'desktop-profile'); const store = new RecoveryStore(profile); const task = await store.begin('mp4', 1); await store.item(task, { kind: 'mp4', path: output }); await store.finish(task, 'done');
    await new ProjectCatalog(profile).remember(projectFile, project);
    await writeFile(path.join(directory, '组合长片媒体验收.json'), JSON.stringify({ output, projectFile, profile, task, elapsedMs, bytes: (await stat(output)).size, probe, phases, cache, subtitleSamples, changedPixels, dissolve, watermarkPixels, sources, sourceBytesPreserved: true, projectBytesPreserved: true, completeDecode: true, noExportTemporaryDirectory: true, before, after: await resourceSummary(directory), coverage: '600秒／20镜／18000帧；2张本地标题卡，16镜参数运镜和2镜视频裁切，逐镜双字幕及间隙、0.3秒尾帧叠化、水印与音轨混合。实际像素抽验字幕／间隙、运镜、叠化、水印，全片解码。不代表任意特效、人工听感、满负载或磁盘耗尽。桌面播放另验。' }, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ result: 'passed', directory, elapsedMs, cache }));
  } catch (error) { await writeFile(path.join(directory, '失败记录.txt'), String(error), { flag: 'wx' }); throw error; }
}
void main();
