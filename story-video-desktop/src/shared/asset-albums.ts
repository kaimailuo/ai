import { z } from 'zod';

export const assetAlbumItemSchema = z.object({
  id: z.string().uuid(),
  path: z.string().min(1).max(4096),
  name: z.string().trim().min(1).max(240),
  importedAt: z.string().datetime(),
}).strict();

export const assetAlbumSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  items: z.array(assetAlbumItemSchema).max(200),
}).strict();

export const assetAlbumsSchema = z.array(assetAlbumSchema).max(20);
export type AssetAlbumItem = z.infer<typeof assetAlbumItemSchema>;
export type AssetAlbum = z.infer<typeof assetAlbumSchema>;
export type AssetAlbums = z.infer<typeof assetAlbumsSchema>;

// null 使用整册。显式空选区不回退到整册，以免意外覆盖分镜。
export function albumPlacement(album: AssetAlbum, selected: ReadonlySet<string> | null, start: number, sceneCount: number) {
  if (!Number.isInteger(start) || start < 0 || start >= sceneCount || sceneCount > 100) throw new Error('请重新选择起始分镜。');
  const items = selected === null ? album.items : album.items.filter((item) => selected.has(item.id));
  const remaining = sceneCount - start;
  const single = items.slice(0, 100 - start);
  const loop = items.slice(0, remaining);
  return { items, single, loop, overwrite: Math.min(remaining, single.length), append: Math.max(0, single.length - remaining),
    loopCount: loop.length ? remaining : 0 };
}

function parseAlbums(albums: AssetAlbums | undefined): AssetAlbums {
  return assetAlbumsSchema.parse(albums ?? []);
}

export function addAssetAlbum(albums: AssetAlbums | undefined, name: string): AssetAlbums {
  const current = parseAlbums(albums);
  const normalized = name.trim();
  if (!normalized) throw new Error('相册名称不能为空。');
  if (current.length >= 20) throw new Error('最多保存 20 个素材相册。');
  if (current.some((album) => album.name.localeCompare(normalized, undefined, { sensitivity: 'base' }) === 0)) throw new Error('相册名称已存在，请换一个名称。');
  return [...current, { id: crypto.randomUUID(), name: normalized, items: [] }];
}

export function renameAssetAlbum(albums: AssetAlbums | undefined, id: string, name: string): AssetAlbums {
  const current = parseAlbums(albums);
  const normalized = name.trim();
  if (!normalized) throw new Error('相册名称不能为空。');
  if (current.some((album) => album.id !== id && album.name.localeCompare(normalized, undefined, { sensitivity: 'base' }) === 0)) throw new Error('相册名称已存在，请换一个名称。');
  if (!current.some((album) => album.id === id)) throw new Error('目标相册不存在。');
  return current.map((album) => album.id === id ? { ...album, name: normalized } : album);
}

export function removeAssetAlbum(albums: AssetAlbums | undefined, id: string): AssetAlbums {
  const current = parseAlbums(albums);
  if (!current.some((album) => album.id === id)) throw new Error('目标相册不存在。');
  return current.filter((album) => album.id !== id);
}

export function addAssetAlbumItems(albums: AssetAlbums | undefined, albumId: string, items: readonly AssetAlbumItem[]): AssetAlbums {
  const current = parseAlbums(albums);
  const album = current.find((entry) => entry.id === albumId);
  if (!album) throw new Error('目标相册不存在。');
  const incoming = items.map((item) => assetAlbumItemSchema.parse(item));
  const existingPaths = new Set(album.items.map((item) => item.path));
  const appended: AssetAlbumItem[] = [];
  for (const item of incoming) {
    if (!existingPaths.has(item.path)) { existingPaths.add(item.path); appended.push(item); }
  }
  if (album.items.length + appended.length > 200) throw new Error('每个素材相册最多保存 200 张图片。');
  return current.map((entry) => entry.id === albumId ? { ...entry, items: [...entry.items, ...appended] } : entry);
}

export function removeAssetAlbumItem(albums: AssetAlbums | undefined, albumId: string, itemId: string): AssetAlbums {
  const current = parseAlbums(albums);
  const album = current.find((entry) => entry.id === albumId);
  if (!album) throw new Error('目标相册不存在。');
  if (!album.items.some((item) => item.id === itemId)) throw new Error('目标素材不存在。');
  return current.map((entry) => entry.id === albumId ? { ...entry, items: entry.items.filter((item) => item.id !== itemId) } : entry);
}


/** 只调整项目内相册记录顺序，不改动图片文件或其他相册。 */
export function moveAssetAlbumItem(albums: AssetAlbums | undefined, albumId: string, itemId: string, direction: 'up' | 'down'): AssetAlbums {
  const current = parseAlbums(albums);
  const album = current.find((entry) => entry.id === albumId);
  if (!album) throw new Error('目标相册不存在。');
  const index = album.items.findIndex((item) => item.id === itemId);
  if (index < 0) throw new Error('目标素材不存在。');
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= album.items.length) return current;
  const items = [...album.items];
  [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
  return current.map((entry) => entry.id === albumId ? { ...entry, items } : entry);
}

/** 只把相册记录拖到目标位置，不改动图片文件或其他相册。 */
export function moveAssetAlbumItemToIndex(albums: AssetAlbums | undefined, albumId: string, itemId: string, targetIndex: number): AssetAlbums {
  const current = parseAlbums(albums);
  const album = current.find((entry) => entry.id === albumId);
  if (!album) throw new Error('目标相册不存在。');
  const index = album.items.findIndex((item) => item.id === itemId);
  if (index < 0) throw new Error('目标素材不存在。');
  if (!Number.isInteger(targetIndex)) throw new Error('目标排序位置无效。');
  const items = [...album.items];
  const [moved] = items.splice(index, 1);
  const boundedIndex = Math.max(0, Math.min(targetIndex, items.length));
  items.splice(boundedIndex, 0, moved);
  return current.map((entry) => entry.id === albumId ? { ...entry, items } : entry);
}
