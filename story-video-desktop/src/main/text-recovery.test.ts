import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RecoveryStore } from './recovery-store';
import { generationParameters } from './generation-parameters';
import type { AISettings, RecoveredTextResult, TextRecoveryRequest } from '../shared/ai';

const settings: AISettings = { baseUrl: 'http://127.0.0.1:1/v1', model: 'local-fixture-only', timeoutSeconds: 60 };
const request = (kind: TextRecoveryRequest['kind'] = 'rewrite'): TextRecoveryRequest => ({ id: randomUUID(), kind, script: '窗前有人。', category: 'story', instructions: '保持原意' });
const rewrite = { kind: 'rewrite', model: settings.model, text: '有人站在窗前。' } as const;

async function fixture(run: (directory: string, store: RecoveryStore) => Promise<void>) {
  const directory = await mkdtemp(path.resolve('artifacts/text-recovery-'));
  try { await run(directory, new RecoveryStore(directory)); } finally { await rm(directory, { recursive: true, force: true }); }
}
async function save(store: RecoveryStore, input: TextRecoveryRequest, value: unknown, options: { fingerprint?: boolean; finish?: boolean; segment?: boolean } = {}) {
  const id = await store.begin(input.kind, 1, randomUUID(), undefined, input.id);
  if (options.fingerprint !== false) await store.setParameters(id, generationParameters(input.kind, { ...input, ...(options.segment ? { segment: { index: 1, total: 2 } } : {}) }, settings));
  await store.textResult(id, value); if (options.finish !== false) await store.finish(id, 'done');
  const artifact = (await store.parameters(id)).artifacts[0];
  return { id, artifact };
}

test('正常重开后显式恢复短文候选，跨调用身份匹配，任务与结果字节不变', () => fixture(async (directory, store) => {
  const input = request(); const saved = await save(store, input, rewrite);
  const taskFile = path.join(store.directory, 'tasks', `${saved.id}.json`); const before = await readFile(taskFile); const resultBytes = await readFile(saved.artifact.path);
  const reopened = new RecoveryStore(directory); await reopened.overview();
  assert.deepEqual(await reopened.prepareTextCandidate(saved.id, saved.artifact.id, { ...input, id: randomUUID(), workspaceId: randomUUID() }, settings), rewrite);
  assert.deepEqual(await readFile(taskFile), before); assert.deepEqual(await readFile(saved.artifact.path), resultBytes);
}));

test('正文／类别／要求／服务配置改变拒绝，不用同标题或工作区替代输入身份', () => fixture(async (_directory, store) => {
  const input = request(); const saved = await save(store, input, rewrite);
  for (const changed of [{ ...input, script: '改变正文。' }, { ...input, category: 'knowledge' as const }, { ...input, instructions: '改变要求' }, { ...input, kind: 'storyboard' as const }]) await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, changed, settings), /不匹配/);
  for (const changed of [{ ...settings, protocol: 'anthropic' as const }, { ...settings, thinkingStrategy: 'off' as const }]) {
    await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, changed), /不匹配/);
  }
  assert.deepEqual(await store.prepareTextCandidate(saved.id, saved.artifact.id, input, { ...settings, protocol: 'openai', thinkingStrategy: 'model_default' }), rewrite);
  for (const changed of [{ ...settings, baseUrl: 'http://127.0.0.1:2/v1' }, { ...settings, model: 'other' }, { ...settings, timeoutSeconds: 61 }]) await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, changed), /不匹配/);
}));

test('旧任务沿用已登记字段恢复，关闭思考时不把旧调用当成同一结果', () => fixture(async (_directory, store) => {
  const input = request(); const saved = await save(store, input, rewrite);
  const file = path.join(store.directory, 'tasks', saved.id + '.json');
  const record = JSON.parse(await readFile(file, 'utf8'));
  record.parameters.adapter = 'openai-compatible-v1-20261203';
  record.parameters.settingsSha256 = createHash('sha256').update(JSON.stringify(settings)).digest('hex');
  await writeFile(file, JSON.stringify(record));
  assert.deepEqual(await store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), rewrite);
  await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, { ...settings, thinkingStrategy: 'off' }), /不匹配/);
}));

test('预览后文件被改写／删除，采用前再次核验拒绝，保持任务记录', () => fixture(async (_directory, store) => {
  const input = request(); const saved = await save(store, input, rewrite);
  const file = path.join(store.directory, 'tasks', `${saved.id}.json`); const before = await readFile(file);
  await store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings);
  await writeFile(saved.artifact.path, JSON.stringify({ ...rewrite, text: '外部替换的结果。' }));
  await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), /改变/);
  await rm(saved.artifact.path); await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings));
  assert.deepEqual(await readFile(file), before);
}));

test('JSON／哈希合法仍须语义结构有效；分镜越界、额外路径、类型／模型错配拒绝', () => fixture(async (_directory, store) => {
  const scene = { text: '窗前有人。', description: '窗边', prompt: '窗前的人', duration: 3, motion: 'still' as const };
  const valid: RecoveredTextResult = { kind: 'storyboard', model: settings.model, scenes: [scene] };
  const input = request('storyboard'); const saved = await save(store, input, valid);
  assert.deepEqual(await store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), valid);
  const invalid = [{ ...valid, scenes: [{ ...scene, duration: 61 }] }, { ...valid, scenes: [{ ...scene, imagePath: '/untrusted/path' }] }, { ...valid, model: 'different' }, rewrite, { ...valid, coverage: { sourceCount: 1, groups: [[1]] } }];
  for (const value of invalid) { const input = request('storyboard'); const saved = await save(store, input, value); await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), /结构/); }
}));

test('审核恢复重新验证原文引用；建议不成为制作审核记录', () => fixture(async (_directory, store) => {
  const input = request('review'); const result: RecoveredTextResult = { kind: 'review', model: settings.model, report: { summary: '测试建议', issues: [{ start: 0, end: 2, quote: '窗前', category: 'style', reason: '测试原因', suggestion: '测试建议' }] } };
  const saved = await save(store, input, result); assert.deepEqual(await store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), result);
  const broken = structuredClone(result); broken.report.issues[0].quote = '错引'; const changed = await save(store, request('review'), broken);
  await assert.rejects(store.prepareTextCandidate(changed.id, changed.artifact.id, input, settings), /引用/);
  assert.equal('production' in result, false);
}));

test('缺指纹旧结果、长文分段、在途任务与错误产物身份均拒绝', () => fixture(async (_directory, store) => {
  const input = request();
  for (const options of [{ fingerprint: false }, { segment: true }, { finish: false }]) {
    const saved = await save(store, { ...input, id: randomUUID() }, rewrite, options);
    await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), /旧任务|不匹配|仍在执行/);
  }
  const saved = await save(store, input, rewrite); await assert.rejects(store.prepareTextCandidate(saved.id, randomUUID(), input, settings), /找不到/);
  await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, { ...input, segment: { index: 1, total: 2 } } as TextRecoveryRequest, settings));
}));

test('候选读取 1MiB 上限，拒绝过大记录而不写新任务', () => fixture(async (_directory, store) => {
  const input = request(); const saved = await save(store, input, rewrite); const file = path.join(store.directory, 'tasks', `${saved.id}.json`); const before = await readFile(file);
  await writeFile(saved.artifact.path, Buffer.alloc(1024 * 1024 + 1, 32));
  await assert.rejects(store.prepareTextCandidate(saved.id, saved.artifact.id, input, settings), /过大/);
  assert.deepEqual(await readFile(file), before);
}));
