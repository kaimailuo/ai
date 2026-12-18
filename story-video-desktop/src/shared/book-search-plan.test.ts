import assert from 'node:assert/strict';
import test from 'node:test';
import { bookSearchPlanSchema, createLocalBookSearchPlan } from './book-search-plan';

test('本地搜书计划按主题、赛道和页数生成固定 URL 模板', () => {
  const plan = createLocalBookSearchPlan({ topic: '悬疑反转', category: '故事', pages: 3 });
  assert.equal(plan.source, 'local-plan');
  assert.equal(plan.query, '悬疑反转 故事');
  assert.equal(plan.sort, 'sales-desc');
  assert.equal(plan.urls.length, 3);
  assert.equal(new URL(plan.urls[0] ?? '').searchParams.get('key'), '悬疑反转 故事');
  assert.match(plan.urls[2] ?? '', /page_index=3/u);
  assert.equal(bookSearchPlanSchema.safeParse(plan).success, true);
});

test('本地搜书计划不访问外部站点且拒绝无效输入', () => {
  assert.throws(() => createLocalBookSearchPlan({ topic: '  ', category: '' }), /至少填写快捷赛道、自定义主题或搜书赛道/u);
  assert.throws(() => createLocalBookSearchPlan({ topic: '悬疑', pages: 4 }), /只能是 1 至 3 页/u);
  const first = createLocalBookSearchPlan({ topic: '固定主题' });
  const second = createLocalBookSearchPlan({ topic: '固定主题' });
  assert.deepEqual({ ...first, generatedAt: '' }, { ...second, generatedAt: '' });
  assert.ok(first.urls.every((url) => url.startsWith('https://search.dangdang.com/')));
});

test('快捷赛道与多个自定义主题按关键词展开并合并重复 URL', () => {
  const plan = createLocalBookSearchPlan({ quickTrack: '故事', topics: ['故事', '悬疑'], category: '小说', pages: 2 });
  assert.deepEqual(plan.queries, ['故事', '悬疑']);
  assert.equal(plan.urls.length, 4);
  assert.equal(new URL(plan.urls[0] ?? '').searchParams.get('key'), '故事 小说');
  assert.equal(new URL(plan.urls[1] ?? '').searchParams.get('page_index'), '2');
  assert.equal(new URL(plan.urls[2] ?? '').searchParams.get('key'), '悬疑 小说');
});
