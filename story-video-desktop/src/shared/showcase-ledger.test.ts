import test from 'node:test';
import assert from 'node:assert/strict';
import { createShowcaseLedgerEntry, ledgerDelta } from './showcase-ledger';

const first = createShowcaseLedgerEntry({ name: '夜港来信', date: '2026-12-10', sales: 20 });
const second = createShowcaseLedgerEntry({ name: '夜港来信', date: '2026-12-13', sales: 35 });

test('手工销量台账计算累计增量和日均，并保存换品关联', () => {
  second.action = '换品';
  second.workTitle = '夜港来信成片';
  assert.deepEqual(ledgerDelta([first, second], second), { delta: 15, days: 3, daily: 5 });
  assert.equal(second.action, '换品');
  assert.equal(second.workTitle, '夜港来信成片');
});

test('手工销量台账拒绝负数和非法日期', () => {
  assert.throws(() => createShowcaseLedgerEntry({ name: '书', date: '2026/12/13', sales: 1 }), /YYYY-MM-DD/u);
  assert.throws(() => createShowcaseLedgerEntry({ name: '书', date: '2026-12-13', sales: -1 }), /greater than or equal to 0|大于或等于 0/u);
});
