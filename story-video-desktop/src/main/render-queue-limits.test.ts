import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { RenderQueue } from './render-queue';
import { createProject, projectSchema } from '../shared/project';

function largeProject(bytes: number) {
  const project = createProject();
  project.rewriteHistory = Array.from({ length: 35 }, () => ({ id: randomUUID(), createdAt: new Date().toISOString(), original: 'a'.repeat(30000), rewritten: 'b'.repeat(30000), instructions: '', model: 'local' }));
  const parsed = projectSchema.parse(project); const overhead = Buffer.byteLength(JSON.stringify(parsed)) - bytes;
  assert.ok(overhead >= 0 && overhead < 30000); const last = parsed.rewriteHistory.at(-1)!; last.rewritten = last.rewritten.slice(overhead);
  assert.equal(Buffer.byteLength(JSON.stringify(parsed)), bytes); return parsed;
}

test('并发加入恰好20项；第21项拒绝保持磁盘字节，取消等待项仍占记录直至明确移除', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-limit-unit-'));
  try {
    const queue = new RenderQueue(directory, async () => assert.fail('没有明确开始不执行'));
    const ids = await Promise.all(Array.from({ length: 20 }, () => queue.add(createProject()))); const file = path.join(directory, 'queue-v1.json'); const before = await readFile(file);
    assert.equal(new Set(ids).size, 20); await assert.rejects(queue.add(createProject()), /最多保留 20 项/); assert.deepEqual(await readFile(file), before);
    await queue.cancel(ids[0]); await assert.rejects(queue.add(createProject()), /最多保留 20 项/); await queue.forget(ids[0]); await queue.add(createProject());
    const items = (await new RenderQueue(directory, async () => assert.fail('重开不执行')).overview()).items; assert.equal(items.length, 20); assert.ok(items.every((item) => item.state === 'queued'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('2MiB单快照与24MiB合计边界包含JSON开销；拒绝时旧状态保持且写锁释放', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-byte-limit-unit-'));
  try {
    const queue = new RenderQueue(directory, async () => assert.fail('不执行大快照'));
    await assert.rejects(queue.add(largeProject(2 * 1024 ** 2 + 1)), /超过 2 MiB/);
    const project = largeProject(2 * 1024 ** 2); for (let i = 0; i < 11; i++) await queue.add(project);
    const file = path.join(directory, 'queue-v1.json'); const before = await readFile(file); assert.ok(before.length < 24 * 1024 ** 2);
    await assert.rejects(queue.add(project), /合计超过 24 MiB/); assert.deepEqual(await readFile(file), before);
    await queue.add(createProject()); assert.equal((await queue.overview()).items.length, 12);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
