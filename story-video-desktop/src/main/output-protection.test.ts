import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { createProject } from '../shared/project';
import { playgroundJobSchema } from '../shared/playground';
import { writeCover } from './branding';
import { exportVideo } from './exporter';
import { writePlaygroundAsset } from './playground-assets';

test('目录别名下的封面、实验室预览和 MP4 目标不能替换原图或历史视频', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'yingxu-output-'));
  try {
    const alias = path.join(dir, '别名');
    await symlink(dir, alias);
    const image = path.join(dir, '原图.png');
    const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#112233' } }).png().toBuffer();
    await writeFile(image, original);
    const project = createProject();
    project.scenes[0].imagePath = image;
    const target = path.join(alias, '原图.png');
    await assert.rejects(writeCover(project, 0, target), /不能覆盖/);
    const job = playgroundJobSchema.parse({
      id: crypto.randomUUID(), mode: 'reference', prompt: '样本', aspect: 'portrait',
      referencePaths: [path.join(dir, '其他.png'), image], sourceSceneId: null,
      createdAt: new Date().toISOString(), status: 'local-preview',
    });
    await assert.rejects(writePlaygroundAsset(job, 'image', target), /不能覆盖/);
    assert.deepEqual(await readFile(image), original);
    const video = path.join(dir, '历史.mp4');
    await writeFile(video, '历史视频');
    project.scenes[0].videoVersions = [{ id: crypto.randomUUID(), createdAt: new Date().toISOString(),
      path: video, start: 0, volume: 1, speed: 1, fadeIn: 0, fadeOut: 0 }];
    await assert.rejects(exportVideo({ project, outputPath: path.join(alias, '历史.mp4'),
      signal: new AbortController().signal, onProgress() {} }), /不能覆盖/);
    assert.equal(await readFile(video, 'utf8'), '历史视频');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
