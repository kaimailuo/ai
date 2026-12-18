import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, '日期必须为 YYYY-MM-DD。');

export const showcaseLedgerEntrySchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  date: dateSchema,
  action: z.enum(['在售', '换品', '下架']).default('在售'),
  workTitle: z.string().trim().max(200).default(''),
  sales: z.number().int().min(0).max(1_000_000_000_000),
  notes: z.string().trim().max(1000),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();

export const showcaseLedgerSchema = z.object({ entries: z.array(showcaseLedgerEntrySchema).max(200).default([]) }).strict();

export type ShowcaseLedgerEntry = z.infer<typeof showcaseLedgerEntrySchema>;
export type ShowcaseLedger = z.infer<typeof showcaseLedgerSchema>;

export function createShowcaseLedgerEntry(input: { name: string; date: string; sales: number; action?: '在售' | '换品' | '下架'; workTitle?: string; notes?: string; id?: string; createdAt?: string }): ShowcaseLedgerEntry {
  const now = new Date().toISOString();
  return showcaseLedgerEntrySchema.parse({
    id: input.id ?? crypto.randomUUID(), name: input.name, date: input.date, action: input.action ?? '在售', workTitle: input.workTitle ?? '', sales: input.sales,
    notes: input.notes ?? '', createdAt: input.createdAt ?? now, updatedAt: now,
  });
}

export function ledgerDelta(entries: readonly ShowcaseLedgerEntry[], entry: ShowcaseLedgerEntry): { delta: number; days: number | null; daily: number | null } {
  const previous = entries.filter((item) => item.id !== entry.id && item.name === entry.name && item.date < entry.date).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!previous) return { delta: entry.sales, days: null, daily: null };
  const days = Math.max(1, Math.round((Date.parse(`${entry.date}T00:00:00Z`) - Date.parse(`${previous.date}T00:00:00Z`)) / 86_400_000));
  const delta = entry.sales - previous.sales;
  return { delta, days, daily: delta / days };
}
