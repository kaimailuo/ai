import { z } from 'zod';
import type { Project } from './project';
import { categorySchema } from './categories';
import { transitionSchema } from './camera';
import { productionSetupSchema, type ProductionSetup } from './production';

export const draftTemplateSettingsSchema = z.object({
  category: categorySchema,
  aspect: z.enum(['portrait', 'landscape']),
  resolution: z.enum(['720p', '1080p']),
  transition: transitionSchema,
  captions: z.boolean(),
  bgmVolume: z.number().min(0).max(1),
  narrationMode: z.enum(['global', 'scenes']),
  voice: z.string().max(200),
  speed: z.number().min(0.25).max(4),
  setup: productionSetupSchema,
}).strict();
export type DraftTemplateSettings = z.infer<typeof draftTemplateSettingsSchema>;

export const draftTemplateSchema = z.object({
  id: z.string().uuid(),
  revision: z.number().int().min(1).max(1_000_000),
  name: z.string().trim().min(1).max(80),
  builtin: z.boolean(),
  settings: draftTemplateSettingsSchema,
}).strict();
export type DraftTemplate = z.infer<typeof draftTemplateSchema>;
export const draftTemplatesSchema = z.array(draftTemplateSchema).max(30);

const defaultSetup: ProductionSetup = { executionMode: 'semi_auto', textMode: 'original', style: '', instructions: '', imageSize: '1024x1024', motion: 'zoom' };
export const defaultDraftTemplate: DraftTemplate = {
  id: '00000000-0000-4000-8000-000000000101', revision: 1, name: '默认视频', builtin: true,
  settings: { category: 'story', aspect: 'portrait', resolution: '720p', transition: 'fade', captions: true, bgmVolume: 0.15, narrationMode: 'scenes', voice: '', speed: 1, setup: defaultSetup },
};

export function parseDraftTemplates(raw: unknown): DraftTemplate[] {
  const parsed = draftTemplatesSchema.safeParse(raw);
  return parsed.success ? parsed.data : [structuredClone(defaultDraftTemplate)];
}

export function draftTemplateSettingsFromProject(project: Project): DraftTemplateSettings {
  return draftTemplateSettingsSchema.parse({
    category: project.category,
    aspect: project.aspect,
    resolution: project.resolution,
    transition: project.transition,
    captions: project.captions,
    bgmVolume: project.bgmVolume,
    narrationMode: project.narrationMode ?? (project.narrationPath ? 'global' : 'scenes'),
    voice: project.speechOptions?.voice ?? '',
    speed: project.speechOptions?.speed ?? 1,
    setup: project.production?.setup ?? { ...defaultSetup, motion: project.scenes[0]?.motion ?? defaultSetup.motion },
  });
}

export function createDraftTemplate(name: string, project: Project, builtin = false): DraftTemplate {
  return draftTemplateSchema.parse({ id: crypto.randomUUID(), revision: 1, name, builtin, settings: draftTemplateSettingsFromProject(project) });
}

export function cloneDraftTemplate(current: DraftTemplate[], id: string): DraftTemplate[] {
  const templates = draftTemplatesSchema.parse(current);
  if (templates.length >= 30) throw new Error('草稿模板最多保存 30 个。');
  const source = templates.find((template) => template.id === id);
  if (!source) throw new Error('要复制的草稿模板不存在。');
  return draftTemplatesSchema.parse([...templates, { ...source, id: crypto.randomUUID(), revision: 1, name: `${source.name} 副本`, builtin: false }]);
}

export function updateDraftTemplate(current: DraftTemplate[], template: DraftTemplate): DraftTemplate[] {
  const templates = draftTemplatesSchema.parse(current);
  if (template.builtin) throw new Error('内置草稿模板只读，请复制后再编辑。');
  const parsed = draftTemplateSchema.parse({ ...template, revision: (templates.find((item) => item.id === template.id)?.revision ?? 0) + 1 });
  return draftTemplatesSchema.parse(templates.map((item) => item.id === parsed.id ? parsed : item));
}

export function removeDraftTemplate(current: DraftTemplate[], id: string): DraftTemplate[] {
  const templates = draftTemplatesSchema.parse(current);
  const target = templates.find((template) => template.id === id);
  if (!target) throw new Error('要移除的草稿模板不存在。');
  if (target.builtin) throw new Error('内置草稿模板不能移除。');
  return templates.filter((template) => template.id !== id);
}

/** 只更新制作参数和新镜头默认运镜，保留文案、素材、候选和分镜身份。 */
export function applyDraftTemplate(project: Project, template: DraftTemplate): Project {
  const settings = draftTemplateSettingsSchema.parse(template.settings);
  const production = project.production ? {
    ...project.production,
    setup: settings.setup,
    plan: { ...project.production.plan, input: { ...project.production.plan.input, category: settings.category, aspect: settings.aspect, resolution: settings.resolution, transition: settings.transition, captions: settings.captions, narrationMode: settings.narrationMode, voice: settings.voice, speed: settings.speed, bgmVolume: settings.bgmVolume, setup: settings.setup } },
  } : undefined;
  return {
    ...project,
    category: settings.category,
    aspect: settings.aspect,
    resolution: settings.resolution,
    transition: settings.transition,
    captions: settings.captions,
    bgmVolume: settings.bgmVolume,
    narrationMode: settings.narrationMode,
    speechOptions: { voice: settings.voice, speed: settings.speed },
    ...(production ? { production } : {}),
    scenes: project.scenes.map((scene) => ({ ...scene, motion: settings.setup.motion })),
  };
}
