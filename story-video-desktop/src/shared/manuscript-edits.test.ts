import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newManuscript, restoreManuscript } from './script-desk';
import { adoptManuscriptEdits, previewManuscriptEdits } from './manuscript-edits';

const block = (type: string, body: string, target = 'current.md') => ['```' + type + ' ' + target, body, '```'].join('\n');
const edit = (quote: string, next: string) => block('EDIT', [quote, '=======', next].join('\n'));

test('带说明的二创稿修改按原文唯一定位，忽略说明，改名后禁止沿用旧预览', () => {
  const row = newManuscript('晨港', '晨光照亮了港湾。远处的白帆升起。');
  const change = (name: string, quote: string, value: string) => ['<<<EDIT path="二创稿/' + name + '.md">>>', '<<<OLD>>>', quote, '<<<NEW>>>', value, '<<<END>>>'].join('\r\n');
  const raw = ['说明', change('晨港', '晨光照亮了港湾。', '晨光初现。'), '调整下句', change('当前稿件', '远处的白帆升起。', '白帆升起。'), '完成'].join('\n');
  const proposal = previewManuscriptEdits(row, raw);
  assert.equal(proposal.result, '晨光初现。白帆升起。');
  assert.throws(() => adoptManuscriptEdits({ ...row, title: '暮桥' }, proposal), /已改变/);
  for (const invalid of [change('暮桥', row.text, '更改'), change('晨港', '远处', '近处'), raw.slice(0, -9), raw.replace('<<<NEW>>>', ''), raw.replace('二创稿/', '引用来源/')]) {
    assert.throws(() => previewManuscriptEdits(row, invalid));
  }
});

test('同名稿件按完整路径区分，移动后不能采用旧预览', () => {
  const item = { ...newManuscript('稿件', '旧稿'), folder: '甲/一' };
  const file = (name: string) => '<<<FILE path="二创稿/' + name + '/稿件.md">>>\n新稿\n<<<END>>>';
  const preview = previewManuscriptEdits(item, file('甲/一'));
  assert.equal(adoptManuscriptEdits(item, preview).text, '新稿');
  assert.throws(() => adoptManuscriptEdits({ ...item, folder: '乙' }, preview), /已改变/);
  const other = previewManuscriptEdits(item, file('乙'));
  assert.equal(other.newFolder, '乙'); assert.equal(other.newTitle, item.title);
  for (const name of ['../甲', '甲/skills', '引用来源', '甲/.隐藏']) assert.throws(() => previewManuscriptEdits(item, file(name)));
});

test('同一二创稿按回复顺序修改，后续引用新文，失败时不会采用部分结果', () => {
  const item = newManuscript('原稿', '原稿没有改变。');
  const blocks = ['<<<FILE path="二创稿/新篇.md">>>', '晨光映在海上。', '<<<END>>>',
    '<<<EDIT path="二创稿/新篇.md">>>', '<<<OLD>>>', '晨光映在海上。', '<<<NEW>>>', '暮色照亮街头。', '<<<END>>>',
    '<<<EDIT path="二创稿/新篇.md">>>', '<<<OLD>>>', '暮色照亮街头。', '<<<NEW>>>', '晚霞洒满老街。', '<<<END>>>'];
  const proposal = previewManuscriptEdits(item, blocks.join('\n'));
  assert.equal(proposal.result, '晚霞洒满老街。'); assert.equal(proposal.newTitle, '新篇');
  blocks[11] = '已经消失的旧稿。';
  assert.throws(() => previewManuscriptEdits(item, blocks.join('\n')), /找不到/);
  assert.equal(item.text, '原稿没有改变。');
});

test('新标题仅可另建稿件，来源、绝对路径和跨目录不可写', () => {
  const item = newManuscript('甲', '原文');
  const preview = (path: string) => previewManuscriptEdits(item, '说明\n<<<FILE path="' + path + '">>>\n正文\n<<<END>>>');
  const proposal = preview('二创稿/第二稿.md');
  assert.equal(proposal.newTitle, '第二稿');
  assert.throws(() => adoptManuscriptEdits(item, proposal), /单独创建/);
  assert.equal(adoptManuscriptEdits(item, preview('二创稿/甲.md')).text, '正文');
  for (const path of ['引用来源/甲.md', '二创稿/../甲.md', '/tmp/甲.md', '二创稿/.甲.md', '二创稿/甲.txt']) assert.throws(() => preview(path));
});

test('多处修改按原稿定位，容忍换行差异，回退保留来源', () => {
  const row = newManuscript('灯塔', '早晨🌅\n\n  远处  海鸟\n日落');
  const proposal = previewManuscriptEdits(row, [edit('日落', '天黑'), edit('远处 海鸟', '远处的海鸟')].join('\n'));
  assert.equal(proposal.normalized, true);
  const updated = adoptManuscriptEdits(row, proposal);
  assert.equal(updated.text, '早晨🌅\n\n  远处的海鸟\n天黑');
  assert.equal(updated.source, row.text);
  assert.equal(restoreManuscript(updated, updated.versions[0].id).text, row.text);
  assert.throws(() => adoptManuscriptEdits(updated, proposal), /已改变/);
  assert.throws(() => adoptManuscriptEdits(newManuscript('同名', row.text), proposal), /已改变/);
});

test('全文替换限当前稿件，拒绝改写来源、路径、混合块、空稿和超长稿', () => {
  const row = newManuscript('标题', '第一句');
  const preview = (value: string) => previewManuscriptEdits(row, value);
  assert.equal(preview(block('FILE', '第二句')).result, '第二句');
  for (const target of ['source.md', '../current.md', '/tmp/other.md']) assert.throws(() => preview(block('FILE', '新稿', target)), /仅接受/);
  assert.throws(() => preview(block('FILE', '新稿') + '\n' + edit('第一句', '旧稿')), /全文替换/);
  assert.throws(() => preview(block('FILE', '字'.repeat(30001))), /30000/);
  assert.throws(() => preview(edit('第一句', '')), /不能为空/);
});

test('任一处引用不唯一、重叠或缺失时不产生可采用的结果', () => {
  const row = newManuscript('示例', '甲乙丙，甲  乙，甲 乙');
  const preview = (...parts: string[]) => previewManuscriptEdits(row, parts.join('\n'));
  assert.throws(() => preview(edit('甲 乙', '新')), /多次/);
  assert.throws(() => preview(edit('甲乙', '一'), edit('乙丙', '二')), /重叠/);
  assert.throws(() => preview(edit('甲乙', '一'), edit('新内容', '二')), /找不到/);
  assert.throws(() => preview(edit('甲乙', '一').slice(0, -3)), /尚未结束/);
  assert.equal(row.text, row.source);
});
