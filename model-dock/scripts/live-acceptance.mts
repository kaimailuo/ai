import assert from 'node:assert/strict';
import { open, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AcceptancePreview, AcceptanceReport, AppState, ConnectionResult, SwitchPreview } from '../src/shared/types';

// 只有获得本轮单独额度授权后，才能运行；标记文件保证本脚本不自动重跑付费流程。
const home = process.env.MODELDOCK_TEST_HOME; const data = process.env.MODELDOCK_DATA_DIR; const credentialsPath = process.env.MODELDOCK_LIVE_CREDENTIALS;
if (!home || !data || !credentialsPath || ![home, data, credentialsPath].every((path) => resolve(path).includes('model-dock-smoke-v4-live'))) throw new Error('必须显式使用专用 model-dock-smoke-v4-live 隔离目录');
const model = process.env.MODELDOCK_LIVE_MODEL ?? 'gpt-5.4-mini';
if (!['gpt-5.4-mini', 'gpt-5.4'].includes(model)) throw new Error('本轮模型不在单独授权的白名单中');
const approval = model === 'gpt-5.4' ? 'FOUR_ADDITIONAL_REQUESTS_APPROVED' : 'FOUR_REQUESTS_APPROVED';
if (process.env.MODELDOCK_ALLOW_LIVE_ACCEPTANCE !== approval) throw new Error('缺少本轮四次请求的单独授权标记');
const credential = JSON.parse(await readFile(credentialsPath, 'utf8')) as { base_url: string; api_key: string; models: string[]; key_id: number };
assert.equal(credential.base_url, 'https://43.156.50.150'); assert.ok(credential.api_key); assert.ok(credential.models.includes(model));
const targets: { type: string; webSocketDebuggerUrl: string }[] = await (await fetch('http://127.0.0.1:9237/json/list')).json(); const target = targets.find((entry) => entry.type === 'page'); assert.ok(target);
const socket = new WebSocket(target.webSocketDebuggerUrl); let sequence = 0;
const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
socket.addEventListener('message', (event) => {
  const value = JSON.parse(String(event.data)) as { id?: number; error?: unknown; result?: { exceptionDetails?: unknown; result?: { value?: unknown } } };
  if (!value.id) return; const operation = waiting.get(value.id); if (!operation) return; waiting.delete(value.id);
  if (value.error || value.result?.exceptionDetails) operation.reject(new Error('桌面 IPC 失败，未输出可能包含凭据的调用参数')); else operation.resolve(value.result?.result?.value);
});
await new Promise<void>((ok, fail) => { socket.addEventListener('open', () => ok(), { once: true }); socket.addEventListener('error', () => fail(new Error('本机桌面调试连接失败')), { once: true }); });
async function evaluate<T>(expression: string, timeout = 30_000): Promise<T> {
  return new Promise<T>((ok, fail) => { const id = ++sequence; const timer = setTimeout(() => { waiting.delete(id); fail(new Error('桌面调用超时；不要重跑付费测试')); }, timeout); waiting.set(id, { resolve(value) { clearTimeout(timer); ok(value as T); }, reject(error) { clearTimeout(timer); fail(error); } }); socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
}
let providerId: string | undefined; let backupId: string | undefined;
try {
  const initial = await evaluate<AppState>('window.modelDock.state()'); assert.equal(initial.settings.codexHome, join(home, '.codex')); assert.equal(initial.mode, 'desktop'); assert.equal(initial.version, '0.4.0');
  const name = '腾讯云隔离接入验收'; assert.ok(!initial.providers.some((provider) => provider.name === name));
  await evaluate(`window.modelDock.saveProvider(${JSON.stringify({ name, baseUrl: credential.base_url, apiKey: credential.api_key, targets: ['codex'], models: { codex: model, claude: '' } })})`);
  const state = await evaluate<AppState>('window.modelDock.state()'); providerId = state.providers.find((provider) => provider.name === name)?.id; assert.ok(providerId); assert.ok(!JSON.stringify(state).includes(credential.api_key));
  const models = await evaluate<ConnectionResult>(`window.modelDock.testConnection(${JSON.stringify(providerId)}, 'codex')`); assert.equal(models.ok, true); assert.ok(models.models.includes(model));
  const config = await evaluate<SwitchPreview>(`window.modelDock.previewSwitch('codex',${JSON.stringify(providerId)})`); await evaluate(`window.modelDock.applySwitch(${JSON.stringify(config.token)})`);
  backupId = (await evaluate<AppState>('window.modelDock.state()')).backups[0]?.id; assert.ok(backupId); assert.ok((await readFile(join(home, '.codex/config.toml'), 'utf8')).includes('https://43.156.50.150/v1'));
  const preview = await evaluate<AcceptancePreview>(`window.modelDock.previewAcceptance(${JSON.stringify(providerId)})`); assert.equal(preview.maxRequests, 4); assert.equal(preview.maxOutputTokens, 512); assert.ok(!JSON.stringify(preview).includes(credential.api_key));
  const consentGate = await evaluate<boolean>(`(async () => { document.querySelector('nav button:nth-child(2)').click(); document.querySelector('button[aria-label="刷新本地状态"]').click(); let button; for (let i = 0; i < 200; i++) { const card = [...document.querySelectorAll('.provider-card')].find(card => card.querySelector('h3')?.textContent === ${JSON.stringify(name)}); button = card && [...card.querySelectorAll('button')].find(button => button.textContent === '接入验收'); if (button && !button.disabled) break; await new Promise(resolve => setTimeout(resolve, 50)); } if (!button || button.disabled) return false; button.click(); for (let i = 0; i < 200 && !document.querySelector('.acceptance-consent input'); i++) await new Promise(resolve => setTimeout(resolve, 50)); for (let i = 0; i < 200 && document.querySelector('button[aria-label="刷新本地状态"]').disabled; i++) await new Promise(resolve => setTimeout(resolve, 50)); const checkbox = document.querySelector('.acceptance-consent input'); const start = [...document.querySelectorAll('dialog button')].find(button => button.textContent === '确认并开始验收'); return !!checkbox && !checkbox.checked && !!start && start.disabled; })()`);
  assert.equal(consentGate, true);
  const marker = await open(join(data, 'live-paid-run-started.json'), 'wx', 0o600); await marker.writeFile(JSON.stringify({ approvedRequests: 4, keyId: credential.key_id, startedAt: new Date().toISOString() })); await marker.close();
  const report = await evaluate<AcceptanceReport>(`(async () => { document.querySelector('.acceptance-consent input').click(); await new Promise(resolve => setTimeout(resolve, 50)); const start = [...document.querySelectorAll('dialog button')].find(button => button.textContent === '确认并开始验收'); if (!start || start.disabled) throw new Error('确认按钮不可用'); start.click(); for (let i = 0; i < 380; i++) { const reports = await window.modelDock.acceptanceReports(); const report = reports.find(report => report.providerId === ${JSON.stringify(providerId)}); if (report) return report; if (document.querySelector('.toast.error')) throw new Error('验收未返回记录，请勿重跑'); await new Promise(resolve => setTimeout(resolve, 1000)); } throw new Error('验收等待超时，请勿重跑'); })()`, 390_000);
  await writeFile(join(data, 'live-acceptance-summary.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
  assert.ok(report.requests <= 4); assert.ok(!JSON.stringify(report).includes(credential.api_key));
  const output = { realDesktopIPC: true, isolatedConfigWrite: true, modelsListed: true, explicitUIConsentGate: consentGate, requests: report.requests, result: report.status, steps: report.steps, reportSaved: true };
  console.log(JSON.stringify(output, null, 2)); if (report.status !== 'passed') process.exitCode = 1;
} finally {
  if (backupId) await evaluate(`window.modelDock.restoreBackup(${JSON.stringify(backupId)})`).catch(() => { console.error('隔离目录恢复失败，请保留测试目录检查'); process.exitCode = 1; });
  if (providerId) await evaluate(`window.modelDock.deleteProvider(${JSON.stringify(providerId)})`).catch(() => { console.error('隔离服务商清理未完成'); process.exitCode = 1; });
  socket.close();
}
