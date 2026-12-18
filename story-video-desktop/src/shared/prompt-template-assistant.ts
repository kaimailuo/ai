import { z } from 'zod';
import { promptTemplateSchema, type PromptTemplate } from './visual-library';

/**
 * SB-106 的本机固定响应入口。
 * 这里只生成可编辑的提示词模板候选，不访问模型、网络、密钥或项目媒体。
 */
export const promptTemplateAssistantRequestSchema = z.object({
  instruction: z.string().trim().min(1, '请先描述想要的模板。').max(1200),
  attempt: z.number().int().min(0).max(1).default(0),
}).strict();
export type PromptTemplateAssistantRequest = z.infer<typeof promptTemplateAssistantRequestSchema>;

export const promptTemplateAssistantCandidateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(1400),
  attempt: z.number().int().min(0).max(1),
  source: z.literal('local-fixed'),
}).strict();
export type PromptTemplateAssistantCandidate = z.infer<typeof promptTemplateAssistantCandidateSchema>;

function candidateName(instruction: string, attempt: number): string {
  const firstLine = instruction.split(/\r?\n/u).map((line) => line.trim()).find(Boolean) ?? '本地画面模板';
  const compact = firstLine.replace(/[，。！？；:：]+$/u, '').slice(0, 28);
  return (compact || '本地画面模板') + (attempt ? ' · 重试' : '');
}

/** 生成结构化候选；attempt=1 是用户明确触发的唯一重试。 */
export function generatePromptTemplateAssistantCandidate(raw: PromptTemplateAssistantRequest | string, attempt?: number): PromptTemplateAssistantCandidate {
  const request = typeof raw === 'string'
    ? promptTemplateAssistantRequestSchema.parse({ instruction: raw, attempt: attempt ?? 0 })
    : promptTemplateAssistantRequestSchema.parse({ ...raw, ...(attempt === undefined ? {} : { attempt }) });
  const instruction = request.instruction.trim();
  const suffix = request.attempt === 1 ? '\n\n本地重试补充：保持主体和镜头连续性，避免添加未提供的角色、地点或品牌。' : '';
  const candidate = {
    name: candidateName(instruction, request.attempt),
    prompt: '统一画面风格与视觉叙事，优先保留用户描述中的主体、时代、地点、光线和构图；为每个分镜提供可执行的画面细节，保持角色外观与色彩连续。\n用户要求：' + instruction + suffix,
    attempt: request.attempt,
    source: 'local-fixed' as const,
  };
  return promptTemplateAssistantCandidateSchema.parse(candidate);
}

/** 将候选校验为可手工编辑的项目提示词模板，不负责写入项目。 */
export function validatePromptTemplateAssistantCandidate(candidate: PromptTemplateAssistantCandidate): Pick<PromptTemplate, 'name' | 'prompt'> {
  const parsed = promptTemplateAssistantCandidateSchema.parse(candidate);
  return promptTemplateSchema.pick({ name: true, prompt: true }).parse({ name: parsed.name, prompt: parsed.prompt });
}
