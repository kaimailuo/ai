import { z } from 'zod';

export const assetSourceKindSchema = z.enum(['image', 'video', 'audio', 'font', 'other']);
export const assetSourceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  kind: assetSourceKindSchema,
  sourceUrl: z.string().trim().max(2048).nullable().default(null),
  localPath: z.string().max(4096).nullable().default(null),
  license: z.string().trim().max(160).default(''),
  attribution: z.string().trim().max(240).default(''),
  notes: z.string().max(1000).default(''),
  verified: z.boolean().default(false),
  createdAt: z.string().datetime(),
}).strict();
export const assetSourceLibrarySchema = z.object({ sources: z.array(assetSourceSchema).max(100).default([]) }).strict();
export type AssetSourceKind = z.infer<typeof assetSourceKindSchema>;
export type AssetSource = z.infer<typeof assetSourceSchema>;
export type AssetSourceLibrary = z.infer<typeof assetSourceLibrarySchema>;
export const emptyAssetSourceLibrary: AssetSourceLibrary = { sources: [] };

function normalized(library: AssetSourceLibrary | undefined): AssetSourceLibrary {
  return assetSourceLibrarySchema.parse(library ?? emptyAssetSourceLibrary);
}

export function addAssetSource(library: AssetSourceLibrary | undefined, source: AssetSource): AssetSourceLibrary {
  const current = normalized(library);
  const next = assetSourceSchema.parse(source);
  if (current.sources.length >= 100) throw new Error('项目最多保存 100 条素材来源记录。');
  if (current.sources.some((entry) => entry.id === next.id)) throw new Error('素材来源编号重复。');
  return assetSourceLibrarySchema.parse({ sources: [...current.sources, next] });
}

export function updateAssetSource(library: AssetSourceLibrary | undefined, source: AssetSource): AssetSourceLibrary {
  const current = normalized(library);
  const next = assetSourceSchema.parse(source);
  if (!current.sources.some((entry) => entry.id === next.id)) throw new Error('找不到要更新的素材来源记录。');
  return assetSourceLibrarySchema.parse({ sources: current.sources.map((entry) => entry.id === next.id ? next : entry) });
}

export function removeAssetSource(library: AssetSourceLibrary | undefined, id: string): AssetSourceLibrary {
  const current = normalized(library);
  if (!current.sources.some((entry) => entry.id === id)) throw new Error('找不到要移除的素材来源记录。');
  return assetSourceLibrarySchema.parse({ sources: current.sources.filter((entry) => entry.id !== id) });
}
