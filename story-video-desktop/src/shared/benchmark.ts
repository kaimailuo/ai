import { z } from 'zod';

const keywordSchema = z.string().trim().min(1).max(80);

export const benchmarkDraftSchema = z.object({
  id: z.string().uuid(),
  query: z.string().trim().min(1).max(200),
  keywords: z.array(keywordSchema).min(1).max(20),
  sourceBookId: z.string().uuid().nullable(),
  sourceBookTitle: z.string().trim().max(200),
  notes: z.string().trim().max(1000),
  createdAt: z.string().datetime(),
}).strict();

export const benchmarkWorkspaceSchema = z.object({
  drafts: z.array(benchmarkDraftSchema).max(30).default([]),
}).strict();

export type BenchmarkDraft = z.infer<typeof benchmarkDraftSchema>;
export type BenchmarkWorkspace = z.infer<typeof benchmarkWorkspaceSchema>;

/** 将用户输入拆成可回显的关键词；不调用网络，也不猜测外部热度。 */
export function splitBenchmarkKeywords(input: string): string[] {
  const values = input.split(/[\n,，、;；|]+/u).map((value) => value.trim()).filter(Boolean);
  const unique = [...new Set(values)];
  if (!unique.length) throw new Error('请先填写至少一个对标关键词。');
  if (unique.length > 20) throw new Error('一次最多保存 20 个对标关键词。');
  return unique;
}

export function createBenchmarkDraft(input: {
  query: string;
  sourceBookId?: string | null;
  sourceBookTitle?: string;
  notes?: string;
}): BenchmarkDraft {
  const query = input.query.trim();
  return benchmarkDraftSchema.parse({
    id: crypto.randomUUID(),
    query,
    keywords: splitBenchmarkKeywords(query),
    sourceBookId: input.sourceBookId ?? null,
    sourceBookTitle: input.sourceBookTitle ?? '',
    notes: input.notes ?? '',
    createdAt: new Date().toISOString(),
  });
}
