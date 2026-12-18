import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { exportVideo, ExportCancelled } from './exporter';
import { RenderCache } from './render-cache';
import { createDemo } from './demo';
import type { Project } from '../shared/project';

test('真实镜头缓存重开复用、局部字幕失效、音轨变化保持画面缓存、损坏重渲染', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/cache-test-'));
  try {
    const project = await createDemo(path.join(directory, 'assets'));
    project.scenes = project.scenes.slice(0, 2).map((scene) => ({ ...scene, duration: 1 }));
    const cacheDirectory = path.join(directory, 'cache');
    const render = async (value: Project) => {
      const events: { scene: number; result: string }[] = [];
      await exportVideo({ project: value, outputPath: path.join(directory, 'output.mp4'), cacheDirectory,
        size: { width: 160, height: 284 }, signal: new AbortController().signal, onProgress() {}, onCache: (event) => events.push(event) });
      return events.map((event) => event.result);
    };
    assert.deepEqual(await render(project), ['saved', 'saved']);
    assert.deepEqual(await render(project), ['reused', 'reused']);
    project.scenes[0].text = '新字幕';
    assert.deepEqual(await render(project), ['saved', 'reused']);
    project.bgmVolume = 0.15;
    assert.deepEqual(await render(project), ['reused', 'reused']);
    const lock = path.join(cacheDirectory, 'write.lock');
    await writeFile(lock, '', { flag: 'wx' });
    const lockedFiles = (await readdir(cacheDirectory)).sort();
    const differentScene = { ...project, scenes: [project.scenes[0], { ...project.scenes[1], text: '另一镜新字幕' }] };
    assert.deepEqual(await render(differentScene), ['reused', 'unavailable']);
    assert.deepEqual((await readdir(cacheDirectory)).sort(), lockedFiles);
    assert.equal(await readFile(lock, 'utf8'), '');
    await rm(lock);
    const names = (await readdir(cacheDirectory)).filter((name) => name.endsWith('.mp4'));
    for (const name of names) await writeFile(path.join(cacheDirectory, name), '半成品');
    assert.deepEqual(await render(project), ['saved', 'saved']);
    for (const name of names) assert.equal(await readFile(path.join(cacheDirectory, name), 'utf8'), '半成品');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('显式取消保留完成镜头，后续明确导出只补缺镜，不覆盖旧成片', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/cache-cancel-'));
  try {
    const project = await createDemo(path.join(directory, 'assets'));
    project.scenes = project.scenes.slice(0, 2).map((scene) => ({ ...scene, duration: 1 }));
    const controller = new AbortController(); const outputPath = path.join(directory, 'old.mp4');
    const cacheDirectory = path.join(directory, 'cache'); await writeFile(outputPath, '旧成片');
    await assert.rejects(exportVideo({ project, outputPath, cacheDirectory, signal: controller.signal,
      size: { width: 160, height: 284 }, onProgress() {}, onCache: (event) => { if (event.result === 'saved') controller.abort(); } }), ExportCancelled);
    assert.equal(await readFile(outputPath, 'utf8'), '旧成片');
    const results: string[] = [];
    await exportVideo({ project, outputPath, cacheDirectory, signal: new AbortController().signal,
      size: { width: 160, height: 284 }, onProgress() {}, onCache: (event) => results.push(event.result) });
    assert.deepEqual(results, ['reused', 'saved']);
    assert.ok(!(await readdir(directory)).some((name) => name.startsWith('.yingxu-export-')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('带已退出 PID 的缓存元数据锁可在下一次明确保存时接管', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/cache-metadata-lock-'));
  try {
    const cacheDirectory = path.join(directory, 'cache');
    const source = path.join(directory, 'source.mp4');
    const key = 'a'.repeat(64);
    const lock = path.join(cacheDirectory, 'write.lock');
    await writeFile(source, '固定测试成片', { flag: 'wx' });
    await mkdir(cacheDirectory, { recursive: true });
    await writeFile(lock, JSON.stringify({ version: 1, pid: 2147483647, token: randomUUID(), startedAt: new Date().toISOString() }), { flag: 'wx' });

    const cache = new RenderCache(cacheDirectory);
    assert.equal(await cache.save(key, source, new AbortController().signal), true);
    await assert.rejects(stat(lock), { code: 'ENOENT' });
    assert.equal(await cache.restore(key, path.join(directory, 'restored.mp4'), new AbortController().signal, async () => {}), true);
    assert.equal(await readFile(path.join(directory, 'restored.mp4'), 'utf8'), '固定测试成片');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
