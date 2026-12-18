import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildVoiceLabPreviewWav } from './voice-lab-preview';
import { encodeVoiceLabPreviewMp3 } from './voice-lab-mp3';

test('配音实验室固定试听可另存为 MP3，源 WAV 保留且输出可识别', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-voice-lab-mp3-'));
  try {
    const source = path.join(directory, 'preview.wav');
    const target = path.join(directory, 'preview.mp3');
    const rendered = buildVoiceLabPreviewWav({ text: '本地固定试听。'.repeat(12), voice: 'voice-mp3', speed: 1 });
    await writeFile(source, rendered.buffer, { mode: 0o600 });
    const sourceBefore = await readFile(source);
    await encodeVoiceLabPreviewMp3(source, target);
    assert.deepEqual(await readFile(source), sourceBefore);
    const encoded = await readFile(target);
    assert.ok(encoded.length > 128);
    assert.ok(encoded.subarray(0, 3).toString('ascii') === 'ID3' || encoded[0] === 0xff);
    assert.ok((await stat(target)).size === encoded.length);
    await assert.rejects(() => encodeVoiceLabPreviewMp3(source, path.join(directory, 'bad.wav')), /\.mp3/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
