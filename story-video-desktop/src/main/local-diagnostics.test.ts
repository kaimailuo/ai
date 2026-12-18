import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createProject } from '../shared/project';
import { localDiagnosticSnapshot, countDiagnosticProbeFiles } from './local-diagnostics';
import { RecoveryStore } from './recovery-store';

test('本地诊断只写入临时探针并保留外部边界未探测', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-diagnostics-'));
  try {
    const store = new RecoveryStore(directory);
    const snapshot = await localDiagnosticSnapshot(directory, await store.overview(), {
      freeDiskMiB: 100, freeMemoryMiB: 200, processMemoryMiB: 30, cpuCount: 4,
    }, store);
    assert.equal(snapshot.checks.find((check) => check.id === 'storage-write')?.status, 'pass');
    assert.equal(snapshot.checks.find((check) => check.id === 'credentials')?.status, 'not-probed');
    assert.equal(snapshot.checks.find((check) => check.id === 'service')?.status, 'not-probed');
    assert.equal(await countDiagnosticProbeFiles(directory), 0);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('清理只移除已明确放弃的自动草稿索引，任务与产物仍保留', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-diagnostics-cleanup-'));
  try {
    const store = new RecoveryStore(directory);
    const project = createProject();
    const id = project.scenes[0].id;
    await store.saveDraft({ id, revision: 1, sourceFilePath: null, project });
    await store.dismissDraft(id, 1);
    const task = await store.begin('image', 1);
    const before = await store.cleanupPreview();
    assert.deepEqual(before, { dismissedDrafts: 1, taskRecordsKept: 1, artifactsKept: true });
    const result = await store.cleanupDismissedDrafts();
    assert.deepEqual(result, { removedDrafts: 1, dismissedDrafts: 0, taskRecordsKept: 1, artifactsKept: true });
    assert.equal((await store.overview()).tasks[0].id, task);
    const draftFiles = await readdir(path.join(store.directory, 'drafts'));
    assert.deepEqual(draftFiles, []);
    assert.ok((await readFile(path.join(store.directory, 'tasks', `${task}.json`), 'utf8')).includes(task));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
