import { z } from 'zod';
import { categorySchema } from './categories';

export const catalogEntrySchema = z.object({ id: z.string().uuid(), path: z.string().min(1).max(4096), title: z.string().trim().min(1).max(100),
  category: categorySchema, lastUsedAt: z.string().datetime(), archived: z.boolean() }).strict();
export const projectCatalogSchema = z.object({ version: z.literal(1), entries: z.array(catalogEntrySchema).max(500) }).strict().superRefine((catalog, context) => {
  if (new Set(catalog.entries.map((entry) => entry.id)).size !== catalog.entries.length || new Set(catalog.entries.map((entry) => entry.path)).size !== catalog.entries.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '项目目录身份或路径重复。' });
});
export type CatalogEntry = z.infer<typeof catalogEntrySchema>;
export interface CatalogOverview { entries: CatalogEntry[]; warnings: string[] }

export const catalogScanEntrySchema = z.object({
  path: z.string().min(1).max(4096),
  status: z.enum(['unregistered', 'registered', 'invalid']),
  title: z.string().trim().min(1).max(100).nullable(),
  category: categorySchema.nullable(),
  reason: z.string().max(500).nullable(),
}).strict();
export type CatalogScanEntry = z.infer<typeof catalogScanEntrySchema>;
export const catalogScanResultSchema = z.object({
  root: z.string().min(1).max(4096),
  entries: z.array(catalogScanEntrySchema).max(1000),
  scannedFiles: z.number().int().nonnegative(),
  skippedFiles: z.number().int().nonnegative(),
  truncated: z.boolean(),
  warnings: z.array(z.string().max(500)).max(20),
}).strict();
export type CatalogScanResult = z.infer<typeof catalogScanResultSchema>;
