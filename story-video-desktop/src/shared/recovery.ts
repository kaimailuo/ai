import { z } from 'zod';
import { projectSchema } from './project';
import { imageVersionSchema, type ImageCandidate } from './images';
import { speechClipSchema, type SpeechClip } from './speech';
import { productionExportContextSchema, productionOutputSnapshot } from './production';
import { generationParametersSchema } from './generation-parameters';

export const draftInputSchema = z.object({
  id: z.string().uuid(), revision: z.number().int().positive(),
  sourceFilePath: z.string().max(4096).nullable(), project: projectSchema,
});
export const draftSchema = draftInputSchema.extend({ updatedAt: z.string().datetime(), dismissed: z.boolean() });
export type DraftInput = z.infer<typeof draftInputSchema>;
export type RecoveryDraft = z.infer<typeof draftSchema>;
export type DraftSummary = Omit<RecoveryDraft, 'project'> & { title: string; sceneCount: number; excerpt: string; repair?: { digest: string; count: number } };
export const artifactSchema = z.object({
  id: z.string().uuid(), kind: z.enum(['image', 'speech', 'text', 'mp4', 'srt', 'ass']),
  path: z.string().min(1).max(4096), sceneId: z.string().max(100).nullable(),
  bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  image: imageVersionSchema.optional(), speech: speechClipSchema.optional(),
});
export type TaskArtifact = z.infer<typeof artifactSchema>;
export const taskPhaseSchema = z.enum(['requesting', 'downloading', 'validating', 'rendering', 'assembling', 'writing', 'finished', 'interrupted']);
export type TaskPhase = z.infer<typeof taskPhaseSchema>;
export const taskEventSchema = z.object({
  sequence: z.number().int().positive(), at: z.string().datetime(),
  type: z.enum(['started', 'phase', 'item', 'finished', 'interrupted']), phase: taskPhaseSchema,
  processed: z.number().int().min(0).max(100), succeeded: z.number().int().min(0).max(100), failed: z.number().int().min(0).max(100),
  artifactId: z.string().uuid().optional(),
});
export type TaskEvent = z.infer<typeof taskEventSchema>;
export const taskUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative().safe().optional(), completionTokens: z.number().int().nonnegative().safe().optional(), totalTokens: z.number().int().nonnegative().safe().optional(),
  generatedImages: z.number().int().min(0).max(100).optional(), speechSeconds: z.number().finite().min(0).max(6000).optional(),
});
export type TaskUsage = z.infer<typeof taskUsageSchema>;
export const taskSchema = z.object({
  id: z.string().uuid(), sessionId: z.string().uuid(), ownerPid: z.number().int().positive(),
  workspaceId: z.string().uuid().nullable(), kind: z.enum(['test', 'manuscript', 'rewrite', 'review', 'storyboard', 'image', 'speech', 'mp4', 'srt', 'ass']),
  state: z.enum(['running', 'done', 'partial', 'cancelled', 'failed', 'interrupted']),
  phase: taskPhaseSchema,
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  total: z.number().int().min(1).max(100), processed: z.number().int().min(0).max(100),
  succeeded: z.number().int().min(0).max(100), failed: z.number().int().min(0).max(100),
  artifacts: z.array(artifactSchema).max(100),
  exportContext: productionExportContextSchema.optional(),
  requestId: z.string().uuid().optional(),
  events: z.array(taskEventSchema).max(1200).optional(),
  usage: taskUsageSchema.optional(),
  parameters: generationParametersSchema.optional(),
});
export type RecoveryTask = z.infer<typeof taskSchema>;
/** 历史产物不能替当前编辑背书；内容匹配也不是文件核验。 */
export function exportRecoveryMessage(task: RecoveryTask, project: z.infer<typeof projectSchema>, workspaceId: string): string {
  if (!task.exportContext) return '旧任务未记录输出依赖，无法判断是否对应当前编辑；请单独核验文件。';
  if (task.workspaceId !== workspaceId) return '其他工作区的历史导出；不会将当前项目标为完成。';
  const same = task.exportContext.snapshot === productionOutputSnapshot(project);
  const mode = task.exportContext.mode === 'manual' ? '手动导出（未证明制作审核完成）' : '制作流程导出';
  return `${mode}；${same ? '输出依赖与当前编辑一致，但仍需核验产物。' : '当前输出依赖已改变，历史成片不代表当前编辑。'}${task.state === 'done' ? '' : '未确认完整成功；不会自动重发或续渲染。'}`;
}
export interface RecoveryOverview { drafts: DraftSummary[]; tasks: RecoveryTask[]; warnings: string[] }
export interface ArtifactCheck { valid: boolean; message: string }
export type PreparedArtifact = { kind: 'image'; candidate: ImageCandidate } | { kind: 'speech'; clip: SpeechClip; preview: string };
