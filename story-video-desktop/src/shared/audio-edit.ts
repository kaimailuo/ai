import { z } from 'zod';

const fadeSeconds = z.number().finite().min(0).max(60);
export const audioFadeSchema = z.object({ fadeIn: fadeSeconds.optional(), fadeOut: fadeSeconds.optional() }).strict();
export type AudioFade = z.infer<typeof audioFadeSchema>;

export const trackEditSchema = z.object({
  start: z.number().finite().min(0).max(21600), end: z.number().finite().min(0).max(21600).nullable(),
  fadeIn: fadeSeconds, fadeOut: fadeSeconds,
}).strict().superRefine((edit, context) => {
  if (edit.end !== null && edit.end <= edit.start) context.addIssue({ code: z.ZodIssueCode.custom, message: '音轨结束时间必须大于开始时间。' });
});
export const audioEditSchema = z.object({ narration: trackEditSchema, bgm: trackEditSchema, narrationVolume: z.number().min(0).max(1), bgmLoop: z.boolean() }).strict();
export type TrackEdit = z.infer<typeof trackEditSchema>;
export type AudioEdit = z.infer<typeof audioEditSchema>;
export const defaultAudioEdit: AudioEdit = { narration: { start: 0, end: null, fadeIn: 0, fadeOut: 0 }, bgm: { start: 0, end: null, fadeIn: 0, fadeOut: 0 }, narrationVolume: 1, bgmLoop: true };
export function audioFadeFilters(total: number, edit: AudioFade): string {
  return (edit.fadeIn ? `,afade=t=in:st=0:d=${Math.min(edit.fadeIn, total)}` : '')
    + (edit.fadeOut ? `,afade=t=out:st=${Math.max(0, total - edit.fadeOut)}:d=${Math.min(edit.fadeOut, total)}` : '');
}

export function audioTrackFilter(total: number, edit: AudioFade, volume: number): string {
  return `aresample=48000,apad,atrim=duration=${total},asetpts=N/SR/TB,volume=${volume}${audioFadeFilters(total, edit)}`;
}
