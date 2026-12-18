import { z } from 'zod';

export const skillContentSchema = z.object({
  title: z.string().trim().min(1).max(60),
  markdown: z.string().trim().min(1).max(8000),
}).strict();
export type SkillContent = z.infer<typeof skillContentSchema>;
const customSkill = skillContentSchema.extend({ id: z.string().uuid() });
export type WritingSkill = z.infer<typeof customSkill>;
export const manuscriptSkillsSchema = z.array(customSkill).max(20).refine(
  rows => new Set(rows.map(row => row.id)).size === rows.length, '写作技能编号重复。',
);

export const builtinSkills: readonly WritingSkill[] = [
  { id: 'spoken', title: '口播润色', markdown: '# 口播润色\n保留事实、人名和数字。拆分过长的句子，用便于朗读的短句衔接，删去重复铺垫。' },
  { id: 'continuity', title: '叙事检查', markdown: '# 叙事检查\n按时间、人物动机、因果关系逐处核对。用原文定位疑点，区分确定的矛盾和需要作者确认之处。' },
];
