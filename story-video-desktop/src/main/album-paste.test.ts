import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { savePastedImage } from './album-paste';

test('粘贴图片转正、去重并保留被外部修改的副本', async () => {
  const folder = await mkdtemp(path.resolve('artifacts/paste-test-'));
  try {
    const data = await sharp({ create: { width: 40, height: 60, channels: 3, background: 'red' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const image = await savePastedImage(folder, new Uint8Array(data));
    const meta = await sharp(image.path).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['png', 60, 40]);
    assert.match(image.preview, /^data:image[/]jpeg;base64,/);
    assert.equal((await savePastedImage(folder, data)).path, image.path);
    await writeFile(image.path, '已改动');
    await assert.rejects(savePastedImage(folder, data), /已改变/);
    assert.equal(await readFile(image.path, 'utf8'), '已改动');
    assert.deepEqual(await readdir(folder), [path.basename(image.path)]);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('拒绝伪装图片、非静态格式和超限输入，不留下文件', async () => {
  const folder = await mkdtemp(path.resolve('artifacts/paste-reject-'));
  try {
    await assert.rejects(savePastedImage(folder, Buffer.from('bad')), /静态/);
    await assert.rejects(savePastedImage(folder, Buffer.from('<svg width="10" height="10" xmlns="http://www.w3.org/2000/svg"/>')), /静态/);
    await assert.rejects(savePastedImage(folder, new Uint8Array(24 * 1024 * 1024 + 1)), /24 MiB/);
    assert.deepEqual(await readdir(folder), []);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
