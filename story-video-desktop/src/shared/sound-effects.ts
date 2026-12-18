import { z } from 'zod';
import { audioFadeSchema } from './audio-edit';

/** 单镜本地音效；start 是镜头内时间，不改变镜头总时长。 */
export const sceneSoundEffectSchema = z.object({
  id: z.string().uuid(),
  path: z.string().min(1).max(4096),
  start: z.number().finite().min(0).max(60),
  volume: z.number().finite().min(0).max(1),
}).extend(audioFadeSchema.shape).strict();
export type SceneSoundEffect = z.infer<typeof sceneSoundEffectSchema>;

export const MAX_SCENE_SOUND_EFFECTS = 8;
