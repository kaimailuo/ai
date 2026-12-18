import { z } from 'zod';

export const localASRSettingsSchema = z.object({
  version: z.literal(1),
  engine: z.string().max(4096),
  model: z.string().max(4096),
  language: z.enum(['zh', 'en', 'auto']),
  level: z.enum(['segments', 'tokens']),
}).strict();

export type LocalASRSettings = z.infer<typeof localASRSettingsSchema>;

export const defaultLocalASRSettings: LocalASRSettings = {
  version: 1,
  engine: '',
  model: '',
  language: 'zh',
  level: 'segments',
};

export function parseLocalASRSettings(raw: unknown): LocalASRSettings {
  if (!raw || typeof raw !== 'object') return structuredClone(defaultLocalASRSettings);
  return localASRSettingsSchema.parse({ ...defaultLocalASRSettings, ...(raw as object) });
}
