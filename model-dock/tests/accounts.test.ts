import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { fixture, officialAuth } from './fixtures';
import { AccountService } from '../src/main/core/accounts';

const roots: string[] = [];
async function setup() { const result = await fixture(); roots.push(result.root); const home = (await result.store.read()).settings.codexHome; await mkdir(home, { recursive: true }); return { ...result, home, accounts: new AccountService(result.store, result.config) }; }
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('Codex 官方账号快照', () => {
  it('加密保存和刷新同一账号，不向界面暴露令牌', async () => {
    const { store, home, accounts } = await setup(); await writeFile(join(home, 'auth.json'), officialAuth()); await accounts.capture('工作');
    expect(await readFile(store.path, 'utf8')).not.toContain('fixture-access'); const first = (await accounts.state()).accounts[0]!; expect(first.email).toBe('work-account@example.com'); expect(first.current).toBe(true); expect(JSON.stringify(first)).not.toContain('sealedAuth');
    await writeFile(join(home, 'auth.json'), officialAuth('work-account', 'new-fixture-access')); await accounts.capture('新备注'); const state = await accounts.state(); expect(state.accounts).toHaveLength(1); expect(state.accounts[0]?.id).toBe(first.id); expect(state.accounts[0]?.name).toBe('新备注');
  });
  it('切换同时更新认证和配置，并能恢复原认证、注释和自定义字段', async () => {
    const { store, config, home, accounts } = await setup(); const path = join(home, 'config.toml'); await writeFile(path, 'model = "official-model"\n'); const firstAuth = officialAuth('first'); await writeFile(join(home, 'auth.json'), firstAuth); await accounts.capture('账号一'); const id = (await accounts.state()).accounts[0]!.id;
    const secondAuth = officialAuth('second'); await writeFile(join(home, 'auth.json'), secondAuth); const original = '# 原配置\nmodel = "relay-model"\nmodel_provider = "custom"\nopenai_base_url = "https://relay.example.com"\napproval_policy = "on-request"\n[model_providers.openai]\nbase_url = "https://override.example.com"\n'; await writeFile(path, original);
    const preview = await accounts.preview(id); expect(JSON.stringify(preview)).not.toContain('fixture-access'); expect(preview.files).toHaveLength(2); await config.apply(preview.token);
    expect(await readFile(join(home, 'auth.json'), 'utf8')).toBe(firstAuth); const active = parse(await readFile(path, 'utf8')); expect(active.model_provider).toBe('openai'); expect(active.model).toBe('official-model'); expect(active.openai_base_url).toBeUndefined(); expect(active.approval_policy).toBe('on-request'); expect(active.model_providers).toBeUndefined(); expect(await readFile(path, 'utf8')).toContain('# 原配置');
    await config.restore((await store.read()).backups[0]!.id); expect(await readFile(path, 'utf8')).toBe(original); expect(await readFile(join(home, 'auth.json'), 'utf8')).toBe(secondAuth);
  });
  it('拒绝 API Key、无效认证和系统凭据模式', async () => {
    const { home, accounts } = await setup(); await writeFile(join(home, 'auth.json'), JSON.stringify({ OPENAI_API_KEY: 'key' })); await expect(accounts.capture('错误账号')).rejects.toThrow('官方登录');
    await writeFile(join(home, 'auth.json'), officialAuth()); await writeFile(join(home, 'config.toml'), 'cli_auth_credentials_store = "keyring"'); await expect(accounts.capture('系统账号')).rejects.toThrow('file'); expect((await accounts.state()).storageMode).toBe('keyring');
  });
  it('预览后认证变化或账号删除时拒绝旧切换', async () => {
    const { store, config, home, accounts } = await setup(); await writeFile(join(home, 'auth.json'), officialAuth()); await accounts.capture('账号'); const id = (await accounts.state()).accounts[0]!.id;
    const preview = await accounts.preview(id); await writeFile(join(home, 'auth.json'), officialAuth('another')); await expect(config.apply(preview.token)).rejects.toThrow('重新预览'); expect((await store.read()).backups).toHaveLength(0);
    const next = await accounts.preview(id); await store.update((data) => { data.officialAccounts = []; }); await expect(config.apply(next.token)).rejects.toThrow('重新预览');
  });
  it('删除或重命名快照不改动当前官方认证', async () => {
    const { home, accounts } = await setup(); const auth = officialAuth(); await writeFile(join(home, 'auth.json'), auth); await accounts.capture('账号'); const id = (await accounts.state()).accounts[0]!.id; await accounts.rename(id, '已改名'); expect((await accounts.state()).accounts[0]?.name).toBe('已改名'); await accounts.remove(id); expect((await accounts.state()).accounts).toHaveLength(0); expect(await readFile(join(home, 'auth.json'), 'utf8')).toBe(auth);
  });
  it('迁移第一版状态时保留服务商、Key 和原设置', async () => {
    const { store } = await setup(); await store.saveProvider({ name: '原服务商', baseUrl: 'https://example.com', models: { codex: 'model', claude: 'claude' }, targets: ['codex'], apiKey: 'keep-this-key' }); const before = await store.read(); const legacy: Record<string, unknown> = { ...before, settings: { codexHome: before.settings.codexHome, claudeHome: before.settings.claudeHome } }; delete legacy.officialAccounts; delete legacy.pendingOperation; await writeFile(store.path, JSON.stringify(legacy));
    const migrated = await store.read(); expect(migrated.officialAccounts).toEqual([]); expect(migrated.pendingOperation).toBeNull(); expect(store.vault.reveal(migrated.providers[0]!.sealedKey)).toBe('keep-this-key'); expect(migrated.settings.codexHome).toBe(before.settings.codexHome); expect(migrated.settings.claudeDesktopHome).toContain('Claude-3p');
  });
  it('切换到当前账号前采纳 CLI 已轮换的凭据，不恢复旧快照', async () => {
    const { store, config, home, accounts } = await setup(); const path = join(home, 'auth.json');
    await writeFile(path, officialAuth('first', 'old-access')); await accounts.capture('账号一'); const id = (await accounts.state()).accounts[0]!.id;
    const refreshed = officialAuth('first', 'refreshed-access'); await writeFile(path, refreshed);
    const preview = await accounts.preview(id); await config.apply(preview.token);
    expect(await readFile(path, 'utf8')).toBe(refreshed); const account = (await store.read()).officialAccounts[0]!;
    expect(store.vault.reveal(account.sealedAuth)).toBe(refreshed); expect(account.syncedAt).toBeDefined(); expect(JSON.stringify(await accounts.state())).not.toContain('refreshed-access');
  });
  it('切走再切回账号时保留离开前的新令牌，并同步另一个账号', async () => {
    const { store, config, home, accounts } = await setup(); const path = join(home, 'auth.json');
    await writeFile(path, officialAuth('first', 'old-first')); await accounts.capture('账号一'); await writeFile(path, officialAuth('second', 'old-second')); await accounts.capture('账号二');
    const data = await store.read(); const first = data.officialAccounts.find((entry) => entry.name === '账号一')!; const second = data.officialAccounts.find((entry) => entry.name === '账号二')!;
    const refreshed = officialAuth('first', 'new-first'); await writeFile(path, refreshed); const switchToSecond = await accounts.preview(second.id); await config.apply(switchToSecond.token);
    expect(store.vault.reveal((await store.read()).officialAccounts.find((entry) => entry.id === first.id)!.sealedAuth)).toBe(refreshed);
    const secondRefresh = officialAuth('second', 'new-second'); await writeFile(path, secondRefresh); const switchToFirst = await accounts.preview(first.id); await config.apply(switchToFirst.token); expect(await readFile(path, 'utf8')).toBe(refreshed);
    expect(store.vault.reveal((await store.read()).officialAccounts.find((entry) => entry.id === second.id)!.sealedAuth)).toBe(secondRefresh);
  });
  it('同一 workspace 不同用户不会串号，也不自动保存陌生身份', async () => {
    const { store, home, accounts } = await setup(); const path = join(home, 'auth.json'); const original = officialAuth('shared'); await writeFile(path, original); await accounts.capture('原用户');
    const other = JSON.parse(officialAuth('shared', 'other-user-access')) as { tokens: { id_token: string } }; const payload = JSON.parse(Buffer.from(other.tokens.id_token.split('.')[1]!, 'base64url').toString('utf8')) as Record<string, unknown>; payload.sub = 'different-user'; other.tokens.id_token = `fixture.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.not-real`; await writeFile(path, JSON.stringify(other));
    expect(await accounts.syncCurrent()).toBe(false); expect((await store.read()).officialAccounts).toHaveLength(1); expect(store.vault.reveal((await store.read()).officialAccounts[0]!.sealedAuth)).toBe(original);
  });
  it('第三方服务商切换也同步当前已保存的官方身份，但不修改 auth.json', async () => {
    const { store, config, home, accounts } = await setup(); const path = join(home, 'auth.json'); await writeFile(path, officialAuth()); await accounts.capture('当前账号');
    await store.saveProvider({ name: '中转', baseUrl: 'https://relay.example.com', models: { codex: 'model', claude: '' }, targets: ['codex'], apiKey: 'fixture-key' }); const id = (await store.read()).providers[0]!.id;
    const refreshed = officialAuth('work-account', 'new-disk-access'); await writeFile(path, refreshed); const preview = await config.preview('codex', id); await config.apply(preview.token);
    expect(await readFile(path, 'utf8')).toBe(refreshed); expect(store.vault.reveal((await store.read()).officialAccounts[0]!.sealedAuth)).toBe(refreshed);
  });
  it('第三方预览后官方认证刷新时拒绝旧切换，防止采纳过期内容', async () => {
    const { store, config, home, accounts } = await setup(); const path = join(home, 'auth.json'); await writeFile(path, officialAuth()); await accounts.capture('账号');
    await store.saveProvider({ name: '中转', baseUrl: 'https://relay.example.com', models: { codex: 'model', claude: '' }, targets: ['codex'], apiKey: 'fixture-key' }); const preview = await config.preview('codex', (await store.read()).providers[0]!.id);
    const refreshed = officialAuth('work-account', 'new-after-preview'); await writeFile(path, refreshed); await expect(config.apply(preview.token)).rejects.toThrow('重新预览'); expect((await store.read()).backups).toHaveLength(0); expect(await readFile(path, 'utf8')).toBe(refreshed);
  });
  it('状态刷新只读，显式同步失败不丢失原快照或改动认证文件', async () => {
    const { store, home, accounts } = await setup(); const path = join(home, 'auth.json'); const original = officialAuth(); await writeFile(path, original); await accounts.capture('账号'); const refreshed = officialAuth('work-account', 'new-to-sync'); await writeFile(path, refreshed);
    const before = await readFile(store.path, 'utf8'); await accounts.state(); expect(await readFile(store.path, 'utf8')).toBe(before);
    vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('模拟同步落盘失败')); await expect(accounts.syncCurrent()).rejects.toThrow('落盘'); expect(await readFile(store.path, 'utf8')).toBe(before); expect(await readFile(path, 'utf8')).toBe(refreshed);
  });
  it('缺少稳定用户身份时拒绝保存，而不是退化为仅按 workspace 匹配', async () => {
    const { home, accounts } = await setup(); const auth = JSON.parse(officialAuth()) as { tokens: { id_token: string } }; auth.tokens.id_token = `fixture.${Buffer.from(JSON.stringify({ email: 'unknown@example.com' })).toString('base64url')}.not-real`; await writeFile(join(home, 'auth.json'), JSON.stringify(auth)); await expect(accounts.capture('无身份')).rejects.toThrow('稳定用户身份');
  });
});
