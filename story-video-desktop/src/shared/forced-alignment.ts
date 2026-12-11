import { z } from 'zod';
import type { RecognizedCue } from './local-asr';
import { matchTranscriptIntervals } from './transcript-alignment';

export const forcedAlignmentSchema = z.object({
  engine: z.string().min(1).max(4096), dictionary: z.string().min(1).max(4096), model: z.string().min(1).max(4096),
  audio: z.string().min(1).max(4096), transcript: z.string().min(1).max(30000),
}).strict();
export type ForcedAlignmentRequest = z.infer<typeof forcedAlignmentSchema>;
export interface ForcedAlignmentResult {
  engine: 'mfa-align-one'; seconds: number; elapsedMs: number; audioSha256: string; cues: RecognizedCue[]; wordCount: number;
}
export function alignmentLines(raw: string): string[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  if (raw.length > 30000 || /[\p{Cc}\p{Cf}]/u.test(raw.replace(/[\r\n\t]/g, '')) || !lines.length || lines.length > 2000 || lines.some((line) => line.length > 180 || !/[\p{L}\p{N}]/u.test(line))) throw new Error('请按字幕行填写稿件／纯歌词，每行 1–180 字且含正文，不含控制字符。');
  return lines;
}
// MFA 3.3 align_one --output_format json 使用 praatIO 的稀疏 JSON；只读取 words。
const gridSchema = z.object({ start: z.number().finite(), end: z.number().finite(), tiers: z.object({ words: z.object({ type: z.literal('IntervalTier'), entries: z.array(z.tuple([z.number().finite(), z.number().finite(), z.string().max(180)])).min(1).max(6000) }) }) });
export function parseForcedAlignment(raw: unknown, seconds: number, transcript: string): { cues: RecognizedCue[]; wordCount: number } {
  const lines = alignmentLines(transcript); const grid = gridSchema.parse(raw);
  if (!Number.isFinite(seconds) || seconds < 0.1 || seconds > 60 || grid.start !== 0 || Math.abs(grid.end - seconds) > 0.02) throw new Error('对齐结果的音频范围不匹配。');
  let previous = 0;
  const words: RecognizedCue[] = [];
  for (const [start, end, label] of grid.tiers.words.entries) {
    if (start < previous || end <= start || end > seconds + 0.02) throw new Error('对齐词时间戳重叠、倒置或越界，未修补。');
    previous = end; const text = label.trim();
    if (!text) continue;
    if (/^(?:<[^>]+>|\[[^\]]+\])$/.test(text) || !/[\p{L}\p{N}]/u.test(text)) throw new Error('对齐结果含未知词／特殊词，不能代替稿件正文。');
    words.push({ start, end, text });
  }
  return { cues: matchTranscriptIntervals(words, seconds, lines.join('\n'), '词'), wordCount: words.length };
}
