import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batchTextGroups, mergeBatchText, normalizeBatchText } from './batch-text';

test('按目录和文件名配对多集文本，按集号排序，保留歧义及缺配音记录', () => {
  const files = ['甲/10.txt', '甲/2.md', '乙/2.txt', '甲/2.WAV', '甲/2.mp3', '乙/2.ogg', '.隐藏/2.txt', '甲/2.png']
    .map(webkitRelativePath => ({ webkitRelativePath, name: webkitRelativePath.split('/')[1] }));
  const groups = batchTextGroups(files);
  assert.deepEqual(groups.map(entry => entry.relative), ['甲/2.md', '甲/10.txt', '乙/2.txt']);
  assert.deepEqual(groups.map(entry => entry.recordings.map(file => file.name)), [['2.WAV', '2.mp3'], [], ['2.ogg']]);
});

test('多选散文件时使用本地所在目录，避免同名串集', () => {
  const files = ['/甲/1.txt', '/乙/1.wav', '/甲/1.mp3'].map(path => ({ name: path.split('/').at(-1)!, path, webkitRelativePath: '' }));
  const [group] = batchTextGroups(files, file => file.path);
  assert.deepEqual(group.recordings.map(file => file.path), ['/甲/1.mp3']);
});

test('批量文本导入清理 BOM 和换行并保留文件名', () => {
  assert.deepEqual(normalizeBatchText('/tmp/第一集.txt', '\uFEFF第一行\r\n第二行\r'), { name: '第一集.txt', text: '第一行\n第二行' });
});

test('批量文本追加有明确上限并保留段落边界', () => {
  assert.equal(mergeBatchText('第一集', '第二集'), '第一集\n\n第二集');
  assert.throws(() => mergeBatchText('a'.repeat(30_000), 'b'), /超过 30000 字符上限/);
  assert.throws(() => normalizeBatchText('空.txt', ' \n\t'), /String must contain at least 1 character/);
});
