import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readMarkdown } from '../shared/manuscript-file';
import { writeMarkdown } from './manuscript-file';

test('Markdown 支持中文、表情、缩进和段尾空格，拒绝无效编码、过长正文和非文本', async () => {
  assert.deepEqual(await readMarkdown(new File(['\uFEFF# 海🌊  \r\n  早晨\r\n'], '海.md')), { title: '海', text: '# 海🌊  \n  早晨\n' });
  for (const data of [new Uint8Array([255]), '损坏\0文本', '文'.repeat(30001), '  ']) {
    await assert.rejects(readMarkdown(new File([data], '无效.md')));
  }
});

test('另存只发布一个完整正文，竞争写入、已有同名文件和项目扩展名不覆盖', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'yingxu-md-'));
  try {
    const file = path.join(folder, '保存.md');
    const results = await Promise.allSettled(['# 甲\n  原稿', '# 乙\n  新稿'].map(text => writeMarkdown(file, text)));
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    const saved = await readFile(file, 'utf8');
    assert.ok(['# 甲\n  原稿', '# 乙\n  新稿'].includes(saved));
    await assert.rejects(writeMarkdown(file, '其他'), /已存在/);
    await assert.rejects(writeMarkdown(file + '.json', '其他'), /Markdown/);
    assert.deepEqual(await readdir(folder), ['保存.md']);
    assert.equal(await readFile(file, 'utf8'), saved);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
