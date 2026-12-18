import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { LocalASRSettingsStore } from './local-asr-settings';
import { defaultLocalASRSettings } from '../shared/local-asr-settings';

test('本地识别设置原子保存、重开和损坏文件保留', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-asr-settings-'));
  try {
    const store = new LocalASRSettingsStore(directory);
    assert.deepEqual(await store.get(), defaultLocalASRSettings);
    const next = { ...defaultLocalASRSettings, engine: '/tmp/whisper-cli', model: '/tmp/model.bin', language: 'auto' as const, level: 'tokens' as const };
    await store.save(next); assert.deepEqual(await new LocalASRSettingsStore(directory).get(), next);
    const file = path.join(directory, 'local-asr-settings-v1.json'); const before = await readFile(file, 'utf8');
    await writeFile(file, '{坏设置'); await assert.rejects(store.get(), /原文件保留/); assert.equal(await readFile(file, 'utf8'), '{坏设置'); assert.match(before, /whisper-cli/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
