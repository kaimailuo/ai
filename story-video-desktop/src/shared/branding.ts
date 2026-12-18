import { z } from 'zod';
import { captionStyleSchema, captionSvg, defaultCaptionStyle, layoutCaption } from './caption-style';
import type { Project, Scene, ImportedImage } from './project';

const coverPosition = z.number().min(0).max(100).finite();
export const coverSchema = z.object({
  title: z.string().trim().min(1).max(100), subtitle: z.string().max(180), background: z.string().regex(/^#[0-9a-f]{6}$/i), color: z.string().regex(/^#[0-9a-f]{6}$/i),
  font: captionStyleSchema.shape.font, useSceneImage: z.boolean(),
  imageX: coverPosition.default(50), imageY: coverPosition.default(50), imageScale: z.number().min(0.5).max(1.5).finite().default(1),
  titleEnabled: z.boolean().default(true),
  titleX: coverPosition.default(50), titleY: coverPosition.default(38), subtitleX: coverPosition.default(50), subtitleY: coverPosition.default(58),
  caption: z.string().max(180).default('示例字幕'), captionEnabled: z.boolean().default(false), captionX: coverPosition.default(50), captionY: coverPosition.default(78),
  disclaimer: z.string().max(180).default(''), disclaimerX: coverPosition.default(50), disclaimerY: coverPosition.default(92),
  frame: z.enum(['none', 'line', 'rounded']).default('none'), frameColor: z.string().regex(/^#[0-9a-f]{6}$/i).default('#ffffff'), frameWidth: z.number().min(1).max(20).default(4),
}).strict();
export const watermarkSchema = z.object({ text: z.string().trim().min(1).max(60), enabled: z.boolean(), color: z.string().regex(/^#[0-9a-f]{6}$/i), position: z.enum(['top', 'bottom']), opacity: z.number().min(0.1).max(1) }).strict();
export type Cover = z.infer<typeof coverSchema>;
export type Watermark = z.infer<typeof watermarkSchema>;
export const defaultWatermark: Watermark = { text: '映序', enabled: false, color: '#ffffff', position: 'top', opacity: 0.6 };
export function defaultCover(project: Pick<Project, 'title'>): Cover {
  return { title: project.title, subtitle: '', background: '#111827', color: '#ffffff', font: 'PingFang SC', useSceneImage: true,
    imageX: 50, imageY: 50, imageScale: 1,
    titleEnabled: true,
    titleX: 50, titleY: 38, subtitleX: 50, subtitleY: 58, caption: '示例字幕', captionEnabled: false, captionX: 50, captionY: 78,
    disclaimer: '', disclaimerX: 50, disclaimerY: 92, frame: 'none', frameColor: '#ffffff', frameWidth: 4 };
}

function escapeXml(text: string): string {
  return Array.from(text).filter((char) => {
    const code = char.codePointAt(0)!;
    return code >= 32 || code === 9 || code === 10 || code === 13;
  }).join('').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char);
}

function coverTextSvg(text: string, width: number, height: number, options: { font: Cover['font']; color: string; x: number; y: number; scale: number; safePercent: number }): string {
  const { lines, fontSize, lineHeight, outline } = layoutCaption(text, width, height, { ...defaultCaptionStyle, font: options.font, color: options.color, position: 'center', scale: options.scale, safePercent: options.safePercent });
  const x = width * options.x / 100; const top = height * options.y / 100;
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><g font-family="${options.font},Heiti SC,Arial,sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="middle" fill="${options.color}" stroke="#111827" stroke-width="${outline}" paint-order="stroke fill" stroke-linejoin="round">${lines.map((line, index) => `<text x="${x}" y="${top + fontSize + index * lineHeight}">${escapeXml(line)}</text>`).join('')}</g></svg>`;
}

function coverFrameSvg(value: Cover, width: number, height: number): string | null {
  if (value.frame === 'none') return null;
  const inset = Math.max(8, Math.min(width, height) * 0.035); const radius = value.frame === 'rounded' ? Math.min(width, height) * 0.04 : 0;
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="${inset}" y="${inset}" width="${width - inset * 2}" height="${height - inset * 2}" rx="${radius}" fill="none" stroke="${value.frameColor}" stroke-width="${value.frameWidth}"/></svg>`;
}
export function watermarkSvg(raw: Watermark, width: number, height: number): string {
  const value = watermarkSchema.parse(raw);
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><g opacity="${value.opacity}">${captionSvg(value.text, width, height, { ...defaultCaptionStyle, font: 'PingFang SC', color: value.color, position: value.position, scale: 0.5, safePercent: 4 })}</g></svg>`;
}
export function coverLayers(raw: Cover, width: number, height: number): string[] {
  const value = coverSchema.parse(raw);
  const layers = [
    ...(value.titleEnabled ? [coverTextSvg(value.title, width, height, { font: value.font, color: value.color, x: value.titleX, y: value.titleY, scale: 1.8, safePercent: 8 })] : []),
    ...(value.subtitle.trim() ? [coverTextSvg(value.subtitle, width, height, { font: value.font, color: value.color, x: value.subtitleX, y: value.subtitleY, scale: 0.8, safePercent: 10 })] : []),
    ...(value.captionEnabled && value.caption.trim() ? [coverTextSvg(value.caption, width, height, { font: value.font, color: value.color, x: value.captionX, y: value.captionY, scale: 0.65, safePercent: 8 })] : []),
    ...(value.disclaimer.trim() ? [coverTextSvg(value.disclaimer, width, height, { font: value.font, color: value.color, x: value.disclaimerX, y: value.disclaimerY, scale: 0.5, safePercent: 6 })] : [])];
  const frame = coverFrameSvg(value, width, height); if (frame) layers.push(frame);
  return layers;
}
export function insertTitleCard(project: Project, image: ImportedImage, placement: 'intro' | 'outro', duration: number): Project {
  if (project.scenes.length >= 100) throw new Error('分镜已达 100 个，无法插入标题卡。');
  if (!Number.isFinite(duration) || duration < 1 || duration > 10) throw new Error('标题卡时长须在 1–10 秒。');
  const text = (project.cover ?? defaultCover(project)).title;
  const scene: Scene = { id: crypto.randomUUID(), text, prompt: '本地标题卡，不调用模型', description: text, imagePath: image.path, duration: Math.round(duration * 30) / 30, motion: 'still', subtitleTimeline: { sourceText: text, sourceSpeechId: null, sourceMode: project.narrationMode ?? 'global', timing: 'manual', cues: [] } };
  return { ...project, scenes: placement === 'intro' ? [scene, ...project.scenes] : [...project.scenes, scene] };
}
