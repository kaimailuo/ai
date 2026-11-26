import { readFile, lstat, writeFile, mkdir, chmod, unlink } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { AcceptancePreview, AppState, ProviderInput, SwitchPreview, ToolDiagnostics } from '../src/shared/types';

// 仅用于显式设置 MODELDOCK_TEST_HOME / MODELDOCK_DATA_DIR 的隔离实例。
const home = process.env.MODELDOCK_TEST_HOME;
const data = process.env.MODELDOCK_DATA_DIR;
if (!home || !data || !home.includes('model-dock-smoke') || !data.includes('model-dock-smoke')) throw new Error('请提供专用的 model-dock-smoke 隔离目录');
const targets: { type: string; webSocketDebuggerUrl: string }[] = await (await fetch('http://127.0.0.1:9237/json/list')).json();
const target = targets.find((entry) => entry.type === 'page');
if (!target) throw new Error('桌面调试页面不可用');
const socket = new WebSocket(target.webSocketDebuggerUrl);
let sequence = 0;
const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
socket.addEventListener('message', (event) => {
  const result = JSON.parse(String(event.data)) as { id?: number; result?: { result?: { value?: unknown }; exceptionDetails?: unknown }; error?: { message: string } };
  if (!result.id) return;
  const operation = pending.get(result.id); if (!operation) return;
  pending.delete(result.id);
  if (result.error || result.result?.exceptionDetails) operation.reject(new Error(result.error?.message ?? JSON.stringify(result.result?.exceptionDetails)));
  else operation.resolve(result.result?.result?.value);
});
await new Promise<void>((resolve, reject) => { socket.addEventListener('open', () => resolve(), { once: true }); socket.addEventListener('error', () => reject(new Error('调试通道连接失败')), { once: true }); });
async function evaluate<T>(expression: string): Promise<T> {
  const id = ++sequence;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('桌面调用超时')); }, 20_000);
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value as T); }, reject(error) { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
}
try {
  const initial = await evaluate<AppState>('window.modelDock.state()');
  assert.equal(initial.mode, 'desktop'); assert.equal(initial.version, '0.4.0'); assert.equal(initial.settings.codexHome, join(home, '.codex')); assert.equal(initial.encryptionAvailable, true);
  const fixtureBin = join(data, 'tools', 'codex', 'node_modules', '.bin'); await mkdir(fixtureBin, { recursive: true }); await mkdir(home, { recursive: true });
  await writeFile(join(fixtureBin, 'codex'), '#!/bin/sh\necho "codex-fixture 0.3.0"\n'); await chmod(join(fixtureBin, 'codex'), 0o755);
  await writeFile(join(home, '.zshrc'), 'export OPENAI_API_KEY="fixture-shell-secret-never-displayed"\n');
  const diagnostic = await evaluate<ToolDiagnostics>(`window.modelDock.diagnoseTool('codex')`); assert.equal(diagnostic.verification.ok, true); assert.equal(diagnostic.candidates[0]?.path, join(fixtureBin, 'codex')); assert.ok(diagnostic.conflicts.some((entry) => entry.name === 'OPENAI_API_KEY' && entry.source === 'shell')); assert.ok(!JSON.stringify(diagnostic).includes('fixture-shell-secret-never-displayed'));
  const diagnosticUI = await evaluate<boolean>(`(async () => { document.querySelector('nav button:nth-child(3)').click(); for (let i = 0; i < 100 && !document.querySelector('.tool-card.codex .tool-meta button'); i++) await new Promise(resolve => setTimeout(resolve, 50)); const button = document.querySelector('.tool-card.codex .tool-meta button'); if (!button) return false; button.click(); for (let i = 0; i < 100; i++) { if (document.querySelector('.diagnostics-panel')) return document.querySelector('.diagnostics-panel').innerText.includes('OPENAI_API_KEY') && !document.querySelector('.diagnostics-panel').innerText.includes('fixture-shell-secret-never-displayed'); await new Promise(resolve => setTimeout(resolve, 50)); } return false; })()`);
  assert.equal(diagnosticUI, true); await evaluate(`document.querySelector('dialog .modal-footer button').click()`);
  const provider: ProviderInput = { name: 'IPC 联调服务商', baseUrl: 'https://example.com', models: { codex: 'gpt-smoke', claude: 'claude-smoke', claudeDesktop: 'claude-smoke' }, targets: ['codex', 'claude', 'claudeDesktop'], apiKey: 'sk-smoke-fixture-9876' };
  await evaluate(`window.modelDock.saveProvider(${JSON.stringify(provider)})`);
  const saved = await evaluate<AppState>('window.modelDock.state()');
  const id = saved.providers.find((entry) => entry.name === provider.name)?.id;
  assert.ok(id); assert.ok(!JSON.stringify(saved).includes(provider.apiKey!));
  const invalidRejected = await evaluate<boolean>(`window.modelDock.saveProvider(${JSON.stringify({ ...provider, baseUrl: 'http://remote.example.com' })}).then(() => false, () => true)`);
  assert.equal(invalidRejected, true);
  const acceptance = await evaluate<AcceptancePreview>(`window.modelDock.previewAcceptance(${JSON.stringify(id)})`);
  assert.equal(acceptance.maxRequests, 4); assert.equal(acceptance.maxOutputTokens, 512); assert.ok(!JSON.stringify(acceptance).includes(provider.apiKey!));
  const acceptanceRejected = await evaluate<boolean>(`window.modelDock.runAcceptance('invalid-token').then(() => false, () => true)`); assert.equal(acceptanceRejected, true);
  assert.equal(await evaluate<boolean>('window.modelDock.acceptanceReports().then(Array.isArray)'), true);
  const preview = await evaluate<SwitchPreview>(`window.modelDock.previewSwitch('codex', ${JSON.stringify(id)})`);
  assert.equal(preview.tool, 'codex'); assert.ok(!JSON.stringify(preview).includes(provider.apiKey!));
  await evaluate(`window.modelDock.applySwitch(${JSON.stringify(preview.token)})`);
  const path = join(home, '.codex', 'config.toml');
  const content = await readFile(path, 'utf8'); assert.ok(content.includes('gpt-smoke')); assert.ok(content.includes(provider.apiKey!));
  const active = await evaluate<AppState>('window.modelDock.state()'); assert.equal(active.tools.find((entry) => entry.id === 'codex')?.currentProvider, provider.name);
  assert.ok(active.backups[0]); assert.ok(!(await readFile(join(data, 'state.json'), 'utf8')).includes(provider.apiKey!));
  await evaluate(`window.modelDock.restoreBackup(${JSON.stringify(active.backups[0].id)})`);
  await assert.rejects(lstat(path), { code: 'ENOENT' });
  const desktop = await evaluate<SwitchPreview>(`window.modelDock.previewSwitch('claudeDesktop', ${JSON.stringify(id)})`);
  assert.equal(desktop.files.length, 5); await evaluate(`window.modelDock.applySwitch(${JSON.stringify(desktop.token)})`);
  const desktopState = await evaluate<AppState>('window.modelDock.state()'); assert.equal(desktopState.tools.find((entry) => entry.id === 'claudeDesktop')?.currentProvider, provider.name);
  const meta: { appliedId: string; entries: { id: string; name: string }[] } = JSON.parse(await readFile(join(initial.settings.claudeDesktopHome, 'configLibrary', '_meta.json'), 'utf8'));
  assert.match(meta.appliedId, /^[a-f0-9-]{36}$/); assert.ok(meta.entries.some((entry) => entry.id === meta.appliedId));
  await evaluate(`window.modelDock.restoreBackup(${JSON.stringify(desktopState.backups[0]!.id)})`);
  for (const file of desktop.files) await assert.rejects(lstat(file.path), { code: 'ENOENT' });
  const auth = (account: string): string => JSON.stringify({ auth_mode: 'chatgpt', OPENAI_API_KEY: null, tokens: { id_token: `fixture.${Buffer.from(JSON.stringify({ sub: account, email: `${account}@example.com`, exp: Math.floor(Date.now() / 1000) + 3600, 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } })).toString('base64url')}.not-real`, access_token: 'fixture-access-secret', refresh_token: 'fixture-refresh-secret', account_id: account } });
  const firstAuth = auth('smoke-one'); const authPath = join(home, '.codex', 'auth.json'); await mkdir(join(home, '.codex'), { recursive: true }); await writeFile(authPath, firstAuth); await writeFile(path, 'model = "gpt-official-fixture"\n');
  await evaluate(`window.modelDock.captureOfficialAccount('烟雾测试账号')`);
  const rotated: { tokens: { access_token: string; refresh_token: string } } = JSON.parse(firstAuth); rotated.tokens.access_token = 'fixture-rotated-access-secret'; rotated.tokens.refresh_token = 'fixture-rotated-refresh-secret'; const latestAuth = JSON.stringify(rotated); await writeFile(authPath, latestAuth); assert.equal(await evaluate<boolean>('window.modelDock.syncOfficialAccount()'), true);
  const captured = await evaluate<AppState>('window.modelDock.state()'); const account = captured.official.accounts.find((entry) => entry.name === '烟雾测试账号'); assert.ok(account); assert.ok(!JSON.stringify(captured).includes('fixture-access-secret'));
  const second = auth('smoke-two'); await writeFile(authPath, second); await writeFile(path, '# fixture\nmodel_provider = "custom"\nmodel = "custom-fixture"\n');
  const officialPreview = await evaluate<SwitchPreview>(`window.modelDock.previewOfficialSwitch(${JSON.stringify(account.id)})`); assert.equal(officialPreview.files.length, 2); await evaluate(`window.modelDock.applySwitch(${JSON.stringify(officialPreview.token)})`);
  assert.equal(await readFile(authPath, 'utf8'), latestAuth); assert.ok((await readFile(path, 'utf8')).includes('model_provider = "openai"')); assert.ok((await readFile(path, 'utf8')).includes('# fixture'));
  const switched = await evaluate<AppState>('window.modelDock.state()'); assert.equal(switched.official.accounts.find((entry) => entry.id === account.id)?.current, true);
  assert.ok(!(await readFile(join(data, 'state.json'), 'utf8')).includes('fixture-access-secret')); assert.ok(!(await readFile(join(data, 'state.json'), 'utf8')).includes('fixture-rotated-refresh-secret')); await evaluate(`window.modelDock.restoreBackup(${JSON.stringify(switched.backups[0]!.id)})`); assert.equal(await readFile(authPath, 'utf8'), second);
  await evaluate(`window.modelDock.renameOfficialAccount(${JSON.stringify(account.id)}, '已重命名账号')`); await evaluate(`window.modelDock.deleteOfficialAccount(${JSON.stringify(account.id)})`); assert.equal(await readFile(authPath, 'utf8'), second);
  let cliInstalled = false;
  if (process.env.MODELDOCK_SMOKE_INSTALL === '1') {
    await unlink(join(fixtureBin, 'codex'));
    await evaluate(`window.modelDock.installTool('codex')`);
    for (let attempt = 0; attempt < 150; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000)); const status = await evaluate<AppState>('window.modelDock.state()'); const job = status.installJobs.find((entry) => entry.tool === 'codex');
      if (job?.status === 'failed') throw new Error(job.detail);
      if (job?.status === 'done') { const check = await evaluate<{ ok: boolean; executable: string | null }>(`window.modelDock.verifyTool('codex')`); assert.equal(check.ok, true); assert.ok(check.executable?.startsWith(join(data, 'tools', 'codex'))); cliInstalled = true; break; }
    }
    assert.equal(cliInstalled, true, 'CLI 安装与版本检查超时');
  }
  await evaluate(`window.modelDock.deleteProvider(${JSON.stringify(id)})`);
  console.log(JSON.stringify({ desktopIPC: true, encryptedStore: true, redactedPreview: true, invalidInputRejected: true, acceptancePreviewAndAuthorizationIPC: true, actualConfigWrite: true, actualBackupRestore: true, desktopProfileAndRestore: true, officialAccountSwitchAndRestore: true, latestCredentialSync: true, preservedTomlComments: true, diagnosticIPCAndUI: diagnosticUI, cliInstalled, isolatedHome: home }, null, 2));
} finally { socket.close(); }
