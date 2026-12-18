import assert from 'node:assert/strict';
import test from 'node:test';
import { bookExactAddPlanSchema, createLocalBookExactAddPlan } from './book-exact-add';

test('本地精准添加计划保留移动端优先和电脑版回退链接', () => {
  const plan = createLocalBookExactAddPlan({ title: '夜港来信', mobileUrl: 'https://m.dangdang.com/product/123', desktopUrl: 'https://product.dangdang.com/123.html' });
  assert.equal(plan.source, 'local-exact');
  assert.equal(plan.preferredUrl, 'mobile');
  assert.equal(bookExactAddPlanSchema.safeParse(plan).success, true);
});

test('本地精准添加计划拒绝空书名和双链接缺失', () => {
  assert.throws(() => createLocalBookExactAddPlan({ title: '  ', mobileUrl: 'https://example.com/book' }), /必须填写具体书名/u);
  assert.throws(() => createLocalBookExactAddPlan({ title: '夜港来信' }), /至少填写移动端商品页或电脑版回退链接/u);
  const desktop = createLocalBookExactAddPlan({ title: '夜港来信', desktopUrl: 'https://example.com/book' });
  assert.equal(desktop.preferredUrl, 'desktop');
});
