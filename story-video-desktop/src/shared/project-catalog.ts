import { z } from 'zod';

export const catalogEntrySchema = z.object({ id: z.string().uuid(), path: z.string().min(1).max(4096), title: z.string().trim().min(1).max(100),
  category: z.enum(['story', 'novel', 'knowledge']), lastUsedAt: z.string().datetime(), archived: z.boolean() }).strict();
export const projectCatalogSchema = z.object({ version: z.literal(1), entries: z.array(catalogEntrySchema).max(500) }).strict().superRefine((catalog, context) => {
  if (new Set(catalog.entries.map((entry) => entry.id)).size !== catalog.entries.length || new Set(catalog.entries.map((entry) => entry.path)).size !== catalog.entries.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '项目目录身份或路径重复。' });
});
export type CatalogEntry = z.infer<typeof catalogEntrySchema>;
export interface CatalogOverview { entries: CatalogEntry[]; warnings: string[] }
