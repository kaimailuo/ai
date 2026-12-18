import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { requestAI, AIRequestError } from './client';
import { correctScript, validateScriptReview } from '../../shared/ai';
import { startMockAI } from '../../../scripts/helpers/mock-ai';

test('审核单次本机 HTTP，返回引用建议且不修改原文，错误引用与截断拒绝', async () => {
  const mock = await startMockAI();
  try {
    const script = '🌞清晨。';
    const request = { id: randomUUID(), kind: 'review' as const, script, category: 'story' as const, instructions: '' };
    const run = (model: string) => requestAI({ request, settings: { baseUrl: mock.baseUrl, model, timeoutSeconds: 5 }, apiKey: 'local-review-only', signal: new AbortController().signal });
    const result = await run('mock');
    assert.equal(result.kind, 'review'); assert.equal(request.script, script);
    if (result.kind === 'review') { assert.equal(result.report.issues[0].quote, '🌞清'); assert.equal(result.report.issues[0].end, 3); }
    await assert.rejects(run('mock-review-bad-quote'), (error) => error instanceof AIRequestError && error.code === 'invalid_response');
    await assert.rejects(run('mock-truncated'), /长度限制/);
    assert.equal(mock.requests.length, 3);
  } finally { await mock.close(); }
});

test('预审按原文偏移应用用户修订，重叠、过期和清空全文都拒绝', () => {
  const script = '🌞早辰广告词';
  const issue = { start: 2, end: 4, quote: '早辰', category: 'typo', reason: '错字', suggestion: '核对', replacement: '早晨' };
  const report = validateScriptReview({ summary: '检查', issues: [
    { ...issue, start: 4, end: 7, quote: '广告词', category: 'promotion', replacement: '' }, issue,
    { ...issue, start: 3, quote: '辰', category: 'homophone' },
  ] }, script);
  assert.deepEqual(correctScript(script, report, {}), { result: script, count: 0 });
  assert.deepEqual(correctScript(script, report, { 0: '', 1: '新的一天' }), { result: '🌞新的一天', count: 2 });
  assert.throws(() => correctScript(script, report, { 1: '早晨', 2: '晨' }), /重叠/);
  assert.throws(() => correctScript('雨天早晨广告词', report, { 0: '' }), /不匹配/);
  const only = validateScriptReview({ summary: '检查', issues: [{ ...issue, start: 0, end: 2 }] }, '早辰');
  assert.throws(() => correctScript('早辰', only, { 0: '' }), /非空/);
});

test('审核拒绝越界、重复与额外字段，不将建议自动套用正文', () => {
  const issue = { start: 0, end: 2, quote: '清晨', category: 'clarity', reason: '上下文', suggestion: '补充背景' };
  assert.deepEqual(validateScriptReview({ summary: '无问题', issues: [] }, '清晨'), { summary: '无问题', issues: [] });
  assert.throws(() => validateScriptReview({ summary: '建议', issues: [issue, issue] }, '清晨'));
  assert.throws(() => validateScriptReview({ summary: '建议', issues: [{ ...issue, end: 10 }] }, '清晨'));
  assert.throws(() => validateScriptReview({ summary: '建议', issues: [issue], rewritten: '另一篇' }, '清晨'));
  assert.throws(() => validateScriptReview({ summary: '建议', issues: [{ ...issue, end: 1, quote: '\ud83c' }] }, '🌞清晨'));
});
