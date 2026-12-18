import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { scanVoiceLabDirectory } from './voice-lab-files';

test('扫描配音目录恢复 MP3 与 voicelab_manifest_v1 元数据', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-voice-lab-scan-'));
  try {
    const nested = path.join(directory, 'nested');
    await mkdir(nested);
    await writeFile(path.join(nested, '晨读.mp3'), Buffer.from([0x49, 0x44, 0x33, 0x01]));
    await writeFile(path.join(directory, '无清单.wav'), Buffer.from([0x52, 0x49, 0x46, 0x46]));
    await writeFile(path.join(directory, 'voicelab_manifest_v1.json'), JSON.stringify({ version: 'voicelab_manifest_v1', entries: [{ path: 'nested/晨读.mp3', name: '晨读女声', voice: 'local-morning', provider: '本机固定响应', createdAt: '2026-12-12T08:00:00.000Z' }] }));
    await writeFile(path.join(directory, '说明.txt'), '只读扫描应跳过');

    const result = await scanVoiceLabDirectory(directory);
    assert.equal(result.candidates.length, 2);
    const withManifest = result.candidates.find((candidate) => candidate.path.endsWith('晨读.mp3'));
    const withoutManifest = result.candidates.find((candidate) => candidate.path.endsWith('无清单.wav'));
    assert.equal(withManifest?.voice, 'local-morning');
    assert.equal(withManifest?.provider, '本机固定响应');
    assert.equal(withManifest?.manifestVersion, 'voicelab_manifest_v1');
    assert.equal(withoutManifest?.voice, '');
    assert.equal(withoutManifest?.manifestVersion, null);
    assert.equal(result.manifestFiles, 1);
    assert.deepEqual(await readFile(path.join(nested, '晨读.mp3')), Buffer.from([0x49, 0x44, 0x33, 0x01]));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('扫描配音目录保留无清单的部分恢复并跳过非音频文件', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-voice-lab-partial-'));
  try {
    await writeFile(path.join(directory, '孤立配音.ogg'), Buffer.from([0x4f, 0x67, 0x67, 0x53]));
    await writeFile(path.join(directory, '忽略.bin'), Buffer.from([0x00]));
    const result = await scanVoiceLabDirectory(directory);
    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0].name, '孤立配音.ogg');
    assert.equal(result.candidates[0].manifestVersion, null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
