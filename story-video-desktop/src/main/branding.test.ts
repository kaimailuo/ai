import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject, projectSchema } from '../shared/project';
import { defaultCover, defaultWatermark, insertTitleCard } from '../shared/branding';
import { renderCover, writeCover, createTitleCard } from './branding';
import { exportVideo, resolveFfmpeg } from './exporter';
import { pcmTone } from '../../scripts/helpers/mock-speech';
import { applyProductionPlan, applyProductionReview, productionInput, productionOutputSnapshot, productionReviewSnapshot, productionReviewState } from '../shared/production';

test('封面 PNG 共用渲染、标题卡插入及迁移字段保持，失败不覆盖旧封面和原始背景', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/branding-unit-'));
  try {
    const image = path.join(directory, '背景.png'); await sharp({ create: { width: 64, height: 64, channels: 3, background: '#000000' } }).png().toFile(image);
    const original = await readFile(image); const project = createProject(); project.scenes[0].imagePath = image;
    project.cover = { ...defaultCover(project), title: '标题 & <文字>', subtitle: '本地封面', color: '#ff0000' };
    const rendered = await renderCover(project, 0); const output = path.join(directory, '封面.png'); await writeCover(project, 0, output);
    assert.deepEqual(await readFile(output), rendered);
    const pixels = await sharp(rendered).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(pixels.info.width, 720); assert.equal(pixels.info.height, 1280);
    let red = 0; for (let i = 0; i < pixels.data.length; i += 3) if (pixels.data[i] > 100 && pixels.data[i + 1] < 40 && pixels.data[i + 2] < 40) red++;
    assert.ok(red > 200);
    const card = await createTitleCard(project, 0, path.join(directory, '标题卡'));
    const intro = insertTitleCard(project, card, 'intro', 1.5); const outro = insertTitleCard(project, card, 'outro', 2);
    assert.equal(intro.scenes[1].id, project.scenes[0].id); assert.equal(outro.scenes[0].id, project.scenes[0].id);
    assert.equal(intro.scenes[0].duration, 1.5); assert.deepEqual(intro.scenes[0].subtitleTimeline?.cues, []);
    assert.equal(projectSchema.parse(JSON.parse(JSON.stringify(intro))).cover?.title, project.cover.title);
    assert.deepEqual(await readFile(image), original);
    project.scenes[0].imagePath = path.join(directory, '缺失.png'); await assert.rejects(writeCover(project, 0, output));
    assert.deepEqual(await readFile(output), rendered); assert.ok(!(await readdir(directory)).some((name) => name.endsWith('.tmp')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('真实 MP4 水印顶部红字／底部变化及关闭；缓存随水印失效，审核只影响导出', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/watermark-unit-'));
  try {
    const image = path.join(directory, '黑色.png'); await sharp({ create: { width: 320, height: 180, channels: 3, background: '#000000' } }).png().toFile(image);
    let project = createProject(); project.script = '水印'; project.scenes[0] = { ...project.scenes[0], text: '水印', imagePath: image, duration: 1, motion: 'still' }; project.captions = false; project.transition = 'cut';
    project.narrationMode = 'global'; project.narrationPath = path.join(directory, '音调.wav'); await writeFile(project.narrationPath, pcmTone(1));
    project = applyProductionPlan(project, productionInput(project), crypto.randomUUID(), new Date().toISOString());
    for (const stage of ['storyboard', 'images', 'speech', 'captions', 'export'] as const) project = applyProductionReview(project, stage, { id: crypto.randomUUID(), approvedAt: new Date().toISOString(), snapshot: productionReviewSnapshot(project, stage) });
    const before = productionOutputSnapshot(project); project.watermark = { ...defaultWatermark, enabled: true, text: 'RED', color: '#ff0000', opacity: 1 };
    assert.notEqual(productionOutputSnapshot(project), before); assert.equal(productionReviewState(project, 'export'), 'stale');
    for (const stage of ['storyboard', 'images', 'speech', 'captions'] as const) assert.equal(productionReviewState(project, stage), 'approved');
    const output = path.join(directory, '水印.mp4'); const binary = await resolveFfmpeg();
    async function render() {
      const events: string[] = [];
      await exportVideo({ project, outputPath: output, size: { width: 320, height: 180 }, signal: new AbortController().signal, cacheDirectory: path.join(directory, '缓存'), onCache: (event) => events.push(event.result), onProgress() {} });
      const { stdout } = await promisify(execFile)(binary, ['-v', 'error', '-i', output, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1_000_000 });
      let top = 0; let bottom = 0;
      for (let i = 0; i < stdout.length; i += 3) if (stdout[i] > 70 && stdout[i] > stdout[i + 1] * 2 && stdout[i] > stdout[i + 2] * 2) {
        if (Math.floor(i / 3 / 320) < 90) top++; else bottom++;
      }
      return { top, bottom, events };
    }
    const top = await render(); assert.ok(top.top > 5); assert.equal(top.bottom, 0); assert.deepEqual(top.events, ['saved']);
    assert.deepEqual((await render()).events, ['reused']);
    project.watermark.position = 'bottom'; const bottom = await render(); assert.ok(bottom.bottom > 5); assert.equal(bottom.top, 0); assert.deepEqual(bottom.events, ['saved']);
    project.watermark.enabled = false; const none = await render(); assert.equal(none.top + none.bottom, 0); assert.deepEqual(none.events, ['saved']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
