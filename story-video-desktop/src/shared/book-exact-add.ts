import { z } from 'zod';

export const bookExactAddPlanSchema = z.object({
  source: z.literal('local-exact'),
  title: z.string().trim().min(1).max(200),
  mobileUrl: z.string().url().max(2000).nullable(),
  desktopUrl: z.string().url().max(2000).nullable(),
  preferredUrl: z.enum(['mobile', 'desktop']),
  generatedAt: z.string().datetime(),
}).strict();

export type BookExactAddPlan = z.infer<typeof bookExactAddPlanSchema>;

export function createLocalBookExactAddPlan(input: { title?: string; mobileUrl?: string; desktopUrl?: string }): BookExactAddPlan {
  const title = input.title?.trim() ?? '';
  const mobileUrl = input.mobileUrl?.trim() || null;
  const desktopUrl = input.desktopUrl?.trim() || null;
  if (!title) throw new Error('精准添加必须填写具体书名。');
  if (!mobileUrl && !desktopUrl) throw new Error('精准添加至少填写移动端商品页或电脑版回退链接。');
  return bookExactAddPlanSchema.parse({
    source: 'local-exact', title, mobileUrl, desktopUrl,
    preferredUrl: mobileUrl ? 'mobile' : 'desktop', generatedAt: new Date().toISOString(),
  });
}
