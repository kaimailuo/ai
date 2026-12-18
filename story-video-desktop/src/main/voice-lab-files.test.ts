import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { copyVoiceAudio } from './voice-lab-files';

async function main() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-voice-lab-'));
  try {
    const source = path.join(directory, 'source.wav');
    const target = path.join(directory, 'saved.wav');
    const bytes = Buffer.from('RIFF-local-voice-fixture');
    await writeFile(source, bytes, { mode: 0o600 });
    await copyVoiceAudio(source, target);
    assert.deepEqual(await readFile(target), bytes);
    assert.deepEqual(await readFile(source), bytes);
    await assert.rejects(() => copyVoiceAudio(source, path.join(directory, 'saved.txt')), /不支持的音频保存路径/);
    await assert.rejects(() => copyVoiceAudio(path.join(directory, 'missing.wav'), target), /素材不存在/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

void main();
