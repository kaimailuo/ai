import { z } from 'zod';
import { audioFadeSchema } from './audio-edit';

export const videoClipSchema = z.object({
  path: z.string().min(1).max(4096),
  start: z.number().finite().min(0).max(21600),
  volume: z.number().finite().min(0).max(1),
  /** 播放速度；旧项目缺省为 1 倍，保持兼容。 */
  speed: z.number().finite().min(0.25).max(4).default(1),
}).extend(audioFadeSchema.shape).strict();
export type VideoClip = z.infer<typeof videoClipSchema>;

/** 源应用视频历史的本地子集：保留最近 3 份片段配置，不复制或删除源文件。 */
export const videoVersionSchema = videoClipSchema.extend({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
}).strict();
export type VideoVersion = z.infer<typeof videoVersionSchema>;

/** FFmpeg atempo 单段只接受 0.5–2，拆成多段后覆盖视频速度的本地范围。 */
export function videoAudioTempoFilters(speed: number): string {
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('视频播放速度必须为 0.25–4 倍。');
  let remaining = speed;
  const filters: string[] = [];
  while (remaining < 0.5) { filters.push('atempo=0.5'); remaining *= 2; }
  while (remaining > 2) { filters.push('atempo=2'); remaining /= 2; }
  if (Math.abs(remaining - 1) > 1e-9) filters.push(`atempo=${remaining.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`);
  return filters.length ? `,${filters.join(',')}` : '';
}

/** 视频时间轴需要从源文件读取的秒数；播放速度改变不改变项目镜头时长。 */
export function videoSourceDuration(sceneDuration: number, speed: number): number {
  if (!Number.isFinite(sceneDuration) || sceneDuration < 0 || !Number.isFinite(speed) || speed <= 0) throw new Error('视频时长或播放速度无效。');
  return sceneDuration * speed;
}
