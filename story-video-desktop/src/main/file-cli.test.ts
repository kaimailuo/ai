import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FileCliService } from './file-cli';
import { fileCliResultSchema, fileCliTaskSchema } from '../shared/file-cli';

async function fixture(): Promise<{ root: string; service: FileCliService }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'yingxu-file-cli-'));
  return { root, service: new FileCliService(root) };
}

test('文件式 CLI 扫描 inbox，写入 results/tasks 并归档请求', async () => {
  const { root, service } = await fixture();
  const id = '00000000-0000-4000-8000-000000000010';
  await service.prepare();
  await writeFile(path.join(service.inbox, 'split.json'), JSON.stringify({ id, command: 'split_script', script: '第一句。第二句。' }));
  await service.scanOnce();
  const result = fileCliResultSchema.parse(JSON.parse(await readFile(path.join(service.results, `${id}.json`), 'utf8')) as unknown);
  const task = fileCliTaskSchema.parse(JSON.parse(await readFile(path.join(service.tasks, `${id}.json`), 'utf8')) as unknown);
  assert.equal(result.ok, true); assert.equal(task.state, 'done'); assert.equal((result.result as { scenes: unknown[] }).scenes.length, 2);
  assert.equal((await readdir(service.inbox)).length, 0); assert.equal((await readdir(service.processed)).length, 1);
  await service.setEnabled(true); await service.stop();
  const restarted = new FileCliService(root); assert.equal((await restarted.status()).enabled, true);
  await restarted.setEnabled(false); await restarted.stop(); assert.equal((await restarted.status()).enabled, false); assert.equal(root.startsWith(os.tmpdir()), true);
});

test('重复编号的错误请求保留首次结果和两份同名输入', async () => {
  const { service } = await fixture();
  await service.prepare();
  const id = crypto.randomUUID();
  const file = path.join(service.inbox, '复用名称.json');
  for (const command of ['presets', 'unknown']) {
    await writeFile(file, JSON.stringify({ id, command }));
    await service.scanOnce();
  }
  const result = JSON.parse(await readFile(path.join(service.results, id + '.json'), 'utf8'));
  assert.equal(result.ok, true);
  assert.equal(result.command, 'presets');
  assert.equal((await readdir(service.processed)).length, 2);
  await service.stop();
});

test('文件式 CLI 保留无效请求的失败结果，不重复消费', async () => {
  const { service } = await fixture();
  await service.prepare();
  const id = '00000000-0000-4000-8000-000000000011';
  await writeFile(path.join(service.inbox, 'invalid.json'), JSON.stringify({ id, command: 'split_script' }));
  await service.scanOnce(); await service.scanOnce();
  const result = fileCliResultSchema.parse(JSON.parse(await readFile(path.join(service.results, `${id}.json`), 'utf8')) as unknown);
  assert.equal(result.ok, false); assert.match(result.error ?? '', /split_script/); assert.equal((await readdir(service.inbox)).length, 0);
  await service.stop();
});
