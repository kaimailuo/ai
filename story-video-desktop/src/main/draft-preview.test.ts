import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createDemo } from './demo';
import { renderDraftPreview } from './draft-preview';
import { exportVideo } from './exporter';

test('无缓存回调的低清预览仍保存完整镜头，后续真实导出复用；预览失败／取消保护已有结果', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/draft-preview-unit-'));
  try {
    const project = await createDemo(path.join(directory, '源素材')); project.scenes.forEach((scene) => { scene.duration = 1; });
    const cache = path.join(directory, 'cache');
    const result = await renderDraftPreview(project, directory, new AbortController().signal, cache);
    assert.equal(result.saved, 3); assert.equal(result.reused, 0);
    assert.equal((await readdir(cache)).filter((name) => name.endsWith('.json')).length, 3);
    const events: string[] = [];
    await exportVideo({ project, outputPath: path.join(directory, '另一次.mp4'), size: { width: 320, height: 568 }, signal: new AbortController().signal, cacheDirectory: cache, onProgress() {}, onCache: (event) => events.push(event.result) });
    assert.deepEqual(events, ['reused', 'reused', 'reused']);
    const noCallbackCache = path.join(directory, '无回调缓存');
    await exportVideo({ project, outputPath: path.join(directory, '无回调.mp4'), size: { width: 320, height: 568 }, signal: new AbortController().signal, cacheDirectory: noCallbackCache, onProgress() {} });
    assert.equal((await readdir(noCallbackCache)).filter((name) => name.endsWith('.json')).length, 3);
    const before = await readdir(directory); project.scenes[0].imagePath = path.join(directory, 'missing.png');
    await assert.rejects(renderDraftPreview(project, directory, new AbortController().signal));
    assert.deepEqual(await readdir(directory), before);
    const controller = new AbortController(); controller.abort(); await assert.rejects(renderDraftPreview(project, directory, controller.signal));
    assert.deepEqual(await readdir(directory), before); assert.ok((await readdir(result.directory)).includes('预览.mp4'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
