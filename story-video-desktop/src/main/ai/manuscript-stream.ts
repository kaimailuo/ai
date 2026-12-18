import { z } from 'zod';
import type { AIProtocol, AIUsage } from '../../shared/ai';

const tokenCount = z.number().int().nonnegative().safe().optional();
const openaiChunk = z.object({
  choices: z.array(z.object({
    delta: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }),
    finish_reason: z.string().nullish(),
  })).max(1),
  usage: z.object({ prompt_tokens: tokenCount, completion_tokens: tokenCount, total_tokens: tokenCount }).nullish(),
});
const anthropicChunk = z.object({
  type: z.string(), message: z.object({ usage: z.object({ input_tokens: tokenCount }).optional() }).optional(),
  delta: z.object({ type: z.string().optional(), text: z.string().optional(), stop_reason: z.string().nullish() }).optional(),
  usage: z.object({ output_tokens: tokenCount }).optional(),
});

/** 只转交可见正文。缺失协议结束事件或提前截断均不能形成可落稿的回复。 */
export async function readManuscriptStream(response: Response, protocol: AIProtocol, onDelta?: (text: string) => void) {
  if (!response.body) throw new Error('空响应');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, buffer = '', content = '', stop = false, done = false;
  let usage: AIUsage | undefined;
  function append(text?: string | null) {
    if (!text) return;
    if (stop || content.length + text.length > 30000) throw new Error('正文无效或过长');
    content += text;
    onDelta?.(text);
  }
  function consume(frame: string) {
    const data = frame.split(/\r?\n/u).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (!data) return;
    if (protocol === 'openai') {
      if (data === '[DONE]') { done = true; return; }
      const { choices, usage: tokens } = openaiChunk.parse(JSON.parse(data));
      if (tokens) usage = { promptTokens: tokens.prompt_tokens, completionTokens: tokens.completion_tokens, totalTokens: tokens.total_tokens };
      const choice = choices[0];
      if (choice?.delta.refusal) throw new Error('服务拒绝');
      append(choice?.delta.content);
      if (choice?.finish_reason) {
        if (choice.finish_reason !== 'stop') throw new Error('非正常结束');
        stop = true;
      }
    } else {
      const chunk = anthropicChunk.parse(JSON.parse(data));
      if (chunk.type === 'error') throw new Error('服务异常');
      if (chunk.type === 'message_start' && chunk.message?.usage) usage = { promptTokens: chunk.message.usage.input_tokens };
      if (chunk.type === 'content_block_delta' && chunk.delta?.type === 'text_delta') append(chunk.delta.text);
      if (chunk.type === 'message_delta') {
        if (chunk.usage) usage = { ...usage, completionTokens: chunk.usage.output_tokens };
        if (chunk.delta?.stop_reason) {
          if (!['end_turn', 'stop_sequence'].includes(chunk.delta.stop_reason)) throw new Error('非正常结束');
          stop = true;
        }
      }
      if (chunk.type === 'message_stop') done = true;
    }
  }
  try {
    while (!done) {
      const part = await reader.read();
      if (part.done) { buffer += decoder.decode(); if (buffer.trim()) consume(buffer); break; }
      bytes += part.value.byteLength;
      if (bytes > 2 * 1024 ** 2) throw new Error('响应过长');
      buffer += decoder.decode(part.value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/u);
      buffer = frames.pop()!;
      for (const frame of frames) { consume(frame); if (done) break; }
    }
  } finally {
    await reader.cancel().catch(() => undefined); reader.releaseLock();
  }
  if (!stop || !done || !content.trim()) throw new Error('未收到完整回复');
  if (usage?.totalTokens === undefined && usage?.promptTokens !== undefined && usage.completionTokens !== undefined) {
    usage.totalTokens = usage.promptTokens + usage.completionTokens;
  }
  return { text: content.trim(), usage };
}
