import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadPcmWave } from './audio/wav';
import { buildVoiceLabPreviewWav, generateVoiceLabPreview } from './voice-lab-preview';

test('配音实验室本地固定试听按文本、音色和语速生成可解码 WAV，并报告分段进度', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-voice-lab-'));
  try {
    const progress: number[] = [];
    const result = await generateVoiceLabPreview({ text: '第一段。'.repeat(80), voice: 'voice-a', speed: 1 }, directory, (event) => progress.push(event.completed));
    assert.equal(result.model, 'voice-lab-local-fixed');
    assert.ok(result.segments >= 2);
    assert.equal(progress.at(-1), result.segments);
    const wave = await loadPcmWave(result.path);
    assert.equal(wave.sampleRate, 24000);
    assert.equal(wave.channels, 1);
    assert.ok(wave.duration > 0 && wave.duration <= 60);
    assert.equal((await readFile(result.path)).subarray(0, 4).toString('ascii'), 'RIFF');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('配音实验室本地固定试听同一输入产生相同音频，不接受超限文字或非法语速', () => {
  const request = { text: '固定试听。', voice: 'voice-a', speed: 1 } as const;
  const first = buildVoiceLabPreviewWav(request);
  const second = buildVoiceLabPreviewWav(request);
  assert.deepEqual(first, second);
  assert.throws(() => buildVoiceLabPreviewWav({ ...request, text: '字'.repeat(10001) }), /too_big|10000/);
  assert.throws(() => buildVoiceLabPreviewWav({ ...request, speed: 0.1 }), /0\.25|too_small/);
});
