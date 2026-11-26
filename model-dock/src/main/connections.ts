import type { ConnectionResult, ToolId } from '../shared/types';
import { apiBase } from './core/config';
import { Store } from './core/store';
import { providerSchema } from '../shared/validation';

export async function testConnection(store: Store, id: string, tool: ToolId): Promise<ConnectionResult> {
  const provider = (await store.read()).providers.find((entry) => entry.id === id);
  if (!provider || !provider.targets.includes(tool)) throw new Error('服务商不存在或不支持所选工具');
  providerSchema.parse({ ...provider, apiKey: undefined });
  const key = store.vault.reveal(provider.sealedKey);
  const start = Date.now();
  const headers: Record<string, string> = tool === 'codex' ? { Authorization: `Bearer ${key}` } : { ...(provider.anthropicAuth === 'x-api-key' ? { 'x-api-key': key } : { Authorization: `Bearer ${key}` }), 'anthropic-version': '2023-06-01' };
  try {
    const response = await fetch(`${apiBase(provider.baseUrl)}/models`, { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) { await response.body?.cancel(); return { ok: false, detail: `模型列表返回 HTTP ${response.status}${response.status === 404 ? '，该服务可能不支持模型列表接口' : response.status === 401 ? '，请检查 Key' : ''}`, latencyMs: Date.now() - start, models: [] }; }
    if (Number(response.headers.get('content-length') ?? 0) > 1024 * 1024) { await response.body?.cancel(); throw new Error('响应过大'); }
    const reader = response.body?.getReader();
    let size = 0;
    const parts: Uint8Array[] = [];
    if (reader) {
      while (true) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.length;
        if (size > 1024 * 1024) { await reader.cancel(); throw new Error('响应过大'); }
        parts.push(part.value);
      }
    }
    const payload: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    const items = payload && typeof payload === 'object' && 'data' in payload && Array.isArray(payload.data) ? payload.data : [];
    const models = items.flatMap((item: unknown) => item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? [item.id] : []).slice(0, 100);
    return { ok: true, detail: models.length ? `连接正常 · 可读取 ${models.length} 个模型` : 'HTTP 连接正常，接口未返回标准模型列表', latencyMs: Date.now() - start, models };
  } catch { return { ok: false, detail: '连接失败：请检查服务地址、网络和模型列表接口；重定向不会携带 Key 跟随', latencyMs: Date.now() - start, models: [] }; }
}
