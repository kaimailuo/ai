import { z } from 'zod';

export const publishMetaSchema = z.object({
  description: z.string().max(1000).default(''),
  topics: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
  seedComment: z.string().max(300).default(''),
}).strict();

export type PublishMeta = z.infer<typeof publishMetaSchema>;

export const defaultPublishMeta: PublishMeta = { description: '', topics: [], seedComment: '' };

/** 将界面中的逗号／换行话题转换为稳定、去重且有上限的本地值。 */
export function parsePublishTopics(value: string): string[] {
  const topics = value.split(/[\s,，、;；]+/u).map((item) => item.trim()).filter(Boolean);
  return [...new Set(topics)].slice(0, 20).map((item) => item.slice(0, 50));
}

export function publishTopicsText(value: readonly string[]): string {
  return value.join('、');
}
