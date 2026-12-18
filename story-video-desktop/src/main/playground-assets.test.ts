import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { writePlaygroundAsset, writePlaygroundAssets, writeStyleTransferImage } from './playground-assets';
import { playgroundJobSchema } from '../shared/playground';

const job = playgroundJobSchema.parse({
  id: crypto.randomUUID(), mode: 'cover', prompt: '本地测试画面', aspect: 'portrait', referencePaths: [], sourceSceneId: null,
  createdAt: new Date().toISOString(), status: 'local-preview', attempt: 0, assets: [],
});

test('画图实验室风格化转绘读取源图并写入确定性 PNG，源文件保持不变', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-playground-transfer-'));
  const source = path.join(directory, 'source.png');
  try {
    await sharp({ create: { width: 48, height: 32, channels: 4, background: { r: 220, g: 80, b: 40, alpha: 1 } } }).png().toFile(source);
    const transfer = playgroundJobSchema.parse({
      id: crypto.randomUUID(), mode: 'style-transfer', style: 'sketch', customStyle: '线稿', styleStrength: 0.8,
      prompt: '风格化转绘：线稿', aspect: 'landscape', referencePaths: [source], sourceSceneId: null,
      createdAt: new Date().toISOString(), status: 'local-preview', attempt: 0, assets: [],
    });
    const target = path.join(directory, 'transfer.png');
    const output = await writePlaygroundAsset(transfer, 'image', target);
    assert.equal(output.kind, 'image');
    assert.deepEqual(output.transfer, { cacheHit: false, fallback: false });
    const sourceMeta = await sharp(source).metadata();
    const targetMeta = await sharp(target).metadata();
    assert.deepEqual([targetMeta.width, targetMeta.height], [sourceMeta.width, sourceMeta.height]);
    assert.ok((await readFile(target)).length > 100);
    assert.deepEqual(await sharp(source).metadata(), sourceMeta);
    const cached = await writePlaygroundAsset(transfer, 'image', path.join(directory, 'transfer-cached.png'));
    assert.deepEqual(cached.transfer, { cacheHit: true, fallback: false });
    assert.deepEqual(await sharp(cached.path).metadata(), targetMeta);
    await assert.rejects(() => writePlaygroundAsset(transfer, 'video', path.join(directory, 'transfer.mp4')), /仅支持 PNG/);
    await assert.rejects(() => writePlaygroundAsset(transfer, 'image', source), /不能覆盖源图/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('画图实验室风格化转绘变换失败时回退为源图 PNG，并保留源文件', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-playground-transfer-fallback-'));
  const source = path.join(directory, 'source.jpg');
  const target = path.join(directory, 'fallback.png');
  try {
    await sharp({ create: { width: 40, height: 24, channels: 3, background: { r: 12, g: 130, b: 220 } } }).jpeg().toFile(source);
    const transfer = playgroundJobSchema.parse({
      id: crypto.randomUUID(), mode: 'style-transfer', style: 'gongbi', customStyle: '', styleStrength: 0.5,
      prompt: '回退', aspect: 'landscape', referencePaths: [source], sourceSceneId: null,
      createdAt: new Date().toISOString(), status: 'local-preview', attempt: 0, assets: [],
    });
    const result = await writeStyleTransferImage(transfer, target, () => { throw new Error('模拟变换失败'); });
    assert.deepEqual(result, { cacheHit: false, fallback: true });
    assert.equal((await sharp(target).metadata()).format, 'png');
    assert.equal((await sharp(source).metadata()).format, 'jpeg');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('画图实验室本地固定图片产物可写入并可解码', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-playground-'));
  try {
    const output = await writePlaygroundAsset(job, 'image', path.join(directory, 'preview.png'));
    assert.equal(output.kind, 'image');
    assert.ok((await readFile(output.path)).length > 100);
    const metadata = await sharp(output.path).metadata();
    assert.deepEqual([metadata.width, metadata.height], [360, 640]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('画图实验室本地固定视频产物限制为 MP4 并可读取', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-playground-'));
  try {
    const output = await writePlaygroundAsset(job, 'video', path.join(directory, 'preview.mp4'));
    assert.equal(output.kind, 'video');
    const bytes = await readFile(output.path);
    assert.ok(bytes.length > 1000);
    assert.equal(bytes.subarray(4, 8).toString('ascii'), 'ftyp');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('画图实验室产物目标扩展名与本地路径严格校验', async () => {
  await assert.rejects(() => writePlaygroundAsset(job, 'image', 'relative.png'), /绝对路径/);
  await assert.rejects(() => writePlaygroundAsset(job, 'video', '/tmp/preview.png'), /\.mp4/);
});

test('画图实验室批量保存按已有产物类型写入并避免覆盖旧文件', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-playground-batch-'));
  const second = playgroundJobSchema.parse({
    ...job,
    id: crypto.randomUUID(),
    assets: [
      { kind: 'image', path: '/private/tmp/old.png', createdAt: new Date().toISOString() },
      { kind: 'video', path: '/private/tmp/old.mp4', createdAt: new Date().toISOString() },
    ],
  });
  try {
    const firstRun = await writePlaygroundAssets([job, second], directory);
    assert.deepEqual(firstRun.map((item) => item.assets.map((asset) => asset.kind)), [['image'], ['image', 'video']]);
    for (const item of firstRun) for (const asset of item.assets) assert.ok((await readFile(asset.path)).length > 100);
    const secondRun = await writePlaygroundAssets([job, second], directory);
    assert.ok(secondRun.every((item, index) => item.assets.every((asset, assetIndex) => asset.path !== firstRun[index].assets[assetIndex].path)));
    assert.equal((await readdir(directory)).length, 6);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
