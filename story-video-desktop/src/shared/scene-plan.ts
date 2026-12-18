import { z } from 'zod';
import type { Project, Scene } from './project';

const scenePlanItemSchema = z.object({
  id: z.string().min(1).max(100).optional(),
  text: z.string().max(180),
  prompt: z.string().max(2000).optional(),
  description: z.string().max(2000).default(''),
  duration: z.number().min(1).max(60).default(5),
  motion: z.enum(['still', 'zoom']).default('zoom'),
  speaker: z.enum(['host', 'guest']).optional(),
}).strict();

export const scenePlanSchema = z.object({
  format: z.literal('yingxu-scene-plan'),
  version: z.literal(1),
  title: z.string().trim().min(1).max(100),
  script: z.string().max(30000).default(''),
  scenes: z.array(scenePlanItemSchema).min(1).max(100),
}).strict().superRefine((value, context) => {
  const ids = value.scenes.map((scene) => scene.id).filter((id): id is string => Boolean(id));
  if (new Set(ids).size !== ids.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ['scenes'], message: '协作 JSON 中的分镜编号不能重复。' });
});

const sentenceTemplate = z.array(z.object({
  id: z.number().finite(),
  cap: z.string().max(180).refine(value => !!value.trim(), '分句文案 cap 不能为空。'),
  desc_prompt: z.string().max(2000),
})).min(1).max(100).refine(items => new Set(items.map(item => item.id)).size === items.length, '分句编号 id 不能重复。');
const sentences = sentenceTemplate.refine(items => items.every(item => item.desc_prompt.trim()), '请补齐每条绘图提示词 desc_prompt 后再导入。');
export type ScenePlan = z.infer<typeof scenePlanSchema>;
type SentenceFile = z.infer<typeof sentences>;
export type ScenePlanFile = ScenePlan | SentenceFile;
export function parseScenePlanFile(value: unknown, mode: 'import' | 'export' = 'import'): ScenePlanFile {
  if (!Array.isArray(value)) return scenePlanSchema.parse(value);
  return (mode === 'export' ? sentenceTemplate : sentences).parse(value);
}

export function numberScenes(scenes: readonly Scene[], start = 1) {
  const used = new Set(scenes.map(scene => scene.collaborationId));
  let next = start;
  return scenes.map(scene => {
    while (used.has(next)) next++;
    return { ...scene, collaborationId: scene.collaborationId ?? next++ };
  });
}

/** 普通删镜保留已发放编号的上界，避免外部旧文件与补入的新镜头意外配对。 */
export function deleteNumberedScene(project: Project, index: number) {
  const scenes = numberScenes(project.scenes);
  if (scenes.length <= 1 || !scenes[index]) throw new Error('至少保留一个分镜。');
  const nextCollaborationId = Math.max(project.nextCollaborationId ?? 1, ...scenes.map(({ collaborationId }) =>
    Number.isSafeInteger(collaborationId) && collaborationId < Number.MAX_SAFE_INTEGER - 1000 ? collaborationId + 1 : 1));
  return { nextCollaborationId, scenes: scenes.filter((_, i) => i !== index) };
}

export function insertNumberedScene(project: Project, scene: Scene, index = project.scenes.length) {
  const scenes: Scene[] = numberScenes(project.scenes);
  scenes.splice(index, 0, { ...scene, collaborationId: undefined });
  return numberScenes(scenes, project.nextCollaborationId);
}

export function sentenceFile(scenes: readonly Scene[]) {
  return sentenceTemplate.parse(numberScenes(scenes).map(scene => ({ id: scene.collaborationId, cap: scene.text, desc_prompt: scene.prompt })));
}

export function displayPlan(file: ScenePlanFile): ScenePlan {
  if (!Array.isArray(file)) return scenePlanSchema.parse(file);
  return scenePlanSchema.parse({ format: 'yingxu-scene-plan', version: 1, title: '分句／提示词',
    scenes: sentences.parse(file).map(item => ({ id: String(item.id), text: item.cap, prompt: item.desc_prompt })) });
}
export type ScenePlanApplyMode = 'replace' | 'prompts';
export type ScenePlanPromptMatchMode = 'id' | 'index';

export function parseScenePlanText(raw: string): ScenePlanFile {
  if (new TextEncoder().encode(raw).length > 4 * 1024 * 1024) throw new Error('分镜协作 JSON 超过 4 MiB。');
  try {
    return parseScenePlanFile(JSON.parse(raw.replace(/^\uFEFF/u, '')));
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new Error('分镜协作 JSON 不是有效的 JSON 文本。');
    if (cause instanceof z.ZodError) throw new Error(`分镜协作 JSON 校验失败：${cause.issues[0]?.message ?? '格式不符合要求。'}`);
    throw cause;
  }
}

/** 编辑时标题等字段允许暂时为空。文件交换时再做严格校验。 */
export function scenePlanDraft(project: Pick<Project, 'title' | 'script' | 'scenes'>): ScenePlan {
  return {
    format: 'yingxu-scene-plan', version: 1, title: project.title, script: project.script,
    scenes: project.scenes.map(({ id, text, prompt, description, duration, motion, speaker }) => ({ id, text, prompt, description, duration, motion, speaker })),
  };
}

export function scenePlanFromProject(project: Pick<Project, 'title' | 'script' | 'scenes'>): ScenePlan {
  return scenePlanSchema.parse(scenePlanDraft(project));
}

export function scenePlanText(project: Pick<Project, 'title' | 'script' | 'scenes'>): string {
  return JSON.stringify(scenePlanFromProject(project), null, 2);
}

/** 导入分句时生成新身份并清理所有本地媒体／候选／审核关联，避免误指向旧文件。 */
export function scenesFromPlan(plan: ScenePlanFile): Scene[] {
  const parsed = displayPlan(plan);
  return parsed.scenes.map((item, index) => ({
    ...(Array.isArray(plan) && { collaborationId: plan[index].id }),
    id: crypto.randomUUID(), text: item.text, prompt: item.prompt ?? '', description: item.description,
    imagePath: null, duration: item.duration, motion: item.motion, speaker: item.speaker,
  }));
}

/** 预览和采用共用同一份配对。缺省提示词表示跳过，显式空字符串表示清空。 */
export function previewScenePrompts(current: readonly Scene[], plan: ScenePlanFile) {
  const incoming = displayPlan(plan).scenes;
  const numbered = Array.isArray(plan) ? numberScenes(current) : null;
  const keys = current.map((scene, index) => numbered ? String(numbered[index].collaborationId) : scene.id);
  const byId = new Map(incoming.filter(item => item.id).map(item => [item.id, item]));
  const sameCount = current.length === incoming.length;
  const byNumber = sameCount && byId.size === current.length && keys.every(key => byId.has(key));
  const mode: ScenePlanPromptMatchMode = byNumber ? 'id' : 'index';
  const rows = current.map((scene, index) => {
    const item = byNumber || numbered ? byId.get(keys[index]) : incoming[index];
    const prompt = (numbered ? item?.prompt?.trim() : item?.prompt) ?? scene.prompt;
    return { scene, index, item, prompt, changed: prompt !== scene.prompt,
      idMismatch: byId.size > 0 && item?.id !== keys[index],
      textMismatch: !!item && item.text.trim() !== scene.text.trim() };
  });
  return { mode, sameCount, rows, canOverwrite: numbered ? byNumber : sameCount };
}

export function mergeSentences(current: readonly Scene[], file: SentenceFile): Scene[] {
  const { canOverwrite, rows } = previewScenePrompts(current, file);
  if (!canOverwrite) throw new Error('分句数量或编号不同，只能整体替换。');
  return numberScenes(current).map((scene, index) => ({ ...scene, text: rows[index].item!.text, prompt: rows[index].item!.prompt! }));
}

export function overwriteScenePrompts(current: readonly Scene[], plan: ScenePlanFile, selected?: ReadonlySet<string>): Scene[] {
  const { sameCount, rows, canOverwrite } = previewScenePrompts(current, plan);
  if (!sameCount) throw new Error('覆盖提示词要求分镜数量一致。');
  if (!canOverwrite) throw new Error('分句编号不同，只能整体替换。');
  const scenes = Array.isArray(plan) ? numberScenes(current) : current;
  return rows.map(({ scene, prompt, changed }, index) => changed && (!selected || selected.has(scene.id)) ? { ...scenes[index], prompt } : scenes[index]);
}

export function scenePlanPromptMatchMode(current: readonly Scene[], plan: ScenePlanFile): ScenePlanPromptMatchMode {
  return previewScenePrompts(current, plan).mode;
}

export function scenePlanPromptMismatches(current: readonly Scene[], plan: ScenePlanFile): number[] {
  return previewScenePrompts(current, plan).rows.filter(row => row.textMismatch).map(row => row.index);
}

export function scenePlanScript(plan: ScenePlanFile): string {
  const parsed = displayPlan(plan);
  return parsed.script.trim() || parsed.scenes.map((scene) => scene.text).filter(Boolean).join('\n');
}
