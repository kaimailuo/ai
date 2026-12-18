import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendNotice, noticeEntrySchema, parseNoticeHistory, serializeNoticeHistory, type NoticeEntry } from './notice';

test('通知记录按最新在前并限制 20 条，不修改原数组', () => {
  const initial: NoticeEntry[] = [];
  let entries = initial;
  for (let index = 0; index < 21; index += 1) entries = appendNotice(entries, index === 20 ? 'error' : 'info', `消息 ${index}`, `2026-12-11T00:00:${String(index).padStart(2, '0')}.000Z`);
  assert.equal(initial.length, 0); assert.equal(entries.length, 20); assert.equal(entries[0].message, '消息 20'); assert.equal(entries.at(-1)?.message, '消息 1'); assert.equal(entries[0].kind, 'error');
  assert.doesNotThrow(() => noticeEntrySchema.parse(entries[0]));
});

test('通知正文必须非空且有上限', () => {
  assert.throws(() => appendNotice([], 'info', '   '), /too_small/);
  assert.throws(() => appendNotice([], 'info', 'x'.repeat(2001)), /too_big/);
});

test('通知历史可序列化并恢复，损坏或超限数据安全丢弃', () => {
  const entries = [appendNotice([], 'info', '可恢复', '2026-12-12T00:00:00.000Z')[0]];
  assert.deepEqual(parseNoticeHistory(serializeNoticeHistory(entries)), entries);
  assert.deepEqual(parseNoticeHistory('{bad json'), []);
  assert.deepEqual(parseNoticeHistory(JSON.stringify([...entries, ...Array.from({ length: 20 }, (_, index) => ({ ...entries[0], id: `00000000-0000-4000-8000-${String(index + 2).padStart(12, '0')}` }))])), []);
});
