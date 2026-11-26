import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Store } from '../src/main/core/store';
import { testConnection } from '../src/main/connections';

const servers: Server[] = [];
const roots: string[] = [];
async function setup(handler: (request: IncomingMessage, response: ServerResponse) => void): Promise<{ store: Store; id: string }> {
  const server = createServer(handler); servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('测试服务器缺少端口');
  const root = await mkdtemp(join(await realpath(tmpdir()), 'modeldock-network-')); roots.push(root);
  const store = new Store(root, { available: () => true, seal: (value) => Buffer.from(value).toString('base64'), reveal: (value) => Buffer.from(value, 'base64').toString('utf8') });
  await store.saveProvider({ name: '本机测试', baseUrl: `http://127.0.0.1:${address.port}`, models: { codex: 'model', claude: '' }, targets: ['codex'], apiKey: 'sk-local-fixture' });
  return { store, id: (await store.read()).providers[0]!.id };
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => { server.closeAllConnections(); server.close((error) => error ? reject(error) : resolve()); })));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
describe('模型列表连接测试', () => {
  it('只请求模型列表并在主进程附加 Key', async () => {
    const requests: string[] = []; let authorization: string | undefined;
    const { store, id } = await setup((request, response) => { requests.push(request.url ?? ''); authorization = request.headers.authorization; response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ data: [{ id: 'model-a' }, { id: 'model-b' }] })); });
    const result = await testConnection(store, id, 'codex'); expect(result.ok).toBe(true); expect(result.models).toEqual(['model-a', 'model-b']); expect(requests).toEqual(['/v1/models']); expect(authorization).toBe('Bearer sk-local-fixture'); expect(JSON.stringify(result)).not.toContain('sk-local-fixture');
  });
  it('不跟随重定向，不将 Key 发送到重定向目标', async () => {
    let redirected = false;
    const { store, id } = await setup((request, response) => { if (request.url === '/elsewhere') { redirected = true; response.end('{}'); } else { response.writeHead(302, { Location: '/elsewhere' }); response.end(); } });
    expect((await testConnection(store, id, 'codex')).ok).toBe(false); expect(redirected).toBe(false);
  });
  it('非标准响应和过大响应返回可理解的失败状态', async () => {
    const { store, id } = await setup((_request, response) => { response.setHeader('content-length', 2 * 1024 * 1024); response.end('invalid'); });
    const result = await testConnection(store, id, 'codex'); expect(result.ok).toBe(false); expect(result.models).toEqual([]);
  });
});
