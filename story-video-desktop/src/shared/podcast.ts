import { z } from 'zod';

export const speakerSchema = z.enum(['host', 'guest']);
export type Speaker = z.infer<typeof speakerSchema>;

export const podcastSchema = z.object({
  enabled: z.boolean().default(false),
  hostVoice: z.string().trim().max(200).default(''),
  guestVoice: z.string().trim().max(200).default(''),
  coverMode: z.enum(['single', 'scenes']).default('single'),
}).strict();
export type Podcast = z.infer<typeof podcastSchema>;

export const defaultPodcast: Podcast = { enabled: false, hostVoice: '', guestVoice: '', coverMode: 'single' };

export function speakerLabel(speaker: Speaker): string {
  return speaker === 'host' ? '主持人' : '主讲人';
}

export function parsePodcastScript(script: string): Array<{ speaker: Speaker; text: string }> {
  const lines = script.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) throw new Error('请填写双人播客分段稿。');
  const result = lines.map((line, index) => {
    const match = /^(主持人|主播|主讲人|嘉宾)\s*[：:]\s*(.+)$/u.exec(line);
    const speaker: Speaker = match?.[1] === '主讲人' || match?.[1] === '嘉宾' ? 'guest' : match ? 'host' : index % 2 === 0 ? 'host' : 'guest';
    const text = (match?.[2] ?? line).trim();
    if (text.length > 180) throw new Error(`第 ${index + 1} 段超过 180 字符，请拆成多段。`);
    return { speaker, text };
  });
  if (!result.some((item) => item.speaker === 'host') || !result.some((item) => item.speaker === 'guest')) throw new Error('至少需要主持人和主讲人各一段。');
  if (result.length > 100) throw new Error('双人播客分段超过 100 段，请分批处理。');
  return result;
}

export function podcastScript(scenes: readonly { speaker?: Speaker; text: string }[]): string {
  return scenes.map((scene, index) => `${speakerLabel(scene.speaker ?? (index % 2 === 0 ? 'host' : 'guest'))}：${scene.text}`).join('\n');
}

export function speechVoiceForSpeaker(speaker: Speaker | undefined, options: { voice: string }, podcast: Podcast | undefined): string {
  if (podcast?.enabled && speaker) return (speaker === 'host' ? podcast.hostVoice : podcast.guestVoice).trim();
  return options.voice.trim();
}
