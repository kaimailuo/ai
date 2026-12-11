import type { LocalASRResult, RecognizedCue } from './local-asr';

const normalized = (text: string) => text.normalize('NFC').toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]/gu, '');
/** 核对已识别的真实 token；不进行声学强制对齐，不猜漏字、不拆 token 或插值时间。 */
export function alignTranscript(result: LocalASRResult, raw: string): RecognizedCue[] {
  if (result.level !== 'tokens') throw new Error('稿件／歌词核对需要实际 token 时间戳，请选择 token 模式重新识别。');
  return matchTranscriptIntervals(result.cues, result.seconds, raw, 'token');
}

/** 仅合并实际返回的完整边界；识别核对与声学对齐共用正文／分行约束。 */
export function matchTranscriptIntervals(cues: RecognizedCue[], seconds: number, raw: string, boundary: 'token' | '词'): RecognizedCue[] {
  const result = { cues, seconds };
  if (raw.length > 30000 || !Number.isFinite(result.seconds) || result.seconds < 0.1 || result.seconds > 60) throw new Error('稿件或音频超过本地核对范围。');
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length || lines.length > 2000 || lines.some((line) => line.length > 180 || !normalized(line))) throw new Error('请按字幕行提供稿件或纯歌词，每行 1–180 字符且包含正文。');
  if (!result.cues.length || result.cues.length > 2000) throw new Error(`缺少有效 ${boundary}。`);
  let previous = 0;
  for (const token of result.cues) {
    if (!Number.isFinite(token.start) || !Number.isFinite(token.end) || token.start < previous || token.end <= token.start || token.end > result.seconds + 0.02 || Math.round(token.end * 30) <= Math.round(token.start * 30)) throw new Error(`${boundary} 时间戳重叠、越界或过短，未自动修补。`);
    previous = token.end;
  }
  const tokens = result.cues.filter((cue) => normalized(cue.text));
  if (tokens.map((cue) => normalized(cue.text)).join('') !== lines.map(normalized).join('')) throw new Error('稿件／歌词与引擎返回文字不完全一致（仅忽略标点、空白和大小写），未猜测或套用时间；请听核并修正。');
  let index = 0;
  return lines.map((text) => {
    const start = tokens[index].start; const expected = normalized(text); let matched = '';
    do { matched += normalized(tokens[index++].text); } while (matched.length < expected.length && index < tokens.length);
    if (matched !== expected) throw new Error(`稿件换行落在模型 ${boundary} 内，无法给出真实行边界；请合并相邻行，未插值或估算。`);
    return { start, end: tokens[index - 1].end, text };
  });
}
