import { z } from 'zod';

export const fileCliCommandSchema = z.enum(['schema', 'presets', 'status', 'split_script']);
export type FileCliCommand = z.infer<typeof fileCliCommandSchema>;

export const fileCliRequestSchema = z.object({
  id: z.string().uuid(),
  command: fileCliCommandSchema,
  script: z.string().max(30000).optional(),
}).strict().superRefine((value, context) => {
  if (value.command === 'split_script' && !value.script?.trim()) context.addIssue({ code: z.ZodIssueCode.custom, path: ['script'], message: 'split_script 需要非空 script。' });
  if (value.command !== 'split_script' && value.script !== undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ['script'], message: '此命令不接受 script。' });
});
export type FileCliRequest = z.infer<typeof fileCliRequestSchema>;

export const fileCliTaskSchema = z.object({
  id: z.string().uuid(), command: fileCliCommandSchema,
  state: z.enum(['running', 'done', 'failed']),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  error: z.string().max(2000).optional(),
}).strict();
export type FileCliTask = z.infer<typeof fileCliTaskSchema>;

export const fileCliResultSchema = z.object({
  id: z.string().uuid(), command: fileCliCommandSchema,
  ok: z.boolean(), createdAt: z.string().datetime(), finishedAt: z.string().datetime(),
  result: z.unknown().optional(), error: z.string().max(2000).optional(),
}).strict();
export type FileCliResult = z.infer<typeof fileCliResultSchema>;

export const fileCliStatusSchema = z.object({
  root: z.string().min(1), inbox: z.string().min(1), results: z.string().min(1), tasks: z.string().min(1),
  processed: z.string().min(1), enabled: z.boolean(), intervalMs: z.number().int().positive(),
  pending: z.number().int().nonnegative(), resultCount: z.number().int().nonnegative(), taskCount: z.number().int().nonnegative(),
}).strict();
export type FileCliStatus = z.infer<typeof fileCliStatusSchema>;

export const fileCliSchemaDocument = {
  format: 'yingxu-file-cli', version: 1,
  commands: {
    schema: '返回本文件式 CLI 格式。',
    presets: '返回本地类别和执行模式。',
    status: '返回 inbox、results、tasks 的只读状态。',
    split_script: '使用本地规则拆分文案，不调用模型。',
  },
  request: { id: 'UUID', command: ['schema', 'presets', 'status', 'split_script'], script: 'split_script 必填，最多 30000 字符。' },
} as const;

export const fileCliPresets = {
  categories: ['story', 'novel', 'knowledge', 'character', 'health', 'culture', 'picture_book', 'ecommerce', 'inspiration', 'folk', 'general'],
  executionModes: ['auto', 'semi_auto', 'direct'],
} as const;
