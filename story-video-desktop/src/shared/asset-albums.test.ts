import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addAssetAlbum, addAssetAlbumItems, albumPlacement, moveAssetAlbumItem, moveAssetAlbumItemToIndex, removeAssetAlbum, removeAssetAlbumItem, renameAssetAlbum } from './asset-albums';
import { assignImportedImagesToScenes } from './image-import';
import { createProject } from './project';

const item = (path: string) => ({ id: crypto.randomUUID(), path, name: path.split('/').pop()!, importedAt: new Date().toISOString() });

test('勾选按相册顺序铺图，移动后仍跟随原图片，空选区和已移除项不触发整册覆盖', () => {
  const [a, b, c] = ['一.png', '二.png', '三.png'].map(item);
  const album = { ...addAssetAlbum(undefined, '片段')[0], items: [a, b, c] };
  const selection = new Set([c.id, a.id]);
  const scenes = Array.from({ length: 4 }, () => createProject().scenes[0]);
  const plan = albumPlacement(album, selection, 1, scenes.length);
  const result = assignImportedImagesToScenes(scenes, plan.loop.map(({ path }) => ({ path, preview: '' })), 1, 'loop', 'still');
  assert.deepEqual(result.scenes.map((scene) => scene.imagePath), [null, a.path, c.path, a.path]);
  const [moved] = moveAssetAlbumItemToIndex([album], album.id, c.id, 0);
  assert.deepEqual(albumPlacement(moved, selection, 1, 4).single, [c, a]);
  assert.deepEqual(albumPlacement(moved, new Set(), 1, 4).single, []);
  assert.equal(albumPlacement({ ...album, items: [b] }, selection, 1, 4).loopCount, 0);
  const last = albumPlacement(album, null, 98, 99);
  assert.deepEqual(last.single, [a, b]);
  assert.deepEqual(last.loop, [a]);
  assert.equal(last.overwrite, 1);
  assert.equal(last.append, 1);
});

test('素材相册支持新建、重命名和重复名称保护', () => {
  let albums = addAssetAlbum(undefined, '人物参考');
  assert.equal(albums.length, 1);
  albums = renameAssetAlbum(albums, albums[0].id, '晨港人物');
  assert.equal(albums[0].name, '晨港人物');
  assert.throws(() => addAssetAlbum(albums, '晨港人物'), /已存在/);
});

test('相册图片按路径去重，移除记录不触碰原文件路径', () => {
  const album = addAssetAlbum(undefined, '素材');
  const first = item('/tmp/a.png');
  let albums = addAssetAlbumItems(album, album[0].id, [first, first, item('/tmp/b.webp')]);
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/a.png', '/tmp/b.webp']);
  albums = removeAssetAlbumItem(albums, album[0].id, albums[0].items[0].id);
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/b.webp']);
});

test('相册图片支持上移和下移，边界移动保持顺序', () => {
  const album = addAssetAlbum(undefined, '排序');
  const entries = [item('/tmp/a.png'), item('/tmp/b.png'), item('/tmp/c.png')];
  let albums = addAssetAlbumItems(album, album[0].id, entries);
  albums = moveAssetAlbumItem(albums, albums[0].id, entries[1].id, 'up');
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/b.png', '/tmp/a.png', '/tmp/c.png']);
  albums = moveAssetAlbumItem(albums, albums[0].id, entries[1].id, 'down');
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png']);
  albums = moveAssetAlbumItem(albums, albums[0].id, entries[0].id, 'up');
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png']);
});

test('相册图片支持拖拽到目标位置，越界位置按边界收敛', () => {
  const album = addAssetAlbum(undefined, '拖拽排序');
  const entries = [item('/tmp/a.png'), item('/tmp/b.png'), item('/tmp/c.png'), item('/tmp/d.png')];
  let albums = addAssetAlbumItems(album, album[0].id, entries);
  albums = moveAssetAlbumItemToIndex(albums, albums[0].id, entries[0].id, 2);
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/b.png', '/tmp/c.png', '/tmp/a.png', '/tmp/d.png']);
  albums = moveAssetAlbumItemToIndex(albums, albums[0].id, entries[3].id, -1);
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/d.png', '/tmp/b.png', '/tmp/c.png', '/tmp/a.png']);
  albums = moveAssetAlbumItemToIndex(albums, albums[0].id, entries[1].id, 99);
  assert.deepEqual(albums[0].items.map((entry) => entry.path), ['/tmp/d.png', '/tmp/c.png', '/tmp/a.png', '/tmp/b.png']);
});

test('相册和图片均有明确数量上限', () => {
  let albums = undefined;
  for (let index = 0; index < 20; index += 1) albums = addAssetAlbum(albums, `相册${index + 1}`);
  assert.throws(() => addAssetAlbum(albums, '超出'), /最多保存 20/);
  const items = Array.from({ length: 201 }, (_, index) => item(`/tmp/${index}.png`));
  assert.throws(() => addAssetAlbumItems([albums![0]], albums![0].id, items), /最多保存 200/);
  assert.equal(removeAssetAlbum(albums, albums![0].id).length, 19);
});
