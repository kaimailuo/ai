import { z } from 'zod';

export const animationTemplates = ['title', 'quote', 'list', 'steps'] as const;
interface LayoutInput { showTitle?: boolean; title: string; body: string; template: typeof animationTemplates[number]; aspect: 'portrait' | 'landscape' }
export function animationRows(body: string): string[] { return body.replace(/\r\n?/g, '\n').split('\n').map((row) => row.trim()).filter(Boolean); }
/** 按每字至多一个 em 保守换行；拒绝缩到不可读字号仍超出画布的内容。 */
export function animationLayout(request: LayoutInput): { titleSize: number; bodySize: number } | null {
  const width = request.aspect === 'portrait' ? 720 : 1280; const height = request.aspect === 'portrait' ? 1280 : 720;
  const structured = request.template === 'list' || request.template === 'steps'; const rows = animationRows(request.body);
  if (structured && (rows.length < 2 || rows.length > 6)) return null;
  const lines = (text: string, font: number, extra = 0) => text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / Math.max(1, Math.floor((width - 176 - extra) / font)))), 0);
  for (let titleSize = request.aspect === 'portrait' ? 60 : 64, bodySize = 32; titleSize >= 24 && bodySize >= 18; titleSize--, bodySize = Math.max(18, bodySize - 0.5)) {
    const bodyHeight = structured ? rows.reduce((sum, row) => sum + Math.max(32, lines(row, bodySize, 96) * bodySize * 1.6) + 16, 0) + (rows.length - 1) * 6 + 16 : lines(request.body, bodySize) * bodySize * 1.6;
    const heightNeeded = (request.showTitle === false ? 0 : lines(request.title, titleSize) * titleSize * 1.25) + bodyHeight + (request.template === 'quote' ? 105 : 44);
    if (heightNeeded <= height - 280) return { titleSize, bodySize };
  }
  return null;
}

export const htmlAnimationSchema = z.object({
  template: z.enum(animationTemplates), showTitle: z.boolean().optional(), title: z.string().trim().max(80), body: z.string().max(240),
  background: z.string().regex(/^#[a-fA-F0-9]{6}$/), accent: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  duration: z.number().finite().min(1).max(10), aspect: z.enum(['portrait', 'landscape']),
}).strict().refine(request => request.showTitle === false ? !!request.body.trim() : !!request.title, '请填写标题，隐藏标题时请填写正文。')
  .refine((request) => Boolean(animationLayout(request)), '文字或换行过多，或清单／步骤不在 2–6 项内，请调整后再生成。');
export type HTMLAnimation = z.infer<typeof htmlAnimationSchema>;
export interface GeneratedAnimation { path: string; duration: number; preview: string }
export const animationSize = (aspect: HTMLAnimation['aspect']) => aspect === 'portrait' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
function escape(value: string) { return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!); }

function frameState(frame: number, frames: number) {
  const progress = frame / (frames - 1);
  const eased = 1 - (1 - Math.min(1, frame / 15)) ** 3;
  return { progress, eased };
}

function rowOpacity(progress: number, index: number) {
  return 1 - (1 - Math.max(0, Math.min(1, (progress - index * 0.08) / 0.3))) ** 3;
}

/** 导出逐帧计算样式。模板只接收文字与已校验的颜色。 */
export function animationHtml(raw: HTMLAnimation, rawFrame: number): string {
  if (!Number.isFinite(rawFrame)) throw new Error('动画帧必须是有限数值。');
  const request: HTMLAnimation = htmlAnimationSchema.parse(raw); const { width, height } = animationSize(request.aspect);
  const layout = animationLayout(request)!;
  const frames = Math.round(request.duration * 30); const frame = Math.max(0, Math.min(frames - 1, Math.floor(rawFrame)));
  const { progress, eased } = frameState(frame, frames);
  const structured = request.template === 'list' || request.template === 'steps';
  const body = structured ? `<div class="rows ${request.template}">${animationRows(request.body).map((row, index) => {
    const opacity = rowOpacity(progress, index);
    return `<div class="row" style="opacity:${opacity};transform:translateX(${(1 - opacity) * 24}px)"><span class="marker">${request.template === 'steps' ? index + 1 : '•'}</span><p>${escape(row)}</p></div>`;
  }).join('')}</div>` : `<p>${escape(request.body)}</p>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none'; img-src 'none'; font-src 'none'; base-uri 'none'; form-action 'none'"><style>
  *{box-sizing:border-box}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${request.background};color:#fff;font-family:Arial,"PingFang SC",sans-serif}
  main{position:absolute;inset:0;padding:80px;display:flex;flex-direction:column;justify-content:center;gap:32px}h1,p{margin:0;white-space:pre-wrap;word-break:break-all;overflow-wrap:anywhere;tab-size:4}h1{font-size:${layout.titleSize}px;line-height:1.25}p{font-size:${layout.bodySize}px;line-height:1.6;opacity:.88}
  .content{transform:translateY(${(1 - eased) * 60}px);opacity:${eased}}.accent{width:${80 + 160 * progress}px;height:12px;background:${request.accent};margin-bottom:32px}.quote{font-size:150px;line-height:.7;color:${request.accent}}.progress{position:absolute;bottom:0;left:0;height:12px;width:${progress * 100}%;background:${request.accent}}
  .rows{display:flex;flex-direction:column;gap:6px;margin-top:16px}.row{display:flex;align-items:center;gap:16px;padding:8px;background:rgba(255,255,255,.07);border-radius:12px}.row p{flex:1;min-width:0}.marker{display:flex;align-items:center;justify-content:center;flex:0 0 32px;height:32px;font-size:26px;font-weight:bold;color:${request.accent}}.steps .row{position:relative}.steps .marker{border:2px solid ${request.accent};border-radius:50%;font-size:20px}.steps .row:not(:last-child)::after{content:"";position:absolute;width:2px;height:6px;left:23px;top:100%;background:${request.accent}}
  </style></head><body><main><div class="content">${request.template === 'quote' ? '<div class="quote">“</div>' : '<div class="accent"></div>'}${request.showTitle === false ? '' : '<h1>' + escape(request.title) + '</h1>'}${body}</div></main><div class="progress"></div></body></html>`;
}

/** 播放预览复用导出帧的进度和缓动，脚本、外部资源与用户样式均不开放。 */
export function animationPlayback(raw: HTMLAnimation, start: number) {
  const request = htmlAnimationSchema.parse(raw);
  const html = animationHtml(request, start);
  const frames = Math.round(request.duration * 30);
  const first = Math.min(frames - 1, Math.max(0, Math.floor(start)));
  const remaining = frames - first;
  const rows = request.template === 'steps' || request.template === 'list' ? animationRows(request.body) : [];
  const selectors = ['.content', '.accent', '.progress', ...rows.map((_, i) => '.row:nth-child(' + (i + 1) + ')')];
  const keys = selectors.map(() => '');
  for (let i = 0; i < remaining; i++) {
    const { progress, eased } = frameState(first + i, frames);
    const pct = (100 * i / remaining).toFixed(6) + '%';
    const styles = [
      'transform:translateY(' + (1 - eased) * 60 + 'px);opacity:' + eased,
      'width:' + (80 + 160 * progress) + 'px', 'width:' + progress * 100 + '%',
      ...rows.map((_, index) => {
        const opacity = rowOpacity(progress, index);
        return 'opacity:' + opacity + ';transform:translateX(' + (1 - opacity) * 24 + 'px)';
      }),
    ];
    styles.forEach((style, index) => { keys[index] += pct + (i === remaining - 1 ? ',100%' : '') + '{' + style + '}'; });
  }
  const css = selectors.map((selector, i) => selector + '{animation:frame' + i + ' ' + remaining / 30 + 's steps(1,end) both}@keyframes frame' + i + '{' + keys[i] + '}').join('');
  return html.replace('</style>', css + '</style>');
}
