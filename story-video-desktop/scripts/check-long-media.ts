/** 10 分钟真实媒体子集，不占满磁盘，不调用模型；产物与证据保留在独立目录。 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createDemo } from '../src/main/demo';
import { exportVideo, resolveFfmpeg } from '../src/main/exporter';
import { renderAudioPreview } from '../src/main/audio/preview';
import { fileDigest } from '../src/main/render-cache';
import { resourceSummary } from '../src/main/resources';
import { defaultAudioEdit } from '../src/shared/audio-edit';
import { RecoveryStore } from '../src/main/recovery-store';
import { ProjectCatalog } from '../src/main/project-catalog';

const exec = promisify(execFile);
async function main() {
  const directory = path.resolve('artifacts', `long-media-v86-${randomUUID()}`);
  await mkdir(directory, { mode: 0o700 });
  console.log(JSON.stringify({ directory }));
  const signal = new AbortController().signal; const binary = await resolveFfmpeg();
  const before = await resourceSummary(directory);
  const project = await createDemo(path.join(directory, '独立测试素材'));
  const source = path.join(directory, '十分钟音调.wav');
  // 前 300 秒 220 Hz，后 300 秒 880 Hz，验证远端时间点不是循环短音源。
  await exec(binary, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=24000:duration=300', '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=24000:duration=300', '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[a]', '-map', '[a]', '-c:a', 'pcm_s16le', '-n', source], { timeout: 60000 });
  const sourceHash = await fileDigest(source, signal);
  project.title = 'V86十分钟长片音轨验收'; project.script = '仅本地色块和音调的十分钟媒体验收';
  project.scenes = Array.from({ length: 10 }, () => ({ ...project.scenes[0], id: randomUUID(), text: '', duration: 60, motion: 'still' as const }));
  project.aspect = 'landscape'; project.captions = false; project.transition = 'cut'; project.bgmPath = null; project.narrationPath = source;
  project.audioEdit = structuredClone(defaultAudioEdit); project.audioEdit.narration = { start: 1, end: 599, fadeIn: 1, fadeOut: 1 };
  const cache = { reused: 0, saved: 0, unavailable: 0 }; const phases: string[] = []; const progress: number[] = [];
  const output = path.join(directory, '十分钟720p.mp4');
  const start = Date.now(); let maximumNodeRss = process.memoryUsage().rss;
  const sample = setInterval(() => { maximumNodeRss = Math.max(maximumNodeRss, process.memoryUsage().rss); }, 500); sample.unref();
  try {
    await exportVideo({ project, outputPath: output, signal, cacheDirectory: path.join(directory, '显式镜头缓存'),
      onProgress: (value) => progress.push(value), onPhase: async (phase) => { phases.push(phase); }, onCache: (event) => { cache[event.result]++; } });
    const elapsedMs = Date.now() - start;
    assert.equal(progress.at(-1), 100); assert.ok(progress.every((value, index) => !index || value >= progress[index - 1]));
    assert.deepEqual(cache, { saved: 1, reused: 9, unavailable: 0 });
    await exec(binary, ['-nostdin', '-v', 'error', '-xerror', '-i', output, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], { timeout: 120000 });
    const probe = JSON.parse((await exec('/usr/local/bin/ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', output], { timeout: 120000 })).stdout) as { streams: { codec_type: string; codec_name: string; width?: number; height?: number; nb_read_frames?: string }[]; format: { duration: string } };
    const video = probe.streams.find((stream) => stream.codec_type === 'video')!;
    assert.equal(video.width, 1280); assert.equal(video.height, 720); assert.equal(Number(video.nb_read_frames), 18000); assert.equal(Number(probe.format.duration), 600);
    assert.ok(probe.streams.some((stream) => stream.codec_name === 'aac'));
    const preview = await renderAudioPreview(project, directory, signal);
    await exec(binary, ['-nostdin', '-v', 'error', '-xerror', '-i', preview.file, '-f', 'null', '-'], { timeout: 60000 });
    const audioWindows: { second: number; frequency: number; amplitude: number; rms: number }[] = [];
    for (const second of [30, 450, 598.5]) {
      for (const file of [output, preview.file]) {
        const { stdout } = await exec(binary, ['-nostdin', '-v', 'error', '-ss', String(second), '-i', file, '-t', '0.2', '-vn', '-ac', '1', '-ar', '24000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 65536, timeout: 10000 });
        const samples = Array.from({ length: stdout.length / 4 }, (_, index) => stdout.readFloatLE(index * 4));
        const frequency = second < 300 ? 220 : 880; let sine = 0; let cosine = 0; let squares = 0;
        samples.forEach((value, index) => { sine += value * Math.sin(2 * Math.PI * frequency * index / 24000); cosine += value * Math.cos(2 * Math.PI * frequency * index / 24000); squares += value * value; });
        const amplitude = 2 * Math.hypot(sine, cosine) / samples.length; const rms = Math.sqrt(squares / samples.length);
        if (second < 598) assert.ok(amplitude > 0.08, `音轨 ${second} 秒缺少预期音调`); else assert.ok(rms < 0.001, '裁切后尾部应为补静音');
        audioWindows.push({ second, frequency, amplitude, rms });
      }
    }
    assert.equal(await fileDigest(source, signal), sourceHash); assert.ok(!(await readdir(directory)).some((name) => name.startsWith('.yingxu-export-')));
    const profile = path.join(directory, 'desktop-profile'); const store = new RecoveryStore(profile); const task = await store.begin('mp4', 1); await store.item(task, { kind: 'mp4', path: output }); await store.finish(task, 'done');
    const file = path.join(directory, '十分钟项目.json'); await writeFile(file, JSON.stringify(project, null, 2), { flag: 'wx' }); await new ProjectCatalog(profile).remember(file, project);
    await writeFile(path.join(directory, '长片媒体验收.json'), JSON.stringify({ output, preview: preview.file, source, sourceHash, task, elapsedMs, video, seconds: probe.format.duration, bytes: (await stat(output)).size, cache, phases, audioWindows, before, after: await resourceSummary(directory), maximumNodeRssMiB: Math.ceil(maximumNodeRss / 1024 ** 2), sourceUnchanged: true, completeDecode: true, noExportTemporaryDirectory: true, coverage: '10镜×60秒、1280×720／30FPS、真实10分钟音调、裁切淡化补静音、首镜编码加9镜显式缓存复用；无字幕／动态视频／复杂转场。资源只观察Node RSS，不含FFmpeg子进程，不是满负载或磁盘耗尽验收；桌面播放另验。' }, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ result: 'passed', directory, elapsedMs, cache }));
  } catch (error) { await writeFile(path.join(directory, '失败记录.txt'), String(error), { flag: 'wx' }); throw error; }
  finally { clearInterval(sample); }
}
void main();
