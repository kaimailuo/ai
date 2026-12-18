import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileCliPresets, fileCliRequestSchema, fileCliResultSchema, fileCliSchemaDocument, fileCliStatusSchema } from './file-cli';

test('文件式 CLI 请求严格区分本地分句命令', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  assert.equal(fileCliRequestSchema.parse({ id, command: 'split_script', script: '第一句。第二句。' }).command, 'split_script');
  assert.throws(() => fileCliRequestSchema.parse({ id, command: 'split_script' }), /split_script/);
  assert.throws(() => fileCliRequestSchema.parse({ id, command: 'status', script: '不应出现' }), /script/);
});

test('文件式 CLI 文档、预设和结果结构可校验', () => {
  assert.deepEqual(fileCliSchemaDocument.version, 1);
  assert.ok(fileCliPresets.executionModes.includes('direct'));
  assert.doesNotThrow(() => fileCliStatusSchema.parse({ root: '/tmp/cli', inbox: '/tmp/cli/inbox', results: '/tmp/cli/results', tasks: '/tmp/cli/tasks', processed: '/tmp/cli/processed', enabled: false, intervalMs: 2000, pending: 0, resultCount: 0, taskCount: 0 }));
  assert.doesNotThrow(() => fileCliResultSchema.parse({ id: '00000000-0000-4000-8000-000000000001', command: 'status', ok: true, createdAt: '2026-12-11T00:00:00.000Z', finishedAt: '2026-12-11T00:00:00.000Z', result: {} }));
});
