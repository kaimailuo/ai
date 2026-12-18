import assert from 'node:assert/strict';
import test from 'node:test';
import { addAssetSource, emptyAssetSourceLibrary, removeAssetSource, updateAssetSource, type AssetSource } from './asset-sources';

const source = (overrides: Partial<AssetSource> = {}): AssetSource => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: '晨港参考图',
  kind: 'image',
  sourceUrl: 'https://example.test/image',
  localPath: null,
  license: 'CC BY 4.0',
  attribution: '本地测试资料',
  notes: '仅用于项目内核对',
  verified: false,
  createdAt: '2026-12-12T00:00:00.000Z',
  ...overrides,
});

test('素材来源台账可新增、编辑和移除', () => {
  const first = addAssetSource(emptyAssetSourceLibrary, source());
  assert.equal(first.sources.length, 1);
  const edited = updateAssetSource(first, source({ name: '晨港参考图（已核对）', verified: true }));
  assert.equal(edited.sources[0].name, '晨港参考图（已核对）');
  assert.equal(edited.sources[0].verified, true);
  assert.deepEqual(removeAssetSource(edited, source().id), emptyAssetSourceLibrary);
});

test('素材来源台账拒绝重复编号、未知更新和未知移除', () => {
  const first = addAssetSource(emptyAssetSourceLibrary, source());
  assert.throws(() => addAssetSource(first, source()), /编号重复/u);
  assert.throws(() => updateAssetSource(first, source({ id: '00000000-0000-4000-8000-000000000002' })), /找不到/u);
  assert.throws(() => removeAssetSource(first, '00000000-0000-4000-8000-000000000002'), /找不到/u);
});

test('素材来源台账保留最多 100 条记录边界', () => {
  let library = emptyAssetSourceLibrary;
  for (let index = 0; index < 100; index += 1) {
    library = addAssetSource(library, source({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, name: `来源 ${index + 1}` }));
  }
  assert.equal(library.sources.length, 100);
  assert.throws(() => addAssetSource(library, source({ id: '00000000-0000-4000-8000-000000000999', name: '第 101 条' })), /100 条/u);
});
