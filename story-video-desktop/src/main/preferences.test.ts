import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PreferencesStore, readPreferences } from './preferences';
import { defaultPreferences, applyPreferences, parsePreferences } from '../shared/preferences';
import { createProject } from '../shared/project';

test('媒体默认值原子保存重开、只影响显式新建、v1 备份迁移及拒绝未知字段／版本', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/preferences-unit-'));
  try {
    const store = new PreferencesStore(directory); assert.deepEqual(await store.get(), defaultPreferences);
    const existing = createProject(); const original = JSON.stringify(existing); const data = structuredClone(defaultPreferences);
    data.media.aspect = 'landscape'; data.media.motion = 'still'; data.media.bgmVolume = 0.2;
    await store.save(data); const loaded = await new PreferencesStore(directory).get(); assert.deepEqual(loaded, data);
    const next = applyPreferences(createProject(), loaded); assert.equal(next.aspect, 'landscape'); assert.equal(next.scenes[0].motion, 'still'); assert.equal(JSON.stringify(existing), original);
    const legacyRendererValue = { version: 2, media: data.media };
    const normalizedRendererValue = parsePreferences(legacyRendererValue);
    assert.equal(normalizedRendererValue.templates.length, 1);
    assert.equal(normalizedRendererValue.templates[0]?.id, defaultPreferences.templates[0]?.id);
    const backup = path.join(directory, '备份.json'); const { captionStyle, ...previousMedia } = data.media;
    assert.deepEqual(captionStyle, defaultPreferences.media.captionStyle);
    await writeFile(backup, JSON.stringify({ version: 1, media: previousMedia }));
    const migrated = await readPreferences(backup); assert.equal(migrated.version, 2); assert.deepEqual(migrated.media.captionStyle, defaultPreferences.media.captionStyle);
    const file = path.join(directory, 'media-preferences-v2.json'); const before = await readFile(file, 'utf8');
    await writeFile(backup, JSON.stringify({ ...data, apiKey: '不应接受的备份字段' })); await assert.rejects(readPreferences(backup)); assert.equal(await readFile(file, 'utf8'), before);
    await writeFile(backup, JSON.stringify({ ...data, version: 99 })); await assert.rejects(readPreferences(backup));
    await writeFile(file, '旧损坏设置'); await assert.rejects(store.get(), /原文件保留/); assert.equal(await readFile(file, 'utf8'), '旧损坏设置');
    assert.ok(!before.includes('apiKey') && !before.includes('baseUrl'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
