import { z } from 'zod';

const analysisText = z.string().trim().min(1).max(240);

export const bookAnalysisSchema = z.object({
  source: z.literal('local-fixed'),
  basedOn: z.object({
    title: z.string().trim().min(1).max(200),
    author: z.string().trim().max(120),
    category: z.string().trim().max(80),
    notes: z.string().trim().max(1000),
  }).strict(),
  sellingPoints: z.array(analysisText).min(1).max(5),
  stars: z.number().int().min(1).max(5),
  platformFit: analysisText,
  audience: analysisText,
  keywords: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  generatedAt: z.string().datetime(),
}).strict();

export type BookAnalysis = z.infer<typeof bookAnalysisSchema>;

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

/**
 * 生成不联网的固定分析候选。所有结论都来自用户填写的书目字段，不能当作评论、销量或平台事实。
 */
export function createLocalBookAnalysis(input: { title: string; author?: string; category?: string; notes?: string }): BookAnalysis {
  const title = input.title.trim();
  const author = input.author?.trim() ?? '';
  const category = input.category?.trim() ?? '';
  const notes = input.notes?.trim() ?? '';
  const subject = category || '故事内容';
  const keywords = unique([title, category, ...title.split(/[：:，,、\s]+/u), ...category.split(/[：:，,、\s]+/u)]).slice(0, 20);
  const score = Math.min(5, Math.max(1, 3 + ((title.length + subject.length) % 3)));
  return bookAnalysisSchema.parse({
    source: 'local-fixed',
    basedOn: { title, author, category, notes },
    sellingPoints: [
      `可围绕“${subject}”拆分连续短视频钩子。`,
      '可从人物冲突、场景细节和结果反转中提炼文案。',
      notes ? '已把当前备注作为人工复核提示保留。' : '建议先补充人工备注，再进行选题复核。',
    ],
    stars: score,
    platformFit: category ? `适合先以“${category}”主题做本地选题测试。` : '尚未填写赛道，暂不判断平台适配。',
    audience: author ? `可先面向关注“${subject}”及作者“${author}”的读者做人工验证。` : `可先面向关注“${subject}”的读者做人工验证。`,
    keywords: keywords.length ? keywords : [title],
    generatedAt: new Date().toISOString(),
  });
}
