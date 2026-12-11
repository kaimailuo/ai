import { z } from 'zod';
import { captionStyleSchema, captionSvg, defaultCaptionStyle } from './caption-style';
import type { Project, Scene, ImportedImage } from './project';

export const coverSchema = z.object({ title: z.string().trim().min(1).max(100), subtitle: z.string().max(180), background: z.string().regex(/^#[0-9a-f]{6}$/i), color: z.string().regex(/^#[0-9a-f]{6}$/i), font: captionStyleSchema.shape.font, useSceneImage: z.boolean() }).strict();
export const watermarkSchema = z.object({ text: z.string().trim().min(1).max(60), enabled: z.boolean(), color: z.string().regex(/^#[0-9a-f]{6}$/i), position: z.enum(['top', 'bottom']), opacity: z.number().min(0.1).max(1) }).strict();
export type Cover = z.infer<typeof coverSchema>;
export type Watermark = z.infer<typeof watermarkSchema>;
export const defaultWatermark: Watermark = { text: '映序', enabled: false, color: '#ffffff', position: 'top', opacity: 0.6 };
export function defaultCover(project: Pick<Project, 'title'>): Cover { return { title: project.title, subtitle: '', background: '#111827', color: '#ffffff', font: 'PingFang SC', useSceneImage: true }; }
export function watermarkSvg(raw: Watermark, width: number, height: number): string {
  const value = watermarkSchema.parse(raw);
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><g opacity="${value.opacity}">${captionSvg(value.text, width, height, { ...defaultCaptionStyle, font: 'PingFang SC', color: value.color, position: value.position, scale: 0.5, safePercent: 4 })}</g></svg>`;
}
export function coverLayers(raw: Cover, width: number, height: number): string[] {
  const value = coverSchema.parse(raw);
  return [captionSvg(value.title, width, height, { ...defaultCaptionStyle, font: value.font, color: value.color, position: 'center', scale: 1.8, safePercent: 8 }),
    ...(value.subtitle.trim() ? [captionSvg(value.subtitle, width, height, { ...defaultCaptionStyle, font: value.font, color: value.color, position: 'bottom', scale: 0.8, safePercent: 10 })] : [])];
}
export function insertTitleCard(project: Project, image: ImportedImage, placement: 'intro' | 'outro', duration: number): Project {
  if (project.scenes.length >= 100) throw new Error('分镜已达 100 个，无法插入标题卡。');
  if (!Number.isFinite(duration) || duration < 1 || duration > 10) throw new Error('标题卡时长须在 1–10 秒。');
  const text = (project.cover ?? defaultCover(project)).title;
  const scene: Scene = { id: crypto.randomUUID(), text, prompt: '本地标题卡，不调用模型', description: text, imagePath: image.path, duration: Math.round(duration * 30) / 30, motion: 'still', subtitleTimeline: { sourceText: text, sourceSpeechId: null, sourceMode: project.narrationMode ?? 'global', timing: 'manual', cues: [] } };
  return { ...project, scenes: placement === 'intro' ? [scene, ...project.scenes] : [...project.scenes, scene] };
}
