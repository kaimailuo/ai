import { z } from 'zod';

export const voiceLabPreviewRequestSchema = z.object({
  text: z.string().trim().min(1).max(10000),
  voice: z.string().trim().min(1).max(200),
  speed: z.number().finite().min(0.25).max(4),
}).strict();

export const voiceLabPreviewSchema = z.object({
  id: z.string().uuid(),
  path: z.string().min(1).max(4096),
  text: z.string().trim().min(1).max(10000),
  voice: z.string().trim().min(1).max(200),
  speed: z.number().finite().min(0.25).max(4),
  duration: z.number().positive().max(60),
  segments: z.number().int().positive().max(200),
  model: z.literal('voice-lab-local-fixed'),
  createdAt: z.string().datetime(),
}).strict();

export type VoiceLabPreviewRequest = z.infer<typeof voiceLabPreviewRequestSchema>;
export type VoiceLabPreview = z.infer<typeof voiceLabPreviewSchema>;
export interface VoiceLabPreviewProgress { completed: number; total: number; message: string }

export const voiceProfileSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  voice: z.string().trim().min(1).max(200),
  provider: z.string().trim().max(100).default('本地记录'),
  language: z.string().trim().max(40).default('zh-CN'),
  samplePath: z.string().max(4096).nullable().default(null),
  consentRecorded: z.boolean().default(false),
  notes: z.string().max(1000).default(''),
  createdAt: z.string().datetime(),
});

export const voiceHistoryEntrySchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  path: z.string().max(4096),
  voice: z.string().trim().max(200).default(''),
  provider: z.string().trim().max(100).default('本地记录'),
  createdAt: z.string().datetime(),
  manifestVersion: z.literal('voicelab_manifest_v1').nullable().default(null),
});

export const voiceLabScanCandidateSchema = z.object({
  path: z.string().max(4096),
  name: z.string().trim().min(1).max(200),
  voice: z.string().trim().max(200).default(''),
  provider: z.string().trim().max(100).default('本地扫描'),
  createdAt: z.string().datetime(),
  manifestVersion: z.literal('voicelab_manifest_v1').nullable().default(null),
});

export const voiceLabScanResultSchema = z.object({
  directory: z.string().max(4096),
  candidates: z.array(voiceLabScanCandidateSchema).max(200),
  inspectedFiles: z.number().int().nonnegative(),
  manifestFiles: z.number().int().nonnegative(),
  skippedFiles: z.number().int().nonnegative(),
  warnings: z.array(z.string().max(500)).max(20),
});

export const voiceLabPreviewSettingsSchema = z.object({
  text: z.string().max(10000),
  voice: z.string().max(200),
  speed: z.number().finite().min(0.25).max(4),
}).strict();

export const voiceLabSchema = z.object({
  profiles: z.array(voiceProfileSchema).max(30).default([]),
  history: z.array(voiceHistoryEntrySchema).max(100).default([]),
  activeProfileId: z.string().uuid().nullable().default(null),
  preview: voiceLabPreviewSettingsSchema.optional(),
});

export type VoiceProfile = z.infer<typeof voiceProfileSchema>;
export type VoiceHistoryEntry = z.infer<typeof voiceHistoryEntrySchema>;
export type VoiceLabScanCandidate = z.infer<typeof voiceLabScanCandidateSchema>;
export type VoiceLabScanResult = z.infer<typeof voiceLabScanResultSchema>;
export type VoiceLabPreviewSettings = z.infer<typeof voiceLabPreviewSettingsSchema>;
export type VoiceLab = z.infer<typeof voiceLabSchema>;

export const emptyVoiceLab: VoiceLab = { profiles: [], history: [], activeProfileId: null };

export function addVoiceProfile(lab: VoiceLab | undefined, profile: VoiceProfile): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  if (current.profiles.length >= 30) throw new Error('最多保存 30 个本地音色资料。');
  if (current.profiles.some((item) => item.voice === profile.voice)) throw new Error('音色标识已存在，请编辑已有资料。');
  return voiceLabSchema.parse({ ...current, profiles: [...current.profiles, voiceProfileSchema.parse(profile)] });
}

export function removeVoiceProfile(lab: VoiceLab | undefined, id: string): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  return voiceLabSchema.parse({
    ...current,
    profiles: current.profiles.filter((item) => item.id !== id),
    activeProfileId: current.activeProfileId === id ? null : current.activeProfileId,
  });
}

export function addVoiceHistory(lab: VoiceLab | undefined, entry: VoiceHistoryEntry): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  if (current.history.some((item) => item.path === entry.path)) throw new Error('该音频已在配音历史中。');
  if (current.history.length >= 100) throw new Error('最多保存 100 条配音历史记录。');
  return voiceLabSchema.parse({ ...current, history: [...current.history, voiceHistoryEntrySchema.parse(entry)] });
}

/** 将扫描结果明确合并到项目历史；重复路径和容量不足的记录只跳过，不删除已有记录。 */
export function mergeVoiceHistory(lab: VoiceLab | undefined, entries: readonly VoiceHistoryEntry[]): { lab: VoiceLab; added: number; skipped: number } {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  const history = [...current.history];
  let added = 0;
  let skipped = 0;
  for (const raw of entries) {
    const entry = voiceHistoryEntrySchema.parse(raw);
    if (history.some((item) => item.path === entry.path) || history.length >= 100) {
      skipped += 1;
      continue;
    }
    history.push(entry);
    added += 1;
  }
  return { lab: voiceLabSchema.parse({ ...current, history }), added, skipped };
}

export function removeVoiceHistory(lab: VoiceLab | undefined, id: string): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  return voiceLabSchema.parse({ ...current, history: current.history.filter((item) => item.id !== id) });
}

export function updateVoiceProfile(lab: VoiceLab | undefined, id: string, changes: Partial<Omit<VoiceProfile, 'id' | 'createdAt'>>): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  const profiles = current.profiles.map((item) => item.id === id ? voiceProfileSchema.parse({ ...item, ...changes }) : item);
  const duplicate = profiles.find((item, index) => profiles.findIndex((candidate) => candidate.voice === item.voice) !== index);
  if (duplicate) throw new Error('音色标识已存在，请使用不同标识。');
  return voiceLabSchema.parse({ ...current, profiles });
}

export function activateVoiceProfile(lab: VoiceLab | undefined, id: string): VoiceLab {
  const current = voiceLabSchema.parse(lab ?? emptyVoiceLab);
  if (!current.profiles.some((item) => item.id === id)) throw new Error('找不到要启用的音色资料。');
  return { ...current, activeProfileId: id };
}
