import { z } from 'zod';

export const bookSearchPlanSchema = z.object({
  source: z.literal('local-plan'),
  query: z.string().trim().min(1).max(800),
  topic: z.string().trim().max(80),
  category: z.string().trim().max(80),
  quickTrack: z.string().trim().max(80).optional(),
  queries: z.array(z.string().trim().min(1).max(80)).min(1).max(8).optional(),
  pages: z.number().int().min(1).max(3),
  sort: z.literal('sales-desc'),
  urls: z.array(z.string().url().max(2048)).min(1).max(24),
  generatedAt: z.string().datetime(),
}).strict();

export type BookSearchPlan = z.infer<typeof bookSearchPlanSchema>;
export const bookSearchQuickTracks = ['故事解说', '小说推文', '知识解说', '人物故事', '健康图书', '传统文化', '绘本故事', '电商带货'] as const;

export function createLocalBookSearchPlan(input: { topic?: string; topics?: string[]; category?: string; quickTrack?: string; pages?: number }): BookSearchPlan {
  const topic = input.topic?.trim() ?? '';
  const quickTrack = input.quickTrack?.trim() ?? '';
  const category = input.category?.trim() ?? '';
  const pages = input.pages ?? 1;
  const rawQueries = [quickTrack, ...(input.topics ?? (topic ? [topic] : []))].map((value) => value.trim()).filter(Boolean);
  const queries = [...new Set(rawQueries)];
  if (!queries.length && !category) throw new Error('至少填写快捷赛道、自定义主题或搜书赛道。');
  if (!Number.isInteger(pages) || pages < 1 || pages > 3) throw new Error('搜书页数只能是 1 至 3 页。');
  const searchQueries = queries.length ? queries : [category];
  const urls = [...new Set(searchQueries.flatMap((item) => Array.from({ length: pages }, (_, index) => {
    const query = [item, category && item !== category ? category : ''].filter(Boolean).join(' ');
    const params = new URLSearchParams({ key: query, sort_type: 'sort_xsl', page_index: String(index + 1) });
    return `https://search.dangdang.com/?${params.toString()}`;
  })))];
  const query = searchQueries.map((item) => [item, category && item !== category ? category : ''].filter(Boolean).join(' ')).join('、');
  return bookSearchPlanSchema.parse({ source: 'local-plan', query, topic: topic || searchQueries[0] || '', category, ...(quickTrack ? { quickTrack } : {}), queries: searchQueries, pages, sort: 'sales-desc', urls, generatedAt: new Date().toISOString() });
}
