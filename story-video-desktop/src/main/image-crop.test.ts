import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject, projectSchema, selectSceneImage, selectSceneVideo } from '../shared/project';
import { assignImportedImagesToScenes } from '../shared/image-import';
import { applyProductionPlan, applyProductionReview, productionInput, productionOutputSnapshot, productionReviewStages, productionReviewState } from '../shared/production';
import { exportVideo, resolveFfmpeg } from './exporter';
import { reviewProduction } from './production-review';
import { createDemoWave } from './demo';

const right = { zoom: 2, x: 1, y: 0 };

test('铺图按镜隔离构图，历史图片随项目恢复，视频忽略静图裁切', () => {
  const project = createProject();
  const first = { ...project.scenes[0], imagePath: '原图.png', imageCrop: right };
  const next = assignImportedImagesToScenes([first, { ...first, id: '第二镜', imageCrop: undefined }],
    [{ path: '替换.png', preview: '' }], 0, 'loop', 'still');
  assert.deepEqual(next.scenes.map((item) => item.imageCrop), [undefined, undefined]);
  const saved = projectSchema.parse(JSON.parse(JSON.stringify({ ...project, scenes: next.scenes })));
  const restored = saved.scenes.map((item) => selectSceneImage(item, item.imageVersions!.find((version) => version.path === first.imagePath)!));
  assert.deepEqual(restored.map((item) => item.imageCrop), [right, undefined]);
  const video = selectSceneVideo(restored[0], { path: '片段.mp4', start: 0, speed: 1, volume: 0 });
  assert.equal(productionOutputSnapshot({ ...project, scenes: [video] }), productionOutputSnapshot({ ...project, scenes: [{ ...video, imageCrop: undefined }] }));
  assert.deepEqual(selectSceneVideo(video, undefined).imageCrop, right);
  assert.throws(() => projectSchema.parse({ ...project, scenes: [{ ...first, imageCrop: { ...right, x: 1.1 } }] }));
});

test('EXIF 转正后取景，修改首镜使图片审核和叠化缓存过期，重置恢复原画面', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/crop-test-'));
  try {
    const imagePath = path.join(directory, '三色.jpg');
    await sharp(Buffer.from('<svg width="180" height="540" xmlns="http://www.w3.org/2000/svg"><path fill="red" d="M0 0h180v180H0z"/><path fill="lime" d="M0 180h180v180H0z"/><path fill="blue" d="M0 360h180v180H0z"/></svg>'))
      .withMetadata({ orientation: 6 }).jpeg().toFile(imagePath);
    const original = await readFile(imagePath);
    const narrationPath = path.join(directory, '配音.wav');
    await writeFile(narrationPath, createDemoWave(2));
    const project = createProject();
    const first = { ...project.scenes[0], imagePath, motion: 'still' as const, duration: 1 };
    const source = projectSchema.parse({ ...project, script: first.text, aspect: 'landscape', captions: false, transition: 'dissolve',
      narrationMode: 'global', narrationPath, scenes: [first, { ...first, id: '下一镜' }] });
    const signal = new AbortController().signal;
    let approved = applyProductionPlan(source, productionInput(source), crypto.randomUUID(), new Date().toISOString());
    for (const stage of productionReviewStages) approved = applyProductionReview(approved, stage, await reviewProduction(approved, stage, { signal }));
    const snapshot = productionOutputSnapshot(approved);
    const outputPath = path.join(directory, '成片.mp4');
    async function render() {
      const events: string[] = [];
      await exportVideo({ project: approved, outputPath, size: { width: 320, height: 180 }, signal,
        cacheDirectory: path.join(directory, 'cache'), onProgress() {}, onCache: (event) => events.push(event.result) });
      return events;
    }
    async function colors() {
      const { stdout } = await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', outputPath, '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 12000000 });
      assert.equal(stdout.length, 60 * 320 * 180 * 3);
      return [0, 29, 30, 45].map((frame) => {
        const i = ((frame * 180 + 90) * 320 + 160) * 3;
        return stdout[i] > 220 ? '红' : stdout[i + 1] > 220 ? '绿' : '其他';
      });
    }
    assert.deepEqual(await render(), ['saved', 'saved']);
    assert.deepEqual(await colors(), ['绿', '绿', '绿', '绿']);
    approved.scenes[0].imageCrop = right;
    approved = projectSchema.parse(JSON.parse(JSON.stringify(approved)));
    assert.notEqual(productionOutputSnapshot(approved), snapshot);
    assert.deepEqual(productionReviewStages.map((stage) => productionReviewState(approved, stage)), ['approved', 'stale', 'stale', 'stale', 'stale']);
    assert.deepEqual(await render(), ['saved', 'saved']);
    assert.deepEqual(await colors(), ['红', '红', '红', '绿']);
    delete approved.scenes[0].imageCrop;
    assert.equal(productionOutputSnapshot(approved), snapshot);
    assert.deepEqual(await render(), ['reused', 'reused']);
    assert.deepEqual(await colors(), ['绿', '绿', '绿', '绿']);
    assert.deepEqual(await readFile(imagePath), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
