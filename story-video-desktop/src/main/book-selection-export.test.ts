import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { exportBookSelectionXlsx } from './book-selection-export';

const run = promisify(execFile);

test('图书选品助手导出完整书单为可解压的 XLSX', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-book-export-test-'));
  try {
    const output = path.join(directory, '完整书单.xlsx');
    const entries = [{
      id: crypto.randomUUID(), title: '书名 & 试读', author: '作者 <一>', category: '传统文化', sourceUrl: 'https://example.test/book?a=1&b=2', notes: '保留完整书单', commission: 12.5, favorite: true, created: true, coverPath: '/tmp/cover.png', detailPaths: ['/tmp/detail-1.png', '/tmp/detail-2.png'], createdAt: '2026-12-12T00:00:00.000Z',
    }];
    assert.equal(await exportBookSelectionXlsx(output, entries), output);
    assert.ok((await stat(output)).size > 0);
    await run('/usr/bin/unzip', ['-t', output], { maxBuffer: 1024 * 1024 });
    const sheet = (await run('/usr/bin/unzip', ['-p', output, 'xl/worksheets/sheet1.xml'], { maxBuffer: 1024 * 1024 })).stdout;
    assert.match(sheet, /书名 &amp; 试读/u);
    assert.match(sheet, /作者 &lt;一&gt;/u);
    assert.match(sheet, /12\.5/u);
    assert.match(sheet, /<c r="G2" t="b"><v>1<\/v><\/c>/u);
    assert.match(sheet, /已创作/u);
    assert.match(sheet, /<c r="H2" t="b"><v>1<\/v><\/c>/u);
    assert.match(sheet, /<c r="I2" t="inlineStr"><is><t xml:space="preserve">\/tmp\/cover\.png<\/t><\/is><\/c>/u);
    assert.match(sheet, /<c r="J2"><v>2<\/v><\/c>/u);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('图书选品助手拒绝非 XLSX 目标，不覆盖已有文件', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-book-export-test-'));
  try {
    const output = path.join(directory, '已有.txt');
    await writeFile(output, '保留', 'utf8');
    await assert.rejects(exportBookSelectionXlsx(output, []), /XLSX/u);
    assert.equal(await readFile(output, 'utf8'), '保留');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
