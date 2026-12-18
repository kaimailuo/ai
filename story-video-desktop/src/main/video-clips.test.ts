import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject, projectSchema } from '../shared/project';
import { inspectVideo } from './video-clips';
import { exportVideo, resolveFfmpeg } from './exporter';
import { packageProject, readProjectFile } from './project-package';
import { renderAudioPreview } from './audio/preview';
import { createDemoWave } from './demo';
import { videoSourceDuration } from '../shared/video-clip';
import { applyProductionPlan, applyProductionReview, productionInput, productionReviewStages } from '../shared/production';
import { reviewProduction } from './production-review';
import { prepareProductionExport } from './production-export';
import { audioWindow, decodeAudio } from '../../scripts/helpers/check-speech-audio';
import { defaultCamera } from '../shared/camera';

test('快放与慢放先对齐项目帧，再执行运镜和片尾叠化', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/video-clip-timing-'));
  try {
    const binary = await resolveFfmpeg();
    const run = promisify(execFile);
    const source = path.join(directory, '逐帧变亮.mp4');
    const outputPath = path.join(directory, '运镜.mp4');
    await run(binary, ['-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=size=160x160:rate=30:duration=2,geq=lum=16+3*N:cb=128:cr=128',
      '-c:v', 'libx264', '-crf', '0', '-threads', '1', source]);
    const project = createProject();
    project.transition = 'dissolve';
    project.captions = false;
    const scene = { ...project.scenes[0], duration: 1 };
    project.scenes = [
      { ...scene, id: '快放', motion: 'zoom', video: { path: source, start: 0, volume: 0, speed: 2 } },
      { ...scene, id: '慢放', camera: defaultCamera, video: { path: source, start: 1.5, volume: 0, speed: 0.5 } },
      { ...scene, id: '原速', motion: 'still', video: { path: source, start: 0, volume: 0, speed: 1 } },
    ];
    await exportVideo({ project, outputPath, size: { width: 160, height: 160 }, signal: new AbortController().signal, onProgress() {} });
    const { stdout } = await run(binary, ['-v', 'error', '-xerror', '-i', outputPath, '-an', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 4_000_000 });
    const frameSize = 160 * 160 * 1.5;
    assert.equal(stdout.length, frameSize * 90);
    const luma = (frame: number) => stdout[frame * frameSize + 80 * 160 + 80];
    assert.ok(Math.abs(luma(15) - (16 + 3 * 30)) < 5, '快放半秒应到达源视频一秒处');
    assert.ok(Math.abs(luma(45) - (16 + 3 * 52)) < 5, '慢放半秒应走过源视频四分之一秒');
    assert.ok(Math.abs(luma(60) - luma(59)) < 5, '慢放直至源片尾仍能取到末帧用于叠化');
    assert.ok(Math.abs(luma(75) - (16 + 3 * 15)) < 5, '原速镜头在第二秒整开始');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('真实运动视频裁切、排序及源音轨混合，画面缓存与音量隔离，迁移后仍完整解码', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/video-clips-unit-'));
  try {
    const binary = await resolveFfmpeg(); const run = promisify(execFile); const video = path.join(directory, '运动.mp4'); const image = path.join(directory, '绿.png');
    await run(binary, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '1', '-c:a', 'aac', video]);
    await sharp({ create: { width: 320, height: 180, channels: 3, background: '#00ff00' } }).png().toFile(image);
    const sourceBytes = await readFile(video); const metadata = await inspectVideo(video, { thumbnail: true }); assert.equal(metadata.duration, 3); assert.match(metadata.preview!, /^data:image\/jpeg/);
    await inspectVideo(video, { start: 1, duration: 1 }); await inspectVideo(video, { start: 1, duration: videoSourceDuration(1, 2) }); await assert.rejects(inspectVideo(video, { start: 2.5, duration: 1 }), /不足/);
    const project = createProject(); project.transition = 'cut'; project.captions = false;
    project.scenes = [{ ...project.scenes[0], id: 'video', imagePath: null, duration: 1, motion: 'still', video: { path: video, start: 1, volume: 1, speed: 2 } }, { ...project.scenes[0], id: 'image', imagePath: image, duration: 1, motion: 'still' }];
    const outputPath = path.join(directory, '混剪.mp4'); const cacheDirectory = path.join(directory, '缓存');
    async function render() { const events: string[] = []; await exportVideo({ project, outputPath, size: { width: 320, height: 180 }, cacheDirectory, signal: new AbortController().signal, onProgress() {}, onCache: (event) => events.push(event.result) }); return events; }
    assert.deepEqual(await render(), ['saved', 'saved']);
    const decoded = (await run(binary, ['-v', 'error', '-xerror', '-i', outputPath, '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 12_000_000 })).stdout;
    assert.equal(decoded.length, 60 * 320 * 180 * 3); assert.notDeepEqual(decoded.subarray(0, 320 * 180 * 3), decoded.subarray(29 * 320 * 180 * 3, 30 * 320 * 180 * 3));
    const fastMiddle = Buffer.from(decoded.subarray(15 * 320 * 180 * 3, 16 * 320 * 180 * 3));
    project.scenes[0].video!.speed = 1;
    assert.deepEqual(await render(), ['saved', 'reused']);
    const normalDecoded = (await run(binary, ['-v', 'error', '-xerror', '-i', outputPath, '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 12_000_000 })).stdout;
    assert.notDeepEqual(normalDecoded.subarray(15 * 320 * 180 * 3, 16 * 320 * 180 * 3), fastMiddle, '速度变化应改变同一时间点的源画面');
    const pixel = ((45 * 180 + 90) * 320 + 160) * 3; assert.ok(decoded[pixel + 1] > 240 && decoded[pixel] < 10);
    async function audioRms() { const pcm = (await run(binary, ['-v', 'error', '-i', outputPath, '-vn', '-ar', '48000', '-ac', '1', '-f', 's16le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1_000_000 })).stdout; const rms = (from: number, to: number) => { let sum = 0; for (let n = from; n < to; n++) sum += pcm.readInt16LE(n * 2) ** 2; return Math.sqrt(sum / (to - from)); }; return [rms(4800, 40000), rms(55000, 90000)]; }
    const audible = await audioRms(); assert.ok(audible[0] > 1000 && audible[1] < 10);
    const narration = path.join(directory, '全片.wav'); await writeFile(narration, createDemoWave(2));
    const withNarration = { ...project, script: '本地视频与图片混剪审核。', narrationMode: 'global' as const, narrationPath: narration };
    let approved = applyProductionPlan(withNarration, productionInput(withNarration), crypto.randomUUID(), new Date().toISOString());
    for (const stage of productionReviewStages) approved = applyProductionReview(approved, stage, await reviewProduction(approved, stage, { signal: new AbortController().signal }));
    assert.equal((await prepareProductionExport(approved, 'production', { signal: new AbortController().signal })).ready, true, '视频应可通过真实制作审核而非要求图片报告');
    const preview = await renderAudioPreview(project, directory, new AbortController().signal);
    const previewPcm = (await run(binary, ['-v', 'error', '-i', preview.file, '-ar', '48000', '-ac', '1', '-f', 's16le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1_000_000 })).stdout;
    let previewEnergy = 0; for (let n = 4800; n < 40000; n++) previewEnergy += previewPcm.readInt16LE(n * 2) ** 2;
    assert.ok(Math.abs(Math.sqrt(previewEnergy / 35200) - audible[0]) / audible[0] < 0.02, '试听与成片源音轨强度一致');
    const clip = project.scenes[0].video!;
    clip.fadeIn = 0.25;
    clip.fadeOut = 0.5;
    assert.deepEqual(await render(), ['reused', 'reused']);
    const faded = await decodeAudio(binary, outputPath);
    const fadePreview = await renderAudioPreview(project, directory, new AbortController().signal);
    assert.deepEqual(await decodeAudio(binary, fadePreview.file), faded);
    const middle = audioWindow(faded, 0.3, 0.45, 880).amplitude;
    assert.ok(middle > 0.08);
    assert.ok(audioWindow(faded, 0.01, 0.04, 880).amplitude < middle / 4);
    assert.ok(audioWindow(faded, 0.94, 0.98, 880).amplitude < middle / 4);
    assert.ok(audioWindow(faded, 1.1, 1.9).rms < 0.001);
    project.scenes[0].video!.volume = 0; assert.deepEqual(await render(), ['reused', 'reused']); assert.ok((await audioRms())[0] < 10);
    assert.deepEqual(await readFile(video), sourceBytes);
    const silent = path.join(directory, '无音轨.mp4'); await run(binary, ['-v', 'error', '-i', video, '-an', '-c:v', 'copy', silent]);
    await assert.rejects(inspectVideo(silent, { start: 0, duration: 1, requireAudio: true }), /解码失败/);
    await inspectVideo(silent, { start: 0, duration: 1, requireAudio: false });
    const legacy = projectSchema.parse({ ...project, scenes: [{ ...project.scenes[0], video: { path: project.scenes[0].video!.path, start: project.scenes[0].video!.start, volume: project.scenes[0].video!.volume } }, project.scenes[1]] });
    assert.equal(legacy.scenes[0].video!.speed, 1, '旧视频项目缺少速度字段时应按原速回读');
    const packaged = await packageProject(project, directory, { signal: new AbortController().signal }); await rename(video, `${video}.原件保留`); await rename(image, `${image}.原件保留`);
    const migrated = await readProjectFile(packaged); assert.ok(migrated.scenes[0].video!.path.includes('/assets/'));
    assert.deepEqual([migrated.scenes[0].video?.fadeIn, migrated.scenes[0].video?.fadeOut], [0.25, 0.5]);
    await exportVideo({ project: migrated, outputPath: path.join(directory, '迁移混剪.mp4'), size: { width: 320, height: 180 }, signal: new AbortController().signal, onProgress() {} });
    await run(binary, ['-v', 'error', '-xerror', '-i', path.join(directory, '迁移混剪.mp4'), '-f', 'null', '-']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('视频越界／伪装播放列表／取消拒绝且不覆盖既有输出', { timeout: 15000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/video-invalid-unit-'));
  try {
    const file = path.join(directory, '播放列表.mp4'); await writeFile(file, '#EXTM3U\nhttps://example.invalid/never-fetch.ts'); await assert.rejects(inspectVideo(file));
    const outputPath = path.join(directory, '保留.mp4'); await writeFile(outputPath, 'keep'); const project = createProject(); project.scenes[0].video = { path: file, start: 0, speed: 1, volume: 0 };
    await assert.rejects(exportVideo({ project, outputPath, signal: new AbortController().signal, onProgress() {} }));
    const controller = new AbortController(); controller.abort(); await assert.rejects(inspectVideo(file, { signal: controller.signal })); assert.equal(await readFile(outputPath, 'utf8'), 'keep');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
