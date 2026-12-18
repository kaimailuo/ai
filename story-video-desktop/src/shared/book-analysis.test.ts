import assert from 'node:assert/strict';
import test from 'node:test';
import { bookAnalysisSchema, createLocalBookAnalysis } from './book-analysis';

test('本地图书增强只依据书目字段并生成固定候选', () => {
  const analysis = createLocalBookAnalysis({ title: '夜港来信', author: '本地作者', category: '悬疑故事', notes: '人工核对反转节奏' });
  assert.equal(analysis.source, 'local-fixed');
  assert.deepEqual(analysis.basedOn, { title: '夜港来信', author: '本地作者', category: '悬疑故事', notes: '人工核对反转节奏' });
  assert.ok(analysis.sellingPoints.length >= 3);
  assert.ok(analysis.keywords.includes('悬疑故事'));
  assert.equal(bookAnalysisSchema.safeParse(analysis).success, true);
});

test('本地图书增强拒绝空书名，不读取外部数据', () => {
  assert.throws(() => createLocalBookAnalysis({ title: '  ' }), /String must contain at least 1 character/u);
});

test('相同书目字段的本地增强结构稳定但时间戳独立', () => {
  const first = createLocalBookAnalysis({ title: '时间的秩序', category: '知识图书' });
  const second = createLocalBookAnalysis({ title: '时间的秩序', category: '知识图书' });
  assert.deepEqual({ ...first, generatedAt: '' }, { ...second, generatedAt: '' });
  assert.notEqual(first.generatedAt, '');
});
