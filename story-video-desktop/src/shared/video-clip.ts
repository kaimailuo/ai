import { z } from 'zod';
import { audioFadeSchema } from './audio-edit';

export const videoClipSchema = z.object({
  path: z.string().min(1).max(4096),
  start: z.number().finite().min(0).max(21600),
  volume: z.number().finite().min(0).max(1),
}).extend(audioFadeSchema.shape).strict();
export type VideoClip = z.infer<typeof videoClipSchema>;
