import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { diagnosticReport } from './diagnostics';
import { atomicJson, RecoveryStore } from './recovery-store';
import type { RecoveryOverview } from '../shared/recovery';

test('阶段与产物事件原子保存、终态不重复、旧任务不补造历史', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/task-events-unit-'));
  try {
    const store = new RecoveryStore(directory);
    const requestId = randomUUID();
    const id = await store.begin('image', 2, undefined, undefined, requestId);
    await store.phase(id, 'downloading'); await store.phase(id, 'downloading');
    await store.phase(id, 'validating'); await store.phase(id, 'writing');
    const image = path.join(directory, 'candidate.png'); await writeFile(image, 'hash-only-fixture');
    await store.item(id, { kind: 'image', path: image }); await store.item(id);
    await store.finish(id, 'done'); await store.finish(id, 'failed');
    const record = path.join(store.directory, 'tasks', `${id}.json`);
    const task = (await store.overview()).tasks[0];
    assert.equal(task.state, 'partial'); assert.equal(task.requestId, requestId);
    assert.deepEqual(task.events?.map((event) => event.type), ['started', 'phase', 'phase', 'phase', 'item', 'item', 'finished']);
    assert.deepEqual(task.events?.map((event) => event.sequence), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(task.events?.[4].artifactId, task.artifacts[0].id);
    await assert.rejects(store.phase(id, 'requesting'), /已经结束/);
    const old = { ...task, events: undefined, requestId: undefined }; await atomicJson(record, old);
    const original = await readFile(record, 'utf8');
    const reopened = await new RecoveryStore(directory).overview();
    assert.equal(reopened.tasks[0].events, undefined);
    assert.equal(await readFile(record, 'utf8'), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('诊断导出严格选择字段，排除正文、路径、配置与反射秘密', () => {
  const secret = 'DO-NOT-EXPORT-PRIVATE';
  const now = new Date().toISOString();
  const overview = {
    drafts: [{ title: secret, excerpt: secret, sourceFilePath: `/private/${secret}` }], warnings: [secret],
    tasks: [{ id: randomUUID(), sessionId: randomUUID(), ownerPid: 123, workspaceId: randomUUID(),
      kind: 'image', state: 'failed', phase: 'finished', createdAt: now, updatedAt: now, total: 1, processed: 1, succeeded: 1, failed: 0,
      apiKey: secret, model: secret, exportContext: { snapshot: secret },
      artifacts: [{ id: randomUUID(), kind: 'image', bytes: 5, sha256: 'a'.repeat(64), path: `/private/${secret}`, sceneId: secret, image: { prompt: secret } }],
      events: [{ sequence: 1, at: now, type: 'finished', phase: 'finished', processed: 1, succeeded: 1, failed: 0, response: secret }],
    }],
  } as unknown as RecoveryOverview;
  const report = diagnosticReport(overview, { version: '0.6.0', platform: 'darwin', arch: 'x64' });
  assert.ok(!JSON.stringify(report).includes(secret));
  assert.equal(report.summary.visibleDrafts, 1); assert.equal(report.summary.warnings, 1);
  assert.equal(report.tasks[0].events.length, 1); assert.equal(report.tasks[0].artifacts[0].sha256, 'a'.repeat(64));
});

test('损坏事件记录拒绝阶段写入，原记录保持', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/task-events-failure-'));
  try {
    const store = new RecoveryStore(directory); const id = await store.begin('image', 1);
    const file = path.join(store.directory, 'tasks', `${id}.json`);
    const original = await readFile(file, 'utf8');
    const invalid = { ...JSON.parse(original) as object, events: 'invalid' };
    await atomicJson(file, invalid);
    await assert.rejects(store.phase(id, 'writing'));
    assert.equal(await readFile(file, 'utf8'), JSON.stringify(invalid));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
