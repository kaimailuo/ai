import { z } from 'zod';

export const playgroundModeSchema = z.enum(['text', 'reference', 'plan', 'cover', 'style-transfer']);
export const playgroundJobStatusSchema = z.enum(['queued', 'local-preview', 'cancelled', 'failed']);
export const playgroundStyleSchema = z.enum(['cinematic', 'documentary', 'neon', 'ink', 'sketch', 'gongbi']);
export const playgroundAssetKindSchema = z.enum(['image', 'video']);
export const playgroundAssetSchema = z.object({
  kind: playgroundAssetKindSchema,
  path: z.string().min(1).max(4096),
  createdAt: z.string().datetime(),
  transfer: z.object({ cacheHit: z.boolean(), fallback: z.boolean() }).strict().optional(),
}).strict();
export const playgroundBatchAssetsSchema = z.object({
  jobId: z.string().uuid(),
  assets: z.array(playgroundAssetSchema).max(2),
}).strict();
export const playgroundTaskStateSchema = z.enum(['submitted', 'processing', 'succeeded', 'failed', 'unknown']);
export const playgroundTaskSchema = z.object({
  provider: z.literal('local-fixed'),
  taskId: z.string().min(1).max(200),
  state: playgroundTaskStateSchema,
  pollCount: z.number().int().min(0).max(3),
  queriedAt: z.string().datetime(),
}).strict();
const referencePathsSchema = z.array(z.string().min(1).max(4096)).max(4).default([]);
export const playgroundJobInputSchema = z.array(z.string().min(1).max(4096)).max(3).default([]);
export const playgroundJobSchema = z.object({
  id: z.string().uuid(),
  mode: playgroundModeSchema,
  prompt: z.string().trim().min(1).max(2000),
  style: playgroundStyleSchema.default('cinematic'),
  customStyle: z.string().trim().max(120).default(''),
  styleStrength: z.number().min(0).max(1).default(0.7),
  aspect: z.enum(['portrait', 'landscape']),
  referencePaths: referencePathsSchema,
  sourceSceneId: z.string().max(100).nullable(),
  createdAt: z.string().datetime(),
  status: playgroundJobStatusSchema.default('local-preview'),
  attempt: z.number().int().min(0).max(3).default(0),
  assets: z.array(playgroundAssetSchema).max(2).default([]),
  task: playgroundTaskSchema.optional(),
}).strict().superRefine((job, context) => {
  if (job.mode === 'style-transfer' && job.referencePaths.length !== 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['referencePaths'], message: '风格化转绘必须选择 1 张本地源图。' });
  }
});
export const playgroundJobsSchema = z.array(playgroundJobSchema).max(50);

export type PlaygroundMode = z.infer<typeof playgroundModeSchema>;
export type PlaygroundJob = z.infer<typeof playgroundJobSchema>;
export type PlaygroundJobStatus = z.infer<typeof playgroundJobStatusSchema>;
export type PlaygroundStyle = z.infer<typeof playgroundStyleSchema>;
export type PlaygroundAsset = z.infer<typeof playgroundAssetSchema>;
export type PlaygroundBatchAssets = z.infer<typeof playgroundBatchAssetsSchema>;
export type PlaygroundAssetKind = z.infer<typeof playgroundAssetKindSchema>;
export type PlaygroundTask = z.infer<typeof playgroundTaskSchema>;
export type PlaygroundTaskState = z.infer<typeof playgroundTaskStateSchema>;

/** 只保留最近 50 条本地预览配置，不复制媒体、不触发模型请求。 */
export function appendPlaygroundJob(current: readonly PlaygroundJob[], job: PlaygroundJob): PlaygroundJob[] {
  if (job.referencePaths.length > 3) throw new Error('画图实验室最多保留 3 张本地参考图。');
  const input = playgroundJobInputSchema.parse(job.referencePaths);
  return playgroundJobsSchema.parse([...current, { ...job, referencePaths: input, status: job.status ?? 'local-preview', attempt: job.attempt ?? 0, assets: job.assets ?? [] }].slice(-50));
}

/** 将本地参数加入等待队列；只保存配置，不执行模型或生成文件。 */
export function queuePlaygroundJob(current: readonly PlaygroundJob[], job: PlaygroundJob): PlaygroundJob[] {
  return appendPlaygroundJob(current, { ...job, status: 'queued', attempt: job.attempt ?? 0 });
}

/** 取消等待中的本地配置，保留记录供复用或重试。 */
export function cancelPlaygroundJob(current: readonly PlaygroundJob[], id: string): PlaygroundJob[] {
  return playgroundJobsSchema.parse(current.map((job) => job.id === id && job.status === 'queued' ? { ...job, status: 'cancelled' as const } : job));
}

/** 重新排队一条已取消或失败的本地配置，最多保留三次尝试记录。 */
export function retryPlaygroundJob(current: readonly PlaygroundJob[], id: string): PlaygroundJob[] {
  return playgroundJobsSchema.parse(current.map((job) => {
    if (job.id !== id || (job.status !== 'cancelled' && job.status !== 'failed')) return job;
    if (job.attempt >= 3) throw new Error('本地绘图配置最多重试 3 次。');
    return { ...job, status: 'queued' as const, attempt: job.attempt + 1 };
  }));
}

/** 将明确生成的本地固定预览登记到对应实验室记录；同一记录每种产物最多一份。 */
export function attachPlaygroundAsset(current: readonly PlaygroundJob[], id: string, asset: PlaygroundAsset): PlaygroundJob[] {
  const parsed = playgroundAssetSchema.parse(asset);
  let found = false;
  const next = current.map((job) => {
    if (job.id !== id) return job;
    found = true;
    const assets = [...(job.assets ?? []).filter((item) => item.kind !== parsed.kind), parsed].sort((left, right) => left.kind.localeCompare(right.kind));
    return playgroundJobSchema.parse({ ...job, assets });
  });
  if (!found) throw new Error('找不到要登记本地产物的画图实验记录。');
  return playgroundJobsSchema.parse(next);
}

/** 查询一条固定本地任务状态，用确定性轮询模拟源应用的状态卡片，不连接远端服务。 */
export function queryPlaygroundTask(current: readonly PlaygroundJob[], id: string, queriedAt = new Date().toISOString()): PlaygroundJob[] {
  let found = false;
  const next = current.map((job) => {
    if (job.id !== id) return job;
    found = true;
    const existing = job.task;
    const terminal = existing?.state === 'succeeded' || existing?.state === 'failed';
    const pollCount = Math.min((existing?.pollCount ?? 0) + 1, 3);
    const task: PlaygroundTask = existing && terminal
      ? { ...existing, queriedAt }
      : {
        provider: 'local-fixed',
        taskId: existing?.taskId ?? `local-fixed-${job.id.slice(0, 8)}`,
        state: pollCount >= 2 ? 'succeeded' : 'processing',
        pollCount,
        queriedAt,
      };
    return playgroundJobSchema.parse({ ...job, task });
  });
  if (!found) throw new Error('找不到要查询的画图实验任务。');
  return playgroundJobsSchema.parse(next);
}
