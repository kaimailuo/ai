import { captionSpeechId, compileProjectCaptions, compileSceneCaptions, sceneFrameCount, type SubtitleTimeline } from './captions';
import { defaultCaptionStyle, layoutCaption } from './caption-style';
import type { Project } from './project';

interface FileCue { start: number; end: number; text: string }
function timestamp(value: string, ass = false): number {
  const match = (ass ? /^(\d{1,2}):([0-5]\d):([0-5]\d)\.(\d{2})$/ : /^(\d{2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/).exec(value.trim());
  if (!match) throw new Error('字幕时间格式无效。');
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / (ass ? 100 : 1000);
}
function parseSrt(text: string): FileCue[] {
  return text.trim().split(/\n[ \t]*\n/).map((block) => {
    const lines = block.split('\n');
    if (/^\d+$/.test(lines[0])) lines.shift();
    const match = /^(.*?)\s+-->\s+(.*?)$/.exec(lines.shift() ?? '');
    if (!match || !lines.length) throw new Error('SRT 条目缺少时间或正文。');
    return { start: timestamp(match[1]), end: timestamp(match[2]), text: lines.join('\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') };
  });
}
const eventFormat = 'Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';
function parseAss(text: string): FileCue[] {
  let section = ''; let format = false; const cues: FileCue[] = [];
  for (const line of text.split('\n').map((value) => value.trim())) {
    if (!line || line.startsWith(';')) continue;
    if (line.startsWith('[')) { section = line; continue; }
    if (section !== '[Events]') continue;
    if (line.startsWith('Format:')) { if (line.slice(7).trim() !== eventFormat) throw new Error('ASS 仅支持标准 Events 字段顺序。'); format = true; continue; }
    if (!line.startsWith('Dialogue:') || !format) throw new Error('ASS 仅支持静态 Dialogue 条目。');
    const columns = line.slice(9).trimStart().split(',');
    if (columns.length < 10) throw new Error('ASS 字段不完整。');
    const [layer, start, end, style, name, marginL, marginR, marginV, effect] = columns;
    const body = columns.slice(9).join(',');
    if (layer !== '0' || style !== 'Default' || name || effect || [marginL, marginR, marginV].some((value) => !/^0+$/.test(value)) || /[{}]/.test(body) || /\\(?![Nnh])/u.test(body)) throw new Error('ASS 含分层、特效、覆盖样式或非默认条目，不能无损导入，请先转换为普通字幕。');
    cues.push({ start: timestamp(start, true), end: timestamp(end, true), text: body.replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ') });
  }
  return cues;
}

/** 显式预览后采用：不裁掉越界条目，不修改配音稿，跨镜条目在镜头边界拆开。 */
export function importSubtitleText(project: Project, raw: string, format: 'srt' | 'ass'): Project {
  if (raw.length > 2 * 1024 * 1024) throw new Error('字幕超过 2 MiB。');
  const text = raw.replace(/^\uFEFF/u, '').replace(/\r\n?/g, '\n');
  const cues = format === 'srt' ? parseSrt(text) : parseAss(text);
  if (!cues.length || cues.length > 2000) throw new Error('字幕条目必须在 1–2000 条范围内。');
  const total = project.scenes.reduce((sum, scene) => sum + sceneFrameCount(scene.duration), 0);
  let previous = 0;
  const framed = cues.map((cue) => {
    const start = Math.round(cue.start * 30); const end = Math.round(cue.end * 30);
    if (cue.start < 0 || cue.end <= cue.start || cue.start < previous || cue.end > total / 30 + 0.001 || end > total || end <= start || !cue.text.trim() || cue.text.length > 180) throw new Error('字幕越界、重叠、文字过长或量化后不足一帧；原项目未修改。');
    previous = cue.end; return { ...cue, start, end };
  });
  let offset = 0;
  const scenes = project.scenes.map((scene) => {
    const count = sceneFrameCount(scene.duration);
    const timeline: SubtitleTimeline = { sourceText: scene.text.trim(), sourceSpeechId: captionSpeechId(scene, project.narrationMode),
      sourceMode: project.narrationMode ?? 'global', timing: 'manual', cues: framed.filter((cue) => cue.start < offset + count && cue.end > offset).map((cue) => ({
        id: crypto.randomUUID(), text: cue.text, start: (Math.max(cue.start, offset) - offset) / 30, end: (Math.min(cue.end, offset + count) - offset) / 30,
      })) };
    compileSceneCaptions({ ...scene, subtitleTimeline: timeline }, project.narrationMode);
    offset += count; return { ...scene, subtitleTimeline: timeline };
  });
  return { ...project, scenes };
}

function assTime(frame: number) {
  const cs = Math.round(frame * 100 / 30);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}
const assColor = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
/** 导出静态 Default 样式；不把不支持的 ASS 标记放进正文。 */
export function projectAss(project: Project): string {
  const cues = compileProjectCaptions(project);
  if (!cues.length) throw new Error('当前项目没有可导出的字幕。');
  const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
  const width = project.aspect === 'portrait' ? short : long; const height = project.aspect === 'portrait' ? long : short;
  const style = project.captionStyle ?? defaultCaptionStyle;
  const { fontSize, outline } = layoutCaption('字', width, height, style);
  const margin = Math.round(height * style.safePercent / 100); const marginX = Math.round(width * style.safePercent / 100);
  const dialogues = cues.map((cue) => {
    if (/[{}\\]/u.test(cue.text)) throw new Error('ASS 普通字幕暂不支持正文中的花括号或反斜杠，请改用 SRT。');
    return `Dialogue: 0,${assTime(cue.startFrame)},${assTime(cue.endFrame)},Default,,0,0,0,,${cue.text.replace(/\n/g, '\\N')}`;
  });
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,${style.font},${fontSize},${assColor(style.color)},${assColor(style.color)},${assColor(style.outlineColor)},&H00000000,-1,0,0,0,100,100,0,0,1,${outline.toFixed(2)},0,${{ bottom: 2, center: 5, top: 8 }[style.position]},${marginX},${marginX},${margin},1\n\n[Events]\nFormat: ${eventFormat}\n${dialogues.join('\n')}\n`;
}
