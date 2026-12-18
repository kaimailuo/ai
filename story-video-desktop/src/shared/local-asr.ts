import { z } from 'zod';

export const localASRSchema = z.object({ engine: z.string().min(1).max(4096), model: z.string().min(1).max(4096), audio: z.string().min(1).max(4096), language: z.enum(['zh', 'en', 'auto']), level: z.enum(['segments', 'tokens']) }).strict();
export type LocalASRRequest = z.infer<typeof localASRSchema>;
export interface RecognizedCue { start: number; end: number; text: string }
export interface LocalASRResult { cues: RecognizedCue[]; seconds: number; elapsedMs: number; level: 'segments' | 'tokens'; engine: 'whisper.cpp'; audioSha256: string }
export interface LocalASRFileInspection { engine: 'missing' | 'ready' | 'invalid'; model: 'missing' | 'ready' | 'invalid'; modelBytes?: number }
export const localASRScanCandidateSchema = z.object({ path: z.string().min(1).max(4096), kind: z.enum(['engine', 'model']), name: z.string().min(1).max(255), bytes: z.number().int().nonnegative().optional() }).strict();
export const localASRScanResultSchema = z.object({ directory: z.string().min(1).max(4096), candidates: z.array(localASRScanCandidateSchema).max(100), inspectedFiles: z.number().int().nonnegative(), skippedFiles: z.number().int().nonnegative(), warnings: z.array(z.string().max(500)).max(20) }).strict();
export type LocalASRScanCandidate = z.infer<typeof localASRScanCandidateSchema>;
export type LocalASRScanResult = z.infer<typeof localASRScanResultSchema>;
const offsetsSchema = z.object({ from: z.number().int().nonnegative(), to: z.number().int().positive() });
// 官方完整 JSON 中，特殊 token 或未启用 token 时间戳时可能没有 offsets。
const tokenSchema = z.object({ text: z.string().max(180), offsets: z.unknown().optional() });
const transcriptSchema = z.object({ transcription: z.array(z.object({ text: z.string().max(10000), offsets: offsetsSchema, tokens: z.array(tokenSchema).max(2000).optional() })).min(1).max(2000) });

/** 只接受引擎实际返回的毫秒偏移；token 是模型 token，不冒充中文逐字或英文词。 */
export function parseWhisperResult(raw: unknown, seconds: number, level: LocalASRRequest['level']): RecognizedCue[] {
  const result = transcriptSchema.parse(raw); const rows = level === 'segments' ? result.transcription : result.transcription.flatMap((segment) => {
    if (!segment.tokens?.length) throw new Error('本地引擎没有返回 token 时间戳，请改用句段模式。');
    return segment.tokens.filter((token) => token.text.trim() && !/^(?:\[_[^\]]*\]|<\|[^|]*\|>)$/.test(token.text.trim()));
  });
  const cues = rows.filter((row) => row.text.trim()).map((row) => {
    if (!row.offsets) throw new Error('本地引擎没有返回 token 时间戳，请改用句段模式。');
    const offsets = offsetsSchema.parse(row.offsets);
    return { start: offsets.from / 1000, end: offsets.to / 1000, text: row.text.trim() };
  });
  let previous = 0;
  if (!cues.length || cues.length > 2000) throw new Error('识别字幕需要 1–2000 条非空内容。');
  for (const cue of cues) {
    if (cue.text.length > 180 || cue.start < previous || cue.end <= cue.start || cue.end > seconds + 0.02 || Math.round(cue.end * 30) <= Math.round(cue.start * 30)) throw new Error('引擎时间戳重叠、越界、过短或文字过长，未自动修补；请改用句段模式或缩短音频。');
    previous = cue.end;
  }
  return cues;
}
export function recognizedSrt(cues: RecognizedCue[]): string {
  const time = (seconds: number) => { const ms = Math.round(seconds * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  return cues.map((cue, index) => `${index + 1}\n${time(cue.start)} --> ${time(cue.end)}\n${cue.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`).join('\n\n');
}
