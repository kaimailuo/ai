import { z } from 'zod';
import type { Project, Scene } from './project';

const identity = { id: z.string().uuid(), revision: z.number().int().min(1).max(1_000_000), name: z.string().trim().min(1).max(80) };
export const characterReferenceTypes = ['portrait', 'full-body', 'scene'] as const;
export const characterReferenceTypeSchema = z.enum(characterReferenceTypes);
export const characterCardSchema = z.object({ ...identity, description: z.string().trim().min(1).max(800),
  tags: z.array(z.string().trim().min(1).max(30)).max(12), referencePaths: z.array(z.string().min(1).max(4096)).max(4), referenceType: characterReferenceTypeSchema.optional() }).strict();
export const characterGroupSchema = z.object({ ...identity, characterIds: z.array(z.string().uuid()).min(2).max(6) }).strict();
export const promptTemplateSchema = z.object({ ...identity, prompt: z.string().trim().min(1).max(1400) }).strict();
export const visualLibrarySchema = z.object({ characters: z.array(characterCardSchema).max(30), templates: z.array(promptTemplateSchema).max(30), characterGroups: z.array(characterGroupSchema).max(20).optional() }).strict().superRefine((value, context) => {
  const ids = [...value.characters, ...value.templates, ...(value.characterGroups ?? [])].map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '视觉资料编号不能重复。' });
  const characterIds = new Set(value.characters.map((entry) => entry.id));
  for (const group of value.characterGroups ?? []) {
    if (group.characterIds.some((id) => !characterIds.has(id))) context.addIssue({ code: z.ZodIssueCode.custom, message: '多人配置引用了不存在的角色。' });
    if (new Set(group.characterIds).size !== group.characterIds.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '多人配置不能重复选择同一角色。' });
  }
});
export const visualContextSchema = z.object({
  characters: z.array(z.object({ id: z.string().uuid(), revision: identity.revision }).strict()).max(6),
  group: z.object({ id: z.string().uuid(), revision: identity.revision }).strict().optional(),
  template: z.object({ id: z.string().uuid(), revision: identity.revision }).strict().nullable(),
}).strict();
export type CharacterCard = z.infer<typeof characterCardSchema>;
export type CharacterGroup = z.infer<typeof characterGroupSchema>;
export type PromptTemplate = z.infer<typeof promptTemplateSchema>;
export type VisualLibrary = z.infer<typeof visualLibrarySchema>;
export const visualLibraryFileSchema = z.object({ format: z.literal('yingxu-visual-library'), version: z.literal(1), library: visualLibrarySchema }).strict();

/**
 * 源应用的系统模板在本地复刻中先以只读预设呈现。
 * 预设不写入项目模板数量，明确复制后才成为项目自定义模板。
 */
export const builtInPromptTemplates: readonly PromptTemplate[] = [
  { id: '00000000-0000-4000-8000-000000000101', revision: 1, name: '电影感纪实', prompt: '电影感纪实，真实光影，细节自然，保留主体连续性。' },
  { id: '00000000-0000-4000-8000-000000000102', revision: 1, name: '柔和水彩', prompt: '柔和水彩插画，纸张纹理，低饱和配色，画面简洁。' },
  { id: '00000000-0000-4000-8000-000000000103', revision: 1, name: '复古胶片', prompt: '复古胶片质感，细微颗粒，暖色调，柔和高光与自然阴影。' },
];

function findPromptTemplate(library: VisualLibrary, id: string): PromptTemplate | undefined {
  return library.templates.find((template) => template.id === id) ?? builtInPromptTemplates.find((template) => template.id === id);
}

/** 参考图仅是本地资料，不发给当前仅支持文本提示的图片接口。 */
export function sceneImageInput(project: Pick<Project, 'visualLibrary'>, scene: Pick<Scene, 'prompt' | 'characterIds' | 'characterGroupId' | 'promptTemplateId'>) {
  const ids = scene.characterIds ?? [];
  if (!ids.length && !scene.promptTemplateId && !scene.characterGroupId) return { prompt: scene.prompt.trim() };
  const library = visualLibrarySchema.parse(project.visualLibrary ?? { characters: [], templates: [] });
  if (ids.length > 6 || new Set(ids).size !== ids.length) throw new Error('每镜最多选择 6 个不同角色。');
  const characters = ids.map((id) => {
    const card = library.characters.find((item) => item.id === id);
    if (!card) throw new Error('分镜引用的角色卡不存在，请重新选择。');
    return card;
  });
  const group = scene.characterGroupId ? library.characterGroups?.find((entry) => entry.id === scene.characterGroupId) : undefined;
  if (scene.characterGroupId && !group) throw new Error('分镜引用的多人配置不存在，请重新选择。');
  if (group && JSON.stringify(group.characterIds) !== JSON.stringify(ids)) throw new Error('当前分镜角色选择已偏离多人配置，请重新应用或清除该配置。');
  const template = scene.promptTemplateId ? findPromptTemplate(library, scene.promptTemplateId) : null;
  if (scene.promptTemplateId && !template) throw new Error('分镜引用的提示词模板不存在，请重新选择。');
  const prompt = [template ? `画风要求：${template.prompt}` : '', ...characters.map((card) => `角色「${card.name}」：${card.description}`), scene.prompt.trim()].filter(Boolean).join('\n\n');
  if (prompt.length > 2000) throw new Error('组合提示词超过 2000 字符，请缩短模板、角色设定或当前提示词。');
  const visualContext = { characters: characters.map(({ id, revision }) => ({ id, revision })), template: template ? { id: template.id, revision: template.revision } : null, ...(group ? { group: { id: group.id, revision: group.revision } } : {}) };
  return { prompt, visualContext };
}

export function sceneImageMatches(project: Pick<Project, 'visualLibrary'>, scene: Pick<Scene, 'prompt' | 'characterIds' | 'characterGroupId' | 'promptTemplateId'>, image: { prompt: string; visualContext?: z.infer<typeof visualContextSchema> }): boolean {
  try {
    const current = sceneImageInput(project, scene);
    return image.prompt.trim() === current.prompt && JSON.stringify(image.visualContext) === JSON.stringify(current.visualContext);
  } catch { return false; }
}

/** 导入只追加副本，使用新身份，不覆盖项目现有角色或任何分镜选择。 */
export function appendVisualLibrary(current: VisualLibrary | undefined, incoming: VisualLibrary): VisualLibrary {
  const source = visualLibrarySchema.parse(incoming);
  const characterIdMap = new Map<string, string>();
  const characters = source.characters.map((card) => {
    const id = crypto.randomUUID(); characterIdMap.set(card.id, id); return { ...card, id, revision: 1 };
  });
  const groups = (source.characterGroups ?? []).flatMap((group) => {
    const characterIds = group.characterIds.map((id) => characterIdMap.get(id)).filter((id): id is string => Boolean(id));
    return characterIds.length >= 2 ? [{ ...group, id: crypto.randomUUID(), revision: 1, characterIds }] : [];
  });
  return visualLibrarySchema.parse({
    characters: [...(current?.characters ?? []), ...characters],
    templates: [...(current?.templates ?? []), ...source.templates.map((template) => ({ ...template, id: crypto.randomUUID(), revision: 1 }))],
    characterGroups: [...(current?.characterGroups ?? []), ...groups],
  });
}

/** 复制一个已有模板为独立自定义副本，不改变原模板或当前分镜引用。 */
export function clonePromptTemplate(current: VisualLibrary | undefined, id: string): VisualLibrary {
  const library = visualLibrarySchema.parse(current ?? { characters: [], templates: [] });
  if (library.templates.length >= 30) throw new Error('提示词模板最多保存 30 个。');
  const source = findPromptTemplate(library, id);
  if (!source) throw new Error('要复制的提示词模板不存在。');
  return visualLibrarySchema.parse({
    ...library,
    templates: [...library.templates, { ...source, id: crypto.randomUUID(), revision: 1, name: `${source.name} 副本` }],
  });
}
