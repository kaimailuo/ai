import test from 'node:test';
import assert from 'node:assert/strict';
import { createBenchmarkDraft, splitBenchmarkKeywords } from './benchmark';

test('对标关键词按中文和英文分隔符去重并保留顺序', () => {
  assert.deepEqual(splitBenchmarkKeywords('悬疑，短故事\n悬疑;反转'), ['悬疑', '短故事', '反转']);
});

test('对标关键词草稿保存来源书目和本地备注', () => {
  const draft = createBenchmarkDraft({
    query: '悬疑, 反转',
    sourceBookId: '8f8c1c6f-2d04-4f17-8c24-0f6ec9e97d77',
    sourceBookTitle: '夜港来信',
    notes: '只作为本地检索草稿。',
  });
  assert.deepEqual(draft.keywords, ['悬疑', '反转']);
  assert.equal(draft.sourceBookTitle, '夜港来信');
  assert.equal(draft.notes, '只作为本地检索草稿。');
});

test('空关键词和超过上限会拒绝', () => {
  assert.throws(() => splitBenchmarkKeywords(' , ，\n'), /至少一个/u);
  assert.throws(() => splitBenchmarkKeywords(Array.from({ length: 21 }, (_, index) => `词${index}`).join(',')), /最多保存 20/u);
});
