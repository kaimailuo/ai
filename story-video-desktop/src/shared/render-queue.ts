import { z } from 'zod';

export const queueAdmissionSchema = z.object({
  maximum: z.union([z.literal(1), z.literal(2)]), effective: z.union([z.literal(1), z.literal(2)]),
  checkedAt: z.string().datetime(),
  reasons: z.array(z.enum(['selected-serial', 'single-item', 'cpu', 'memory', 'disk', 'probe-failed', 'sufficient', 'unreported'])).min(1).max(3),
  resources: z.object({ cpuCount: z.number().int().positive(), freeMemoryMiB: z.number().int().nonnegative(), freeDiskMiB: z.number().int().nonnegative(), requiredDiskMiB: z.number().int().nonnegative() }).strict().optional(),
}).strict();
export type QueueAdmission = z.infer<typeof queueAdmissionSchema>;
export const queueAdmissionReasonLabels: Record<QueueAdmission['reasons'][number], string> = {
  'selected-serial': '明确选择串行', 'single-item': '本批仅一个等待项', cpu: '可用 CPU 少于 4 核', memory: '可用内存少于 2048 MiB', disk: '磁盘低于两项目合计预算', 'probe-failed': '资源探测不可用', sufficient: '两项资源门槛通过', unreported: '旧适配器未提供具体依据',
};

export const renderQueueItemSchema = z.object({
  id: z.string().uuid(), title: z.string().min(1).max(100),
  mode: z.enum(['manual', 'production']).default('manual'),
  reuseCache: z.boolean().default(false),
  priority: z.number().int().min(0).max(2).default(1),
  scheduledAt: z.string().datetime().nullable().default(null),
  cache: z.object({ reused: z.number().int().nonnegative(), saved: z.number().int().nonnegative(), unavailable: z.number().int().nonnegative() }).optional(),
  admission: queueAdmissionSchema.optional(),
  state: z.enum(['queued', 'running', 'done', 'cancelled', 'failed', 'interrupted']),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  percent: z.number().int().min(0).max(100),
  message: z.string().max(1000),
}).strict();
export type RenderQueueItem = z.infer<typeof renderQueueItemSchema>;
export const queueOutputSchema = z.object({
  resolution: z.enum(['720p', '1080p']), aspect: z.enum(['portrait', 'landscape']),
  captions: z.boolean(), reuseCache: z.boolean(),
}).strict();
export type QueueOutput = z.infer<typeof queueOutputSchema>;
export type QueueSummary = RenderQueueItem & { output: QueueOutput };
export interface RenderQueueOverview { items: QueueSummary[]; running: boolean; concurrency: 1 | 2; lock: 'free' | 'alive' | 'abandoned' | 'unknown' }
