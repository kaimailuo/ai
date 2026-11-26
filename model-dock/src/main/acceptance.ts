import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import type { AcceptancePreview, AcceptanceReport, AcceptanceStepId } from '../shared/types';
import { providerSchema } from '../shared/validation';
import { Store, type StoredProvider } from './core/store';
import { atomicWrite, digest, readText, withFileLock } from './core/files';
import { apiBase } from './core/config';

const LIMIT = 512;
const MAX_BYTES = 2 * 1024 * 1024;
const ids: AcceptanceStepId[] = ['response', 'stream', 'toolCall', 'toolResult'];
const reportSchema = z.object({ id: z.string().uuid(), providerId: z.string().uuid(), providerName: z.string(), providerRevision: z.string(), model: z.string(), startedAt: z.string(), finishedAt: z.string(), status: z.enum(['passed', 'failed', 'cancelled']), requests: z.number().int().min(0).max(4), steps: z.array(z.object({ id: z.enum(['response', 'stream', 'toolCall', 'toolResult']), status: z.enum(['passed', 'failed', 'skipped']), detail: z.string(), latencyMs: z.number(), httpStatus: z.number().nullable(), inputTokens: z.number().nullable(), outputTokens: z.number().nullable() })) });
const responseSchema = z.object({ status: z.string(), output: z.array(z.record(z.unknown())), usage: z.object({ input_tokens: z.number().int().nonnegative().optional(), output_tokens: z.number().int().nonnegative().optional() }).passthrough().optional() }).passthrough();
type ResponsePayload = z.infer<typeof responseSchema>;
const tool = { type: 'function', name: 'modeldock_echo', description: 'Return a fixed test marker. This function has no system access.', strict: true, parameters: { type: 'object', properties: { value: { type: 'string', enum: ['modeldock-fixture'] } }, required: ['value'], additionalProperties: false } };
const toolInput = [{ role: 'user', content: [{ type: 'input_text', text: 'Call modeldock_echo with value modeldock-fixture. After its result, reply exactly MODELDOCK_TOOL_OK.' }] }];
function textOutput(payload: ResponsePayload): string {
  return payload.output.flatMap((item) => item.type === 'message' && Array.isArray(item.content) ? item.content.flatMap((part: unknown) => part && typeof part === 'object' && 'type' in part && part.type === 'output_text' && 'text' in part && typeof part.text === 'string' ? [part.text] : []) : []).join('');
}
class CheckFailure extends Error { constructor(message: string, readonly httpStatus: number | null = null) { super(message); } }
async function errorHint(response: Response): Promise<string> {
  // 只将已知错误转换为本地提示，绝不回传原始错误正文。
  const reader = response.body?.getReader(); if (!reader) return '';
  try {
    const parts: Uint8Array[] = []; let length = 0;
    while (length <= 32 * 1024) { const chunk = await reader.read(); if (chunk.done) break; length += chunk.value.length; if (length > 32 * 1024) return ''; parts.push(chunk.value); }
    const value: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!value || typeof value !== 'object') return '';
    const error = 'error' in value && value.error && typeof value.error === 'object' ? value.error : value;
    const message = 'message' in error && typeof error.message === 'string' ? error.message.toLowerCase() : '';
    if ((message.includes('model') && message.includes('not supported')) || message.includes('plan_gated')) return '当前上游订阅或模型权限不匹配；模型列表不是授权证明，请先确认账号支持的模型';
    if (message.includes('max_output_tokens') && message.includes('unsupported')) return '上游不支持输出上限参数；未移除此保护参数或继续请求';
    return '';
  } catch { return ''; } finally { await reader.cancel().catch(() => undefined); }
}

async function readResponse(response: Response, stream: boolean): Promise<{ payload: ResponsePayload; delta: boolean }> {
  if (!response.ok) { const hint = await errorHint(response); throw new CheckFailure(`接口返回 HTTP ${response.status}；${hint || '未自动重试，请检查权限、模型、余额或网关日志'}`, response.status); }
  const isSSE = (response.headers.get('content-type') ?? '').includes('text/event-stream');
  if (isSSE !== stream) { await response.body?.cancel(); throw new CheckFailure(stream ? '请求流式响应，但接口没有返回 SSE' : '非流式请求返回 SSE，协议不符合预期', response.status); }
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) { await response.body?.cancel(); throw new CheckFailure('响应超过 2 MB，已停止读取', response.status); }
  const reader = response.body?.getReader(); if (!reader) throw new CheckFailure('响应体为空', response.status);
  const decoder = new TextDecoder(); let size = 0; let buffer = ''; let delta = false; let completed: unknown;
  const frame = (value: string): void => {
    const data = value.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    const item: unknown = JSON.parse(data); if (!item || typeof item !== 'object' || !('type' in item)) return;
    if (item.type === 'response.output_text.delta' && 'delta' in item && typeof item.delta === 'string' && item.delta) delta = true;
    if (['error', 'response.failed', 'response.incomplete'].includes(String(item.type))) throw new CheckFailure('流式响应报告失败或未完成，未采用 HTTP 200 作为成功依据', response.status);
    if (item.type === 'response.completed' && 'response' in item) completed = item.response;
  };
  try {
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.length; if (size > MAX_BYTES) throw new CheckFailure('响应超过 2 MB，已停止读取', response.status);
      buffer += decoder.decode(chunk.value, { stream: true });
      if (stream) {
        let match: RegExpExecArray | null;
        while ((match = /\r?\n\r?\n/.exec(buffer))) { frame(buffer.slice(0, match.index)); buffer = buffer.slice(match.index + match[0].length); }
      }
    }
    buffer += decoder.decode();
    if (stream && buffer.trim()) frame(buffer);
    const payload = responseSchema.parse(stream ? completed : JSON.parse(buffer));
    if (payload.status !== 'completed') throw new CheckFailure('响应未完成，不能判为推理成功', response.status);
    if ((payload.usage?.output_tokens ?? 0) > LIMIT) throw new CheckFailure('接口报告输出超过申请的 512 Token 限制，已停止后续请求', response.status);
    return { payload, delta };
  } finally { await reader.cancel().catch(() => undefined); }
}

export class AcceptanceService {
  private readonly tickets = new Map<string, { preview: AcceptancePreview; providerId: string; revision: string }>();
  private active: AbortController | null = null;
  private readonly path: string;
  constructor(private readonly store: Store, private readonly request: typeof fetch = fetch) { this.path = join(store.root, 'acceptance-reports.json'); }
  async list(): Promise<AcceptanceReport[]> { const content = await readText(this.path); return content === null ? [] : z.array(reportSchema).max(30).parse(JSON.parse(content)); }
  async preview(id: string): Promise<AcceptancePreview> {
    const provider = await this.provider(id); const preview: AcceptancePreview = { token: randomUUID(), providerName: provider.name, baseUrl: provider.baseUrl, model: provider.models.codex, expiresAt: new Date(Date.now() + 120_000).toISOString(), maxRequests: 4, maxOutputTokens: LIMIT };
    for (const [key, ticket] of this.tickets) if (Date.parse(ticket.preview.expiresAt) < Date.now()) this.tickets.delete(key);
    if (this.tickets.size >= 10) this.tickets.clear();
    this.tickets.set(preview.token, { preview, providerId: id, revision: digest(JSON.stringify(provider)) }); return preview;
  }
  cancel(): void { this.active?.abort(); }
  private async provider(id: string): Promise<StoredProvider> {
    const provider = (await this.store.read()).providers.find((entry) => entry.id === id);
    if (!provider || !provider.targets.includes('codex')) throw new Error('接入验收目前只支持已保存的 Codex Responses 服务商');
    providerSchema.parse({ ...provider, apiKey: undefined }); return provider;
  }
  async run(token: string): Promise<AcceptanceReport> {
    if (this.active) throw new Error('已有接入验收运行中，请等待完成或停止');
    const ticket = this.tickets.get(token); this.tickets.delete(token);
    if (!ticket || Date.parse(ticket.preview.expiresAt) < Date.now()) throw new Error('验收授权预览已过期，请重新确认');
    const controller = new AbortController(); this.active = controller;
    const report: AcceptanceReport = { id: randomUUID(), providerId: ticket.providerId, providerName: ticket.preview.providerName, providerRevision: ticket.revision, model: ticket.preview.model, startedAt: new Date().toISOString(), finishedAt: '', status: 'failed', requests: 0, steps: [] };
    let callOutput: ResponsePayload | null = null; let callId = ''; let failed = false;
    try {
      // 历史文件损坏时先中止，避免已经消耗额度后才发现无法保存记录。
      await this.list();
      for (const id of ids) {
        if (failed) { report.steps.push({ id, status: 'skipped', detail: '前一步未通过，未继续消耗额度', latencyMs: 0, httpStatus: null, inputTokens: null, outputTokens: null }); continue; }
        const start = Date.now(); let httpStatus: number | null = null;
        try {
          if (controller.signal.aborted) throw new CheckFailure('用户已停止验收');
          const provider = await this.provider(ticket.providerId);
          if (digest(JSON.stringify(provider)) !== ticket.revision) throw new CheckFailure('服务商配置已变化，请重新确认验收');
          const input = id === 'toolCall' ? toolInput : id === 'toolResult' ? [...toolInput, ...(callOutput?.output ?? []), { type: 'function_call_output', call_id: callId, output: 'MODELDOCK_TOOL_OK' }] : [{ role: 'user', content: [{ type: 'input_text', text: 'Reply with exactly MODELDOCK_OK.' }] }];
          const body = { model: provider.models.codex, instructions: 'This is a fixed gateway test. Reply briefly. Do not access external systems.', input, max_output_tokens: LIMIT, store: false, stream: id === 'stream', ...(provider.models.codex.startsWith('gpt-5') ? { reasoning: { effort: 'low' }, include: ['reasoning.encrypted_content'] } : {}), ...(id === 'toolCall' || id === 'toolResult' ? { tools: [tool], parallel_tool_calls: false, tool_choice: id === 'toolCall' ? { type: 'function', name: 'modeldock_echo' } : 'none' } : {}) };
          const key = this.store.vault.reveal(provider.sealedKey);
          if (report.requests >= 4) throw new CheckFailure('已达到四次请求上限');
          report.requests++;
          const response = await this.request(`${apiBase(provider.baseUrl)}/responses`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Client-Request-Id': `${report.id}-${id}` }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]) });
          httpStatus = response.status;
          const result = await readResponse(response, id === 'stream');
          if (id === 'toolCall') {
            const calls = result.payload.output.filter((item) => item.type === 'function_call'); const call = calls[0];
            if (calls.length !== 1 || !call || call.name !== 'modeldock_echo' || typeof call.call_id !== 'string' || !/^[\w-]{1,200}$/.test(call.call_id) || typeof call.arguments !== 'string') throw new CheckFailure('未收到预期的单个测试函数调用', httpStatus);
            const args: unknown = JSON.parse(call.arguments);
            if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== 1 || !('value' in args) || args.value !== 'modeldock-fixture') throw new CheckFailure('测试函数参数不匹配，未执行任何真实工具', httpStatus);
            callOutput = result.payload; callId = call.call_id;
          } else {
            const marker = id === 'toolResult' ? 'MODELDOCK_TOOL_OK' : 'MODELDOCK_OK';
            if (textOutput(result.payload).trim() !== marker) throw new CheckFailure('回复未匹配固定测试标记，不能判为通过', httpStatus);
            if (id === 'stream' && !result.delta) throw new CheckFailure('未观察到 SSE 文本增量，不能判为流式通过', httpStatus);
          }
          report.steps.push({ id, status: 'passed', detail: id === 'toolCall' ? '收到正确的虚构工具调用；未执行系统工具' : id === 'toolResult' ? '虚构工具结果回传及模型续答通过' : id === 'stream' ? 'SSE 文本增量与完成事件通过' : 'Responses JSON 与固定回复通过', latencyMs: Date.now() - start, httpStatus, inputTokens: result.payload.usage?.input_tokens ?? null, outputTokens: result.payload.usage?.output_tokens ?? null });
        } catch (error) {
          failed = true; report.status = controller.signal.aborted ? 'cancelled' : 'failed';
          report.steps.push({ id, status: 'failed', detail: controller.signal.aborted ? '用户已停止；已发送请求仍可能计费' : error instanceof CheckFailure ? error.message : '请求、超时或响应校验失败；未展示服务端原始错误，也未自动重试', latencyMs: Date.now() - start, httpStatus: error instanceof CheckFailure ? error.httpStatus : httpStatus, inputTokens: null, outputTokens: null });
        }
      }
      if (!failed) report.status = 'passed'; report.finishedAt = new Date().toISOString();
      try { await withFileLock(this.path, async () => { const reports = await this.list(); await atomicWrite(this.path, JSON.stringify([report, ...reports].slice(0, 30), null, 2)); }); }
      catch { throw new Error(`已发送 ${report.requests} 次请求，但验收记录保存失败；这些请求可能已计费，请勿直接重试`); }
      return report;
    } finally { this.active = null; }
  }
}
