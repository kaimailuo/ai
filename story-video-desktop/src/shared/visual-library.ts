import { z } from 'zod';
import type { Project, Scene } from './project';

const identity = { id: z.string().uuid(), revision: z.number().int().min(1).max(1_000_000), name: z.string().trim().min(1).max(80) };
export const characterCardSchema = z.object({ ...identity, description: z.string().trim().min(1).max(800),
  tags: z.array(z.string().trim().min(1).max(30)).max(12), referencePaths: z.array(z.string().min(1).max(4096)).max(4) }).strict();
export const promptTemplateSchema = z.object({ ...identity, prompt: z.string().trim().min(1).max(1400) }).strict();
export const visualLibrarySchema = z.object({ characters: z.array(characterCardSchema).max(30), templates: z.array(promptTemplateSchema).max(30) }).strict().superRefine((value, context) => {
  const ids = [...value.characters, ...value.templates].map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '角色与模板编号不能重复。' });
});
export const visualContextSchema = z.object({
  characters: z.array(z.object({ id: z.string().uuid(), revision: identity.revision }).strict()).max(6),
  template: z.object({ id: z.string().uuid(), revision: identity.revision }).strict().nullable(),
}).strict();
export type CharacterCard = z.infer<typeof characterCardSchema>;
export type PromptTemplate = z.infer<typeof promptTemplateSchema>;
export type VisualLibrary = z.infer<typeof visualLibrarySchema>;
export const visualLibraryFileSchema = z.object({ format: z.literal('yingxu-visual-library'), version: z.literal(1), library: visualLibrarySchema }).strict();

/** 参考图仅是本地资料，不发给当前仅支持文本提示的图片接口。 */
export function sceneImageInput(project: Pick<Project, 'visualLibrary'>, scene: Pick<Scene, 'prompt' | 'characterIds' | 'promptTemplateId'>) {
  const ids = scene.characterIds ?? [];
  if (!ids.length && !scene.promptTemplateId) return { prompt: scene.prompt.trim() };
  const library = visualLibrarySchema.parse(project.visualLibrary ?? { characters: [], templates: [] });
  if (ids.length > 6 || new Set(ids).size !== ids.length) throw new Error('每镜最多选择 6 个不同角色。');
  const characters = ids.map((id) => {
    const card = library.characters.find((item) => item.id === id);
    if (!card) throw new Error('分镜引用的角色卡不存在，请重新选择。');
    return card;
  });
  const template = scene.promptTemplateId ? library.templates.find((item) => item.id === scene.promptTemplateId) : null;
  if (scene.promptTemplateId && !template) throw new Error('分镜引用的提示词模板不存在，请重新选择。');
  const prompt = [template ? `画风要求：${template.prompt}` : '', ...characters.map((card) => `角色「${card.name}」：${card.description}`), scene.prompt.trim()].filter(Boolean).join('\n\n');
  if (prompt.length > 2000) throw new Error('组合提示词超过 2000 字符，请缩短模板、角色设定或当前提示词。');
  return { prompt, visualContext: { characters: characters.map(({ id, revision }) => ({ id, revision })), template: template ? { id: template.id, revision: template.revision } : null } };
}

export function sceneImageMatches(project: Pick<Project, 'visualLibrary'>, scene: Pick<Scene, 'prompt' | 'characterIds' | 'promptTemplateId'>, image: { prompt: string; visualContext?: z.infer<typeof visualContextSchema> }): boolean {
  try {
    const current = sceneImageInput(project, scene);
    return image.prompt.trim() === current.prompt && JSON.stringify(image.visualContext) === JSON.stringify(current.visualContext);
  } catch { return false; }
}

/** 导入只追加副本，使用新身份，不覆盖项目现有角色或任何分镜选择。 */
export function appendVisualLibrary(current: VisualLibrary | undefined, incoming: VisualLibrary): VisualLibrary {
  const source = visualLibrarySchema.parse(incoming);
  return visualLibrarySchema.parse({
    characters: [...(current?.characters ?? []), ...source.characters.map((card) => ({ ...card, id: crypto.randomUUID(), revision: 1 }))],
    templates: [...(current?.templates ?? []), ...source.templates.map((template) => ({ ...template, id: crypto.randomUUID(), revision: 1 }))],
  });
}
