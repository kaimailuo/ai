import { z } from 'zod';

const suggestionText = z.string().trim().max(180);

export const brandingSuggestionSchema = z.object({
  title: z.string().trim().min(1).max(100),
  subtitle: suggestionText,
}).strict();

export const brandingSuggestionSetSchema = z.object({
  source: z.literal('local-fixed'),
  basedOn: z.object({ title: z.string().trim().min(1).max(100), script: z.string().max(30_000) }).strict(),
  suggestions: z.array(brandingSuggestionSchema).min(1).max(3),
  generatedAt: z.string().datetime(),
}).strict();

export type BrandingSuggestion = z.infer<typeof brandingSuggestionSchema>;
export type BrandingSuggestionSet = z.infer<typeof brandingSuggestionSetSchema>;

function firstLine(script: string): string {
  return script.split(/\r?\n/u).map((line) => line.trim()).find(Boolean) ?? '';
}

function clip(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('').trim();
}

/** 生成不联网的固定标题／副标题候选，仅用于本地预览和用户手工采用。 */
export function createLocalBrandingSuggestions(input: { title: string; script?: string }): BrandingSuggestionSet {
  const title = input.title.trim();
  const script = input.script?.trim() ?? '';
  const line = clip(firstLine(script), 54);
  const subtitle = line || '把故事讲成一支视频。';
  return brandingSuggestionSetSchema.parse({
    source: 'local-fixed',
    basedOn: { title, script },
    suggestions: [
      { title, subtitle },
      { title: `${title}｜一段故事`, subtitle: '从细节、人物与转折开始。' },
      { title: `${title}｜本地封面预览`, subtitle: '先预览，再确认应用到封面。' },
    ],
    generatedAt: new Date().toISOString(),
  });
}
