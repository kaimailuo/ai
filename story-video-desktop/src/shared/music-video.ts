import { z } from 'zod';
import { projectSchema, type Project } from './project';
import { defaultAudioEdit } from './audio-edit';
import { compileProjectCaptions } from './captions';

export interface LyricLine { frame: number; text: string }
export interface ImportedLyrics { name: string; text: string; lineCount: number }
/** 只接收普通时间标签 LRC；不按字数伪造语音／歌词对齐。 */
export function parseLrc(raw: string): LyricLine[] {
  z.string().min(1).max(100000).parse(raw);
  let offset = 0; const lines: LyricLine[] = [];
  for (const line of raw.replace(/^\uFEFF/u, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const offsetTag = line.match(/^\[offset:([+-]?\d+)\]\s*$/i);
    if (offsetTag) { if (Math.abs(Number(offsetTag[1])) > 60000) throw new Error('LRC 偏移超过 ±60 秒。'); offset = Number(offsetTag[1]); continue; }
    if (/^\[(ar|ti|al|by|re|ve):[^\]]*\]\s*$/i.test(line)) continue;
    const tags = line.match(/^(?:\[\d{1,3}:\d{2}(?:\.\d{1,3})?\])+/)?.[0];
    if (!tags) throw new Error('存在不支持的 LRC 行；仅接受普通 [分:秒.毫秒] 标签，不接受逐字标签。');
    const text = line.slice(tags.length).trim();
    if (text.length > 180 || [...text].some((char) => char.charCodeAt(0) < 32 && char !== '\t') || /<\d{1,3}:\d{2}/.test(text)) throw new Error('歌词过长、含控制字符或使用了逐字标签。');
    for (const match of tags.matchAll(/\[(\d+):(\d{2})(\.\d+)?\]/g)) {
      if (Number(match[2]) >= 60) throw new Error('LRC 秒数必须小于 60。');
      lines.push({ frame: Math.round((Number(match[1]) * 60 + Number(match[2]) + Number(match[3] ?? 0)) * 30), text });
    }
  }
  const shift = Math.round(offset * 30 / 1000); lines.forEach((line) => { line.frame += shift; }); lines.sort((a, b) => a.frame - b.frame);
  if (!lines.some((line) => line.text) || lines.length > 2000) throw new Error('需要 1–2000 行有效歌词。');
  if (lines.some((line, index) => line.frame < 0 || (index > 0 && line.frame <= lines[index - 1].frame))) throw new Error('歌词存在负时间或重复时间戳。');
  return lines;
}

export function buildMusicVideo(raw: Project, lrc: string, seconds: number, shotSeconds: number): Project {
  const source = projectSchema.parse(raw);
  if (!source.bgmPath) throw new Error('请先导入要用于 MV 的背景音乐。');
  z.number().finite().min(1).max(6000).parse(seconds); z.number().finite().min(1).max(60).parse(shotSeconds);
  const total = Math.round(seconds * 30); const shot = Math.round(shotSeconds * 30); const lyrics = parseLrc(lrc);
  if (lyrics.at(-1)!.frame >= total) throw new Error('歌词时间戳达到或超过 MV 片尾。');
  const boundaries = [0];
  while (total - boundaries.at(-1)! > shot && total - boundaries.at(-1)! - shot >= 30) boundaries.push(boundaries.at(-1)! + shot);
  boundaries.push(total);
  if (boundaries.length - 1 > 100 || boundaries.at(-1)! - boundaries.at(-2)! > 1800) throw new Error('MV 超过 100 镜或单镜超过 60 秒，请调整镜头时长。');
  const scenes = boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    const cues = lyrics.flatMap((line, lineIndex) => {
      const from = Math.max(start, line.frame); const to = Math.min(end, lyrics[lineIndex + 1]?.frame ?? total);
      return line.text && to > from ? [{ id: crypto.randomUUID(), text: line.text, start: (from - start) / 30, end: (to - start) / 30 }] : [];
    });
    if (cues.length > 20) throw new Error(`MV 分镜 ${index + 1} 超过 20 条歌词，请缩短分镜时长。`);
    const text = cues.map((cue) => cue.text).join(' ').slice(0, 180);
    const original = source.scenes[index];
    return { id: crypto.randomUUID(), text, prompt: original?.prompt ?? '', description: '按 LRC 歌词时间分段；需人工核对歌词准确性。', imagePath: original?.imagePath ?? null, duration: (end - start) / 30, motion: original?.motion ?? 'still' as const,
      subtitleTimeline: { sourceText: text.trim(), sourceSpeechId: null, sourceMode: 'global' as const, timing: 'manual' as const, cues } };
  });
  const result = projectSchema.parse({ ...source, script: lyrics.map((line) => line.text).join('\n'), scenes, narrationPath: null, narrationMode: 'global', captions: true, bgmVolume: 1, audioEdit: { ...structuredClone(defaultAudioEdit), bgmLoop: false }, production: undefined });
  compileProjectCaptions(result); return result;
}
