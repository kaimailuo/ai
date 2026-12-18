import { z } from 'zod';

export const captionStyleSchema = z.object({
  font: z.enum(['PingFang SC', 'Heiti SC', 'Arial']),
  scale: z.number().min(0.5).max(2), color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  outlineColor: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  position: z.enum(['top', 'center', 'bottom']), safePercent: z.number().min(4).max(25),
  blockedWords: z.array(z.string().trim().min(1).max(32).refine((word) => !/[\r\n]/u.test(word), '屏蔽词不能包含换行。')).max(100).optional(),
}).strict();
export type CaptionStyle = z.infer<typeof captionStyleSchema>;
export const defaultCaptionStyle: CaptionStyle = { font: 'PingFang SC', scale: 1, color: '#ffffff', outlineColor: '#111827', position: 'bottom', safePercent: 8, blockedWords: [] };

/** 枚举全部命中，包括相互重叠的词条，供遮盖与分条共用。 */
export function* blockedCaptionRanges(text: string, words: readonly string[]) {
  for (const word of words) {
    const term = word.trim();
    if (!term) continue;
    for (let start = text.indexOf(term); start !== -1; start = text.indexOf(term, start + 1)) {
      yield { start, end: start + term.length };
    }
  }
}

/** 按字符数遮盖字幕屏蔽词；词表只影响字幕显示和导出，不修改项目正文或配音稿。 */
export function maskCaptionText(text: string, words: readonly string[] = []): string {
  if (!words.length) return text;
  const masked = new Uint8Array(text.length);
  for (const { start, end } of blockedCaptionRanges(text, words)) masked.fill(1, start, end);
  let offset = 0;
  let result = '';
  for (const char of text) {
    result += masked[offset] ? '*' : char;
    offset += char.length;
  }
  return result;
}

export function layoutCaption(text: string, width: number, height: number, raw?: CaptionStyle) {
  const style = captionStyleSchema.parse(raw ?? defaultCaptionStyle);
  const displayText = maskCaptionText(text, style.blockedWords);
  const fontSize = Math.round(width * (width < height ? 0.047 : 0.034) * style.scale);
  const limit = Math.max(1, Math.floor(width * (1 - style.safePercent / 50) / fontSize));
  const lines = displayText.split('\n').flatMap((paragraph) => {
    const chars = Array.from(paragraph);
    return chars.length ? Array.from({ length: Math.ceil(chars.length / limit) }, (_, i) => chars.slice(i * limit, (i + 1) * limit).join('')) : [''];
  });
  const lineHeight = Math.round(fontSize * 1.5);
  const margin = height * style.safePercent / 100;
  const contentHeight = lines.length * lineHeight;
  if (contentHeight > height - margin * 2) throw new Error('字幕超出安全区域，请减小字号、减少文字或拆分条目。');
  const top = style.position === 'top' ? margin : style.position === 'center' ? (height - contentHeight) / 2 : height - margin - contentHeight;
  return { style, lines, fontSize, lineHeight, baseline: top + fontSize, outline: Math.max(2, fontSize * 0.09) };
}

function escapeXml(text: string): string {
  return Array.from(text).filter((char) => {
    const code = char.codePointAt(0)!;
    return code >= 32 || code === 9 || code === 10 || code === 13;
  }).join('').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char);
}

/** renderer 与 Sharp 共用同一 SVG 布局，白名单字体和纯文本，无外部资源。 */
export function captionSvg(text: string, width: number, height: number, raw?: CaptionStyle): string {
  const { style, lines, fontSize, lineHeight, baseline, outline } = layoutCaption(text, width, height, raw);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <g font-family="${style.font},Heiti SC,Arial,sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="middle" fill="${style.color}" stroke="${style.outlineColor}" stroke-width="${outline}" paint-order="stroke fill" stroke-linejoin="round">
    ${lines.map((line, index) => `<text x="${width / 2}" y="${baseline + index * lineHeight}">${escapeXml(line)}</text>`).join('')}
    </g></svg>`;
}
