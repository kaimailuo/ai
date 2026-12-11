import { z } from 'zod';
import type { Project } from './project';
import { captionStyleSchema, defaultCaptionStyle } from './caption-style';
import { transitionSchema } from './camera';

const mediaDefaultsSchema = z.object({ aspect: z.enum(['portrait', 'landscape']), resolution: z.enum(['720p', '1080p']), transition: transitionSchema, captions: z.boolean(), bgmVolume: z.number().min(0).max(1), motion: z.enum(['still', 'zoom']), captionStyle: captionStyleSchema }).strict();
export const preferencesSchema = z.object({ version: z.literal(2), media: mediaDefaultsSchema }).strict();
const previousSchema = z.object({ version: z.literal(1), media: mediaDefaultsSchema.omit({ captionStyle: true }) }).strict();
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaultPreferences: Preferences = { version: 2, media: { aspect: 'portrait', resolution: '720p', transition: 'fade', captions: true, bgmVolume: 0.15, motion: 'zoom', captionStyle: defaultCaptionStyle } };
export function parsePreferences(raw: unknown): Preferences {
  if (raw && typeof raw === 'object' && 'version' in raw && raw.version === 1) {
    const previous = previousSchema.parse(raw); return preferencesSchema.parse({ version: 2, media: { ...previous.media, captionStyle: defaultCaptionStyle } });
  }
  return preferencesSchema.parse(raw);
}
export function applyPreferences(project: Project, raw: Preferences): Project {
  const { motion, ...media } = preferencesSchema.parse(raw).media;
  return { ...project, ...media, scenes: project.scenes.map((scene) => ({ ...scene, motion })) };
}
