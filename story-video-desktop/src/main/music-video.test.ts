import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { parseLrc, buildMusicVideo } from '../shared/music-video';
import { compileProjectCaptions, projectSrt } from '../shared/captions';
import { createProject, projectSchema } from '../shared/project';
import { createDemo, createDemoWave } from './demo';
import { exportVideo, resolveFfmpeg } from './exporter';

test('LRC 时间戳与偏移量化、跨镜拆分和空白间隙保留，越界与不支持标签拒绝且原项目保持', () => {
  const project = createProject(); project.bgmPath = '/local/music.wav'; const original = JSON.stringify(project);
  const result = buildMusicVideo(project, '[ti:测试]\n[offset:100]\n[00:00.500]开场\n[00:02.500]跨镜歌词\n[00:05.000]\n[00:06.000]尾声', 9, 3);
  assert.deepEqual(result.scenes.map((scene) => scene.duration), [3, 3, 3]);
  assert.deepEqual(compileProjectCaptions(result).map(({ startFrame, endFrame }) => [startFrame, endFrame]), [[18, 78], [78, 90], [90, 153], [183, 270]]);
  assert.equal(result.audioEdit?.bgmLoop, false); assert.equal(result.narrationPath, null); assert.equal(result.production, undefined);
  assert.equal(projectSchema.parse(JSON.parse(JSON.stringify(result))).scenes.length, 3);
  assert.throws(() => parseLrc('[00:60.000]坏秒数')); assert.throws(() => parseLrc('[00:00.000][00:00.000]重复')); assert.throws(() => parseLrc('[00:01.000]<00:01>逐字标签\n无时间行'));
  assert.throws(() => buildMusicVideo(project, '[00:09.000]超出', 9, 3));
  assert.equal(JSON.stringify(project), original);
});

test('9秒真实音乐MV成片完整解码及LRC/SRT时间一致，音轨与原素材保留', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/music-mv-unit-'));
  try {
    const source = await createDemo(path.join(directory, '素材')); await writeFile(source.bgmPath!, createDemoWave(9));
    const original = await readFile(source.bgmPath!);
    const project = buildMusicVideo(source, '[00:00.500]第一句\n[00:02.500]第二句\n[00:06.000]第三句', 9, 3);
    const output = path.join(directory, '歌词MV.mp4'); await exportVideo({ project, outputPath: output, size: { width: 320, height: 568 }, signal: new AbortController().signal, onProgress() {} });
    const decoded = await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', output, '-map', '0:v:0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 160_000_000, timeout: 10000 });
    assert.equal(decoded.stdout.length, 270 * 320 * 568 * 3);
    await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', output, '-map', '0:a:0', '-f', 'null', '-'], { timeout: 10000 });
    assert.match(projectSrt(project), /00:00:00,500 --> 00:00:02,500/);
    assert.deepEqual(await readFile(source.bgmPath!), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
