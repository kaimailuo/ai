import { z } from 'zod';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
/** 仅本地恢复核对：不存 Key、地址或请求正文，不代表供应商幂等性。 */
export const generationParametersSchema = z.object({
  version: z.literal(1), adapter: z.enum(['openai-compatible-v1-20261203', 'openai-chat-v2', 'anthropic-messages-v2']),
  kind: z.enum(['test', 'manuscript', 'rewrite', 'review', 'storyboard', 'image', 'speech']),
  settingsSha256: digest, requestSha256: digest,
  items: z.array(z.object({ sceneId: z.string().min(1).max(100), inputSha256: digest }).strict()).max(100),
}).strict();
export type GenerationParameters = z.infer<typeof generationParametersSchema>;
