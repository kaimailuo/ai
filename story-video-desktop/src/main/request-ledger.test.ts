import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { DuplicateRequestError, RecoveryStore } from './recovery-store';
import { requestAI } from './ai/client';
import { startMockAI } from '../../scripts/helpers/mock-ai';

test('同一请求身份跨存储实例原子防重，终态和重开不解除占位', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/request-ledger-'));
  try {
    const requestId = randomUUID(); const one = new RecoveryStore(directory); const two = new RecoveryStore(directory);
    const attempts = await Promise.allSettled([one.begin('rewrite', 1, undefined, undefined, requestId), two.begin('rewrite', 1, undefined, undefined, requestId)]);
    assert.equal(attempts.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = attempts.find((result) => result.status === 'rejected'); assert.ok(rejected?.status === 'rejected' && rejected.reason instanceof DuplicateRequestError);
    const accepted = attempts.find((result) => result.status === 'fulfilled'); assert.ok(accepted?.status === 'fulfilled');
    await one.finish(accepted.value, 'cancelled');
    await assert.rejects(new RecoveryStore(directory).begin('speech', 1, undefined, undefined, requestId), DuplicateRequestError);
    assert.equal((await two.overview()).tasks.length, 1);
    const claim = await readFile(path.join(one.directory, 'requests', requestId + '.json'), 'utf8');
    assert.deepEqual(Object.keys(JSON.parse(claim) as object).sort(), ['createdAt', 'requestId', 'taskId']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('服务返回 Token 用量持久化；同一调用身份只到本机 HTTP 一次', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/request-usage-'));
  const mock = await startMockAI();
  try {
    const store = new RecoveryStore(directory); const requestId = randomUUID();
    const id = await store.begin('rewrite', 1, undefined, undefined, requestId);
    const result = await requestAI({ settings: { baseUrl: mock.baseUrl, model: 'mock', timeoutSeconds: 5 }, apiKey: 'local-ledger-only',
      request: { id: requestId, kind: 'rewrite', script: '清晨的城市。', category: 'story', instructions: '' }, signal: new AbortController().signal,
      onUsage: (usage) => store.usage(id, usage) });
    assert.ok(result.usage); await store.textResult(id, result); await store.finish(id, 'done');
    await assert.rejects(store.begin('rewrite', 1, undefined, undefined, requestId), DuplicateRequestError);
    assert.equal(mock.requests.length, 1);
    assert.deepEqual((await new RecoveryStore(directory).overview()).tasks[0].usage, result.usage);
    await assert.rejects(store.usage(id, { totalTokens: 999 }), /已经结束/);
  } finally { await mock.close(); await rm(directory, { recursive: true, force: true }); }
});
