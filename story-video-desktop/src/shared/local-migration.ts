import { z } from 'zod';
import { assetAlbumsSchema, type AssetAlbums } from './asset-albums';
import { assetSourceLibrarySchema, type AssetSourceLibrary } from './asset-sources';
import { preferencesSchema, type Preferences } from './preferences';
import { visualLibrarySchema, type VisualLibrary } from './visual-library';
import { emptyVoiceLab, voiceLabSchema, type VoiceLab } from './voice-lab';

export const localMigrationSchema = z.object({
  format: z.literal('yingxu-local-migration'),
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  preferences: preferencesSchema,
  visualLibrary: visualLibrarySchema,
  voiceLab: voiceLabSchema,
  assetSources: assetSourceLibrarySchema,
  assetAlbums: assetAlbumsSchema,
}).strict();

export type LocalMigrationBundle = z.infer<typeof localMigrationSchema>;
export type LocalMigrationState = {
  preferences: Preferences;
  visualLibrary?: VisualLibrary;
  voiceLab?: VoiceLab;
  assetSources?: AssetSourceLibrary;
  assetAlbums?: AssetAlbums;
};

export type LocalMigrationMerge = {
  state: Required<Omit<LocalMigrationState, 'preferences'>> & Pick<LocalMigrationState, 'preferences'>;
  added: { characters: number; templates: number; voiceProfiles: number; voiceHistory: number; sources: number; albums: number; albumItems: number };
  skipped: { duplicateVoices: number; duplicateSources: number; duplicateAlbumItems: number };
};

export function createLocalMigrationBundle(state: LocalMigrationState, exportedAt = new Date().toISOString()): LocalMigrationBundle {
  return localMigrationSchema.parse({
    format: 'yingxu-local-migration',
    version: 1,
    exportedAt,
    preferences: state.preferences,
    visualLibrary: state.visualLibrary ?? { characters: [], templates: [] },
    voiceLab: state.voiceLab ?? emptyVoiceLab,
    assetSources: state.assetSources ?? { sources: [] },
    assetAlbums: state.assetAlbums ?? [],
  });
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) return name;
  let suffix = 2;
  while (used.has(`${name}（导入 ${suffix}）`)) suffix += 1;
  return `${name}（导入 ${suffix}）`;
}

/** 合并只增加本地资料；所有迁移对象重新编号，路径文字保持原样。 */
export function mergeLocalMigration(current: LocalMigrationState, rawIncoming: LocalMigrationBundle): LocalMigrationMerge {
  const incoming = localMigrationSchema.parse(rawIncoming);
  const currentVisual = visualLibrarySchema.parse(current.visualLibrary ?? { characters: [], templates: [] });
  const currentVoices = voiceLabSchema.parse(current.voiceLab ?? emptyVoiceLab);
  const currentSources = assetSourceLibrarySchema.parse(current.assetSources ?? { sources: [] });
  const currentAlbums = assetAlbumsSchema.parse(current.assetAlbums ?? []);
  const characterIdMap = new Map<string, string>();
  const characters = incoming.visualLibrary.characters.map((entry) => {
    const id = crypto.randomUUID(); characterIdMap.set(entry.id, id); return { ...entry, id };
  });
  const templates = incoming.visualLibrary.templates.map((entry) => ({ ...entry, id: crypto.randomUUID() }));
  const characterGroups = (incoming.visualLibrary.characterGroups ?? []).flatMap((entry) => {
    const characterIds = entry.characterIds.map((id) => characterIdMap.get(id)).filter((id): id is string => Boolean(id));
    return characterIds.length >= 2 ? [{ ...entry, id: crypto.randomUUID(), characterIds }] : [];
  });

  const profiles = [] as typeof currentVoices.profiles;
  const profileIdMap = new Map<string, string | null>();
  let duplicateVoices = 0;
  for (const profile of incoming.voiceLab.profiles) {
    if (currentVoices.profiles.some((item) => item.voice === profile.voice) || profiles.some((item) => item.voice === profile.voice)) { duplicateVoices += 1; profileIdMap.set(profile.id, null); continue; }
    const id = crypto.randomUUID(); profiles.push({ ...profile, id }); profileIdMap.set(profile.id, id);
  }
  const history = incoming.voiceLab.history.map((entry) => ({ ...entry, id: crypto.randomUUID() }));
  const sources = [] as typeof currentSources.sources;
  let duplicateSources = 0;
  for (const source of incoming.assetSources.sources) {
    const duplicate = [...currentSources.sources, ...sources].some((item) => item.localPath === source.localPath && item.sourceUrl === source.sourceUrl && item.name === source.name);
    if (duplicate) { duplicateSources += 1; continue; }
    sources.push({ ...source, id: crypto.randomUUID() });
  }

  const usedAlbumNames = new Set(currentAlbums.map((album) => album.name));
  let duplicateAlbumItems = 0;
  let albumItems = 0;
  const albums = incoming.assetAlbums.map((album) => {
    const items = [] as typeof album.items;
    const paths = new Set<string>();
    for (const item of album.items) {
      if (paths.has(item.path)) { duplicateAlbumItems += 1; continue; }
      paths.add(item.path); albumItems += 1; items.push({ ...item, id: crypto.randomUUID() });
    }
    const name = uniqueName(album.name, usedAlbumNames); usedAlbumNames.add(name);
    return { ...album, id: crypto.randomUUID(), name, items };
  });
  const activeProfileId = incoming.voiceLab.activeProfileId ? profileIdMap.get(incoming.voiceLab.activeProfileId) ?? currentVoices.activeProfileId : currentVoices.activeProfileId;
  return {
    state: {
      preferences: preferencesSchema.parse(incoming.preferences),
      visualLibrary: visualLibrarySchema.parse({ characters: [...currentVisual.characters, ...characters], templates: [...currentVisual.templates, ...templates], characterGroups: [...(currentVisual.characterGroups ?? []), ...characterGroups] }),
      voiceLab: voiceLabSchema.parse({ profiles: [...currentVoices.profiles, ...profiles], history: [...currentVoices.history, ...history], activeProfileId }),
      assetSources: assetSourceLibrarySchema.parse({ sources: [...currentSources.sources, ...sources] }),
      assetAlbums: assetAlbumsSchema.parse([...currentAlbums, ...albums]),
    },
    added: { characters: characters.length, templates: templates.length, voiceProfiles: profiles.length, voiceHistory: history.length, sources: sources.length, albums: albums.length, albumItems },
    skipped: { duplicateVoices, duplicateSources, duplicateAlbumItems },
  };
}
