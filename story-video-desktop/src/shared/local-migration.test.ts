import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalMigrationBundle, localMigrationSchema, mergeLocalMigration } from './local-migration';
import { defaultPreferences } from './preferences';

const stamp = '2026-12-12T00:00:00.000Z';

test('本地迁移包保留路径并在合并时处理编号、同名和重复资料', () => {
  const id = crypto.randomUUID();
  const partnerId = crypto.randomUUID();
  const bundle = createLocalMigrationBundle({
    preferences: defaultPreferences,
    visualLibrary: { characters: [{ id, revision: 1, name: '角色', description: '蓝衣', tags: [], referencePaths: ['/tmp/ref.png'] }, { id: partnerId, revision: 1, name: '搭档', description: '黄衣', tags: [], referencePaths: [] }], templates: [], characterGroups: [{ id: crypto.randomUUID(), revision: 1, name: '双人', characterIds: [id, partnerId] }] },
    voiceLab: { profiles: [{ id, name: '旁白', voice: 'voice-a', provider: '本地记录', language: 'zh-CN', samplePath: '/tmp/sample.wav', consentRecorded: false, notes: '', createdAt: stamp }], history: [], activeProfileId: id },
    assetSources: { sources: [{ id, name: '参考图', kind: 'image', sourceUrl: null, localPath: '/tmp/ref.png', license: '', attribution: '', notes: '', verified: false, createdAt: stamp }] },
    assetAlbums: [{ id, name: '素材', items: [{ id, path: '/tmp/ref.png', name: 'ref.png', importedAt: stamp }] }],
  }, stamp);
  const merged = mergeLocalMigration({
    preferences: defaultPreferences,
    visualLibrary: { characters: [{ id: crypto.randomUUID(), revision: 1, name: '已有', description: '已存在', tags: [], referencePaths: [] }], templates: [] },
    voiceLab: { profiles: [{ id: crypto.randomUUID(), name: '已存在', voice: 'voice-a', provider: '本地记录', language: 'zh-CN', samplePath: null, consentRecorded: false, notes: '', createdAt: stamp }], history: [], activeProfileId: null },
    assetSources: { sources: [] }, assetAlbums: [{ id: crypto.randomUUID(), name: '素材', items: [] }],
  }, bundle);
  assert.equal(merged.added.characters, 2);
  assert.equal(merged.skipped.duplicateVoices, 1);
  assert.equal(merged.added.sources, 1);
  assert.equal(merged.state.visualLibrary.characters[1].referencePaths[0], '/tmp/ref.png');
  assert.equal(merged.state.visualLibrary.characterGroups?.length, 1);
  assert.equal(merged.state.visualLibrary.characterGroups?.[0].characterIds.length, 2);
  assert.equal(merged.state.assetAlbums[1].name, '素材（导入 2）');
  assert.equal(merged.state.assetAlbums[1].items[0].path, '/tmp/ref.png');
  assert.equal(merged.state.voiceLab.activeProfileId, null);
});

test('本地迁移包拒绝额外字段，且不包含项目媒体或凭据字段', () => {
  const bundle = createLocalMigrationBundle({ preferences: defaultPreferences }, stamp);
  assert.throws(() => localMigrationSchema.parse({ ...bundle, apiKey: 'fixed-secret' }));
  assert.equal('narrationPath' in bundle, false);
  assert.equal('apiKey' in bundle, false);
});
