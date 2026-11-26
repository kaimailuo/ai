import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from './fixtures';
import { AcceptanceService } from '../src/main/acceptance';

const roots: string[] = [];
const payload = (text = 'MODELDOCK_OK') => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 12, output_tokens: 8 } });
const callPayload = () => ({ status: 'completed', output: [{ type: 'function_call', id: 'fc_fixture', call_id: 'call_fixture', name: 'modeldock_echo', arguments: '{"value":"modeldock-fixture"}' }], usage: { input_tokens: 30, output_tokens: 20 } });
function streamResponse(): Response {
  const text = `: heartbeat\r\n\r\ndata: ${JSON.stringify({ type: 'response.created', note: '中文分片' })}\r\n\r\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'MODELDOCK_OK' })}\r\n\r\ndata: ${JSON.stringify({ type: 'response.completed', response: payload() })}\r\n\r\ndata: [DONE]\r\n\r\n`;
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) { for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.slice(i, i + 3)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } });
}
function goodFetch() { let index = 0; return vi.fn<typeof fetch>().mockImplementation(async () => { index++; return index === 2 ? streamResponse() : Response.json(index === 3 ? callPayload() : payload(index === 4 ? 'MODELDOCK_TOOL_OK' : 'MODELDOCK_OK')); }); }
async function setup(request: typeof fetch = goodFetch()) {
  const data = await fixture(); roots.push(data.root);
  await data.store.saveProvider({ name: '协议测试', baseUrl: 'https://gateway.example.com', targets: ['codex'], models: { codex: 'gpt-5-fixture', claude: '' }, apiKey: 'sk-fixture-hidden-key' });
  const id = (await data.store.read()).providers[0]!.id;
  return { ...data, id, request, service: new AcceptanceService(data.store, request) };
}
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('显式确认的网关协议验收', () => {
  it('预览不发请求、不回传 Key，令牌只能使用一次', async () => {
    const request = goodFetch(); const { id, service } = await setup(request); const preview = await service.preview(id); expect(request).not.toHaveBeenCalled(); expect(JSON.stringify(preview)).not.toContain('hidden-key'); expect(preview.maxRequests).toBe(4);
    await service.run(preview.token); await expect(service.run(preview.token)).rejects.toThrow('过期'); expect(request).toHaveBeenCalledTimes(4);
  });
  it('四阶段通过：分片 SSE、函数参数和工具结果闭环；报告不保存原始响应或 Key', async () => {
    const request = goodFetch(); const { id, store, service } = await setup(request); const report = await service.run((await service.preview(id)).token);
    expect(report.status).toBe('passed'); expect(report.requests).toBe(4); expect(report.steps.every((step) => step.status === 'passed')).toBe(true);
    const calls = request.mock.calls; const bodies = calls.map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
    expect(bodies.every((body) => body.max_output_tokens === 512 && body.store === false)).toBe(true); expect(bodies[1]?.stream).toBe(true); expect(bodies[2]?.tool_choice).toEqual({ type: 'function', name: 'modeldock_echo' });
    expect((bodies[3]?.input as unknown[]).at(-1)).toEqual({ type: 'function_call_output', call_id: 'call_fixture', output: 'MODELDOCK_TOOL_OK' });
    expect(calls.every(([url, init]) => url === 'https://gateway.example.com/v1/responses' && init?.redirect === 'error')).toBe(true);
    const saved = await readFile(join(store.root, 'acceptance-reports.json'), 'utf8'); expect(saved).not.toMatch(/hidden-key|function_call_output|MODELDOCK_TOOL_OK|modeldock-fixture/); expect(await service.list()).toEqual([report]);
  });
  it('HTTP 失败即停，不重试、不回传原始服务端错误', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: { message: 'sk-fixture-hidden-key' } }, { status: 401 })); const { id, service } = await setup(request); const result = await service.run((await service.preview(id)).token);
    expect(result.status).toBe('failed'); expect(result.requests).toBe(1); expect(result.steps[0]?.httpStatus).toBe(401); expect(result.steps.slice(1).every((step) => step.status === 'skipped')).toBe(true); expect(request).toHaveBeenCalledTimes(1); expect(JSON.stringify(result)).not.toContain('hidden-key');
  });
  it('网络异常或重定向错误只记录通用消息，不泄漏异常中的 Key', async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error('redirect sk-fixture-hidden-key')); const { id, service } = await setup(request); const report = await service.run((await service.preview(id)).token); expect(report.requests).toBe(1); expect(JSON.stringify(report)).not.toContain('hidden-key');
  });
  it('将套餐权限错误转换为本地提示，不回传错误正文', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: { message: 'The model is not supported with this plan. sk-fixture-hidden-key' } }, { status: 400 })); const { id, service } = await setup(request); const report = await service.run((await service.preview(id)).token); expect(report.requests).toBe(1); expect(report.steps[0]?.detail).toContain('模型列表不是授权证明'); expect(JSON.stringify(report)).not.toContain('hidden-key');
  });
  it('预览后服务商变化或授权过期，不消耗额度', async () => {
    const request = goodFetch(); const { id, store, service } = await setup(request); const first = await service.preview(id); await store.update((data) => { data.providers[0]!.models.codex = 'changed'; }); expect((await service.run(first.token)).requests).toBe(0); expect(request).not.toHaveBeenCalled();
    const second = await service.preview(id); vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 121_000); await expect(service.run(second.token)).rejects.toThrow('过期'); expect(request).not.toHaveBeenCalled();
  });
  it('HTTP 200 的未完成、错误或超限回复都不能判为成功', async () => {
    for (const body of [{ ...payload(), status: 'incomplete' }, { ...payload(), usage: { output_tokens: 513 } }, { ...payload(), output: [] }]) {
      const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body)); const { id, service } = await setup(request); const result = await service.run((await service.preview(id)).token); expect(result.status).toBe('failed'); expect(result.requests).toBe(1);
    }
  });
  it('缺少 SSE 增量或完成事件时，不把完整 JSON 伪装为流式通过', async () => {
    let index = 0; const request = vi.fn<typeof fetch>().mockImplementation(async () => ++index === 1 ? Response.json(payload()) : new Response(`data: ${JSON.stringify({ type: 'response.completed', response: payload() })}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })); const { id, service } = await setup(request); const report = await service.run((await service.preview(id)).token); expect(report.requests).toBe(2); expect(report.steps[1]?.status).toBe('failed');
  });
  it('拒绝未经预期的工具参数，不执行真实工具或发送工具结果', async () => {
    let index = 0; const request = vi.fn<typeof fetch>().mockImplementation(async () => { index++; return index === 1 ? Response.json(payload()) : index === 2 ? streamResponse() : Response.json({ ...callPayload(), output: [{ ...callPayload().output[0], arguments: '{"value":"run-shell"}' }] }); });
    const { id, service } = await setup(request); const report = await service.run((await service.preview(id)).token); expect(report.requests).toBe(3); expect(report.steps[2]?.status).toBe('failed'); expect(report.steps[3]?.status).toBe('skipped');
  });
  it('拒绝超大响应', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1) } })); const { id, service } = await setup(request); const report = await service.run((await service.preview(id)).token); expect(report.requests).toBe(1); expect(report.steps[0]?.detail).toContain('2 MB');
  });
  it('历史损坏时在请求前中止，不消耗额度', async () => {
    const request = goodFetch(); const { id, store, service } = await setup(request); const preview = await service.preview(id);
    await writeFile(join(store.root, 'acceptance-reports.json'), 'broken-json');
    await expect(service.run(preview.token)).rejects.toThrow(); expect(request).not.toHaveBeenCalled();
  });
  it('可停止并阻止同时执行第二个验收', async () => {
    const request = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Promise((_resolve, reject) => { init!.signal!.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }); })); const { id, service } = await setup(request); const preview = await service.preview(id); const pending = service.run(preview.token); await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1)); const other = await service.preview(id); await expect(service.run(other.token)).rejects.toThrow('运行中'); service.cancel(); const result = await pending; expect(result.status).toBe('cancelled'); expect(result.requests).toBe(1);
  });
});
