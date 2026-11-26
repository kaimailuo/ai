import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { parse, type TomlTable } from 'smol-toml';
import { z } from 'zod';
import type { OfficialAccountState, SwitchPreview } from '../../shared/types';
import { accountNameSchema } from '../../shared/validation';
import { ConfigService, type FileChange } from './config';
import { digest, readText, withFileLocks } from './files';
import { objectValue } from './json';
import { Store, type Database } from './store';
import { editToml } from './toml-edit';

const tokenSchema = z.string().min(1).max(64 * 1024);
const authSchema = z.object({ auth_mode: z.literal('chatgpt').optional(), OPENAI_API_KEY: z.null().optional(), tokens: z.object({ id_token: tokenSchema, access_token: tokenSchema, refresh_token: tokenSchema, account_id: z.string().min(1).max(512) }).passthrough() }).passthrough();
interface Identity { identity: string; email: string; accountHint: string; plan: string; expiresAt: string | null }
function claims(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.'); if (parts.length !== 3 || !parts[1]) throw new Error('官方账号 ID Token 格式不正确');
  try { return objectValue(JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')), 'ID Token claims'); } catch { throw new Error('官方账号 ID Token 无法解析'); }
}
export function inspectOfficialAuth(content: string): Identity {
  let value: z.infer<typeof authSchema>;
  try { value = authSchema.parse(JSON.parse(content)); } catch { throw new Error('未找到有效的 ChatGPT 官方登录文件；API Key 登录不能保存为官方账号'); }
  const token = claims(value.tokens.id_token);
  if (typeof token.sub !== 'string' || !token.sub.trim()) throw new Error('官方认证缺少稳定用户身份，拒绝保存或同步');
  const profile = token['https://api.openai.com/profile']; const identity = token['https://api.openai.com/auth'];
  const accountClaims = identity && typeof identity === 'object' && !Array.isArray(identity) ? identity as Record<string, unknown> : {};
  const profileClaims = profile && typeof profile === 'object' && !Array.isArray(profile) ? profile as Record<string, unknown> : {};
  const email = typeof token.email === 'string' ? token.email : typeof profileClaims.email === 'string' ? profileClaims.email : '邮箱未提供';
  const plan = typeof accountClaims.chatgpt_plan_type === 'string' ? accountClaims.chatgpt_plan_type : '套餐未提供';
  const expiration = typeof token.exp === 'number' && Number.isFinite(token.exp) && token.exp > 0 && token.exp < 8_640_000_000_000 ? new Date(token.exp * 1000).toISOString() : null;
  return { identity: digest(`${value.tokens.account_id}\0${token.sub}`), email: email.slice(0, 256), accountHint: `•••• ${value.tokens.account_id.slice(-6)}`, plan: plan.slice(0, 80), expiresAt: expiration };
}
function codexConfig(content: string | null): TomlTable {
  try { return content === null ? {} : parse(content); } catch { throw new Error('Codex 配置无法解析，原文件保持不变'); }
}
function storageMode(config: TomlTable): string { return typeof config.cli_auth_credentials_store === 'string' ? config.cli_auth_credentials_store : 'file'; }
function requireFileMode(config: TomlTable): void { if (storageMode(config) !== 'file') throw new Error('官方账号管理当前只支持 file 存储模式，请先通过 Codex 设置文件模式并重新登录'); }
export function renderOfficialConfig(content: string | null, model: string | null): string {
  const config = codexConfig(content); requireFileMode(config);
  config.model_provider = 'openai'; config.cli_auth_credentials_store = 'file';
  delete config.openai_base_url;
  if (config.model_providers !== undefined) { const providers = objectValue(config.model_providers, 'model_providers'); delete providers.openai; }
  if (model) config.model = model; else delete config.model;
  return editToml(content, { model_provider: 'openai', cli_auth_credentials_store: 'file', openai_base_url: null, model }, [{ path: ['model_providers', 'openai'], values: null }], config);
}
export class AccountService {
  constructor(private readonly store: Store, private readonly config: ConfigService) {
    config.setCodexAuthSync((data, auth, content) => { this.syncInto(data, auth, content); });
  }
  private syncInto(data: Database, content: string | null, configContent: string | null): boolean {
    if (!content || storageMode(codexConfig(configContent)) !== 'file') return false;
    let identity: Identity;
    try { identity = inspectOfficialAuth(content); } catch { return false; }
    const account = data.officialAccounts.find((entry) => entry.identity === identity.identity);
    if (!account || digest(this.store.vault.reveal(account.sealedAuth)) === digest(content)) return false;
    Object.assign(account, identity, { sealedAuth: this.store.vault.seal(content), revision: randomUUID(), syncedAt: new Date().toISOString() });
    return true;
  }
  async syncCurrent(): Promise<boolean> {
    const home = (await this.store.read()).settings.codexHome; const authPath = join(home, 'auth.json'); const configPath = join(home, 'config.toml');
    return withFileLocks([authPath, configPath], () => this.store.update(async (data) => {
      if (data.pendingOperation) throw new Error('请先恢复未完成的配置操作');
      if (data.settings.codexHome !== home) throw new Error('Codex 目录已变化，请重新同步');
      const auth = await readText(authPath); const content = await readText(configPath); const changed = this.syncInto(data, auth, content);
      if (digest(await readText(authPath)) !== digest(auth) || digest(await readText(configPath)) !== digest(content)) throw new Error('官方认证或配置在同步时发生变化，请重试');
      return changed;
    }));
  }
  async state(): Promise<OfficialAccountState> {
    const data = await this.store.read();
    let currentIdentity: string | null = null; let currentName: string | null = null; let mode = 'file'; let message: string | null = null;
    try {
      const config = codexConfig(await readText(join(data.settings.codexHome, 'config.toml'))); mode = storageMode(config);
      if (mode !== 'file') message = '当前认证使用系统凭据或其他模式，账号快照操作已禁用';
      else {
        const content = await readText(join(data.settings.codexHome, 'auth.json'));
        if (content) { const identity = inspectOfficialAuth(content); currentIdentity = (!config.model_provider || config.model_provider === 'openai') && !config.openai_base_url ? identity.identity : null; currentName = currentIdentity ? identity.email : null; }
        else message = '先在 Codex CLI 完成 ChatGPT 官方登录，再保存当前账号';
      }
    } catch (error) { message = error instanceof Error ? error.message : '无法读取当前官方登录'; }
    return { accounts: data.officialAccounts.map(({ identity, sealedAuth: _auth, revision: _revision, ...entry }) => ({ ...entry, current: identity === currentIdentity })), currentName, storageMode: mode, message };
  }
  async capture(name: string): Promise<void> {
    const label = accountNameSchema.parse(name); const initial = await this.store.read(); const home = initial.settings.codexHome;
    const authPath = join(home, 'auth.json'); const configPath = join(home, 'config.toml');
    await withFileLocks([authPath, configPath], () => this.store.update(async (data) => {
      if (data.pendingOperation) throw new Error('请先恢复未完成的配置操作');
      if (data.settings.codexHome !== home) throw new Error('Codex 目录已变化，请重新保存');
      const content = await readText(authPath); if (!content) throw new Error('未找到 auth.json，请先完成官方登录');
      const config = codexConfig(await readText(configPath)); requireFileMode(config);
      const identity = inspectOfficialAuth(content);
      const previous = data.officialAccounts.find((account) => account.identity === identity.identity);
      const model = (!config.model_provider || config.model_provider === 'openai') && typeof config.model === 'string' ? config.model : null;
      const account = { id: previous?.id ?? randomUUID(), name: label, ...identity, model, sealedAuth: this.store.vault.seal(content), revision: randomUUID(), capturedAt: new Date().toISOString() };
      if (previous) data.officialAccounts.splice(data.officialAccounts.indexOf(previous), 1, account); else data.officialAccounts.push(account);
    }));
    this.config.invalidate();
  }
  async rename(id: string, name: string): Promise<void> {
    const label = accountNameSchema.parse(name);
    await this.store.update((data) => { const account = data.officialAccounts.find((entry) => entry.id === id); if (!account) throw new Error('账号已删除'); account.name = label; account.revision = randomUUID(); });
    this.config.invalidate();
  }
  async remove(id: string): Promise<void> { await this.store.update((data) => { data.officialAccounts = data.officialAccounts.filter((entry) => entry.id !== id); }); this.config.invalidate(); }
  async preview(id: string): Promise<SwitchPreview> {
    if (!(await this.store.read()).officialAccounts.some((entry) => entry.id === id)) throw new Error('账号已删除');
    await this.syncCurrent();
    const data = await this.store.read(); const account = data.officialAccounts.find((entry) => entry.id === id); if (!account) throw new Error('账号已删除');
    const home = data.settings.codexHome; const configPath = join(home, 'config.toml'); const authPath = join(home, 'auth.json');
    const before = await readText(configPath); const authBefore = await readText(authPath); const auth = this.store.vault.reveal(account.sealedAuth);
    if (inspectOfficialAuth(auth).identity !== account.identity) throw new Error('账号快照身份校验失败');
    const files: FileChange[] = [{ path: configPath, before, after: renderOfficialConfig(before, account.model) }, { path: authPath, before: authBefore, after: auth }];
    return this.config.stage({ tool: 'codex', providerName: `官方账号 · ${account.name}`, model: account.model ?? 'Codex 官方默认模型', files, changes: [`恢复 ${account.name} 的官方认证快照`, '已检查并同步同一已保存身份的最新磁盘凭据', '切换到原生 openai provider，清除官方地址的自定义覆盖', '认证文件使用 file 模式；配置与认证同时加密备份', '保留其他配置、TOML 注释和排版；重启后由官方 CLI 刷新令牌', ...(account.expiresAt && Date.parse(account.expiresAt) < Date.now() ? ['此快照的 ID Token 已过期，能否续期取决于官方登录状态'] : [])], validate: (latest) => {
      const current = latest.officialAccounts.find((entry) => entry.id === id);
      if (!current || current.revision !== account.revision || latest.settings.codexHome !== home) throw new Error('账号或目录已变化，请重新预览');
    } });
  }
}
