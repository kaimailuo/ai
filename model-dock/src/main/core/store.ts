import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve, isAbsolute } from 'node:path';
import { z } from 'zod';
import type { Backup, OfficialAccount, Provider, ProviderInput, Settings, SettingsInput, Skill } from '../../shared/types';
import { providerSchema, settingsSchema } from '../../shared/validation';
import { atomicWrite, readText, withFileLock } from './files';

export interface Vault { available(): boolean; seal(value: string): string; reveal(value: string): string }
export interface StoredProvider extends Omit<Provider, 'hasKey' | 'keyHint'> { sealedKey: string; keyHint: string }
export interface StoredSkill extends Omit<Skill, 'modified'> { fingerprint: string }
export interface StoredBackup extends Backup { payload: string; afterDigests: Record<string, string> }
export interface StoredAccount extends Omit<OfficialAccount, 'current'> { identity: string; sealedAuth: string; revision: string }
export interface PendingOperation { backupId: string; action: 'apply' | 'restore' }
export interface Database { schema: 1; providers: StoredProvider[]; settings: Settings; backups: StoredBackup[]; skills: StoredSkill[]; officialAccounts: StoredAccount[]; pendingOperation: PendingOperation | null }
export interface Transaction { onRollback(action: () => Promise<void>): void }
const databaseSchema = z.object({
  schema: z.literal(1),
  providers: z.array(z.object({ id: z.string().uuid(), name: z.string(), baseUrl: z.string(), models: z.object({ codex: z.string(), claude: z.string(), claudeDesktop: z.string().optional() }), targets: z.array(z.enum(['codex', 'claude', 'claudeDesktop'])), anthropicAuth: z.enum(['bearer', 'x-api-key']).default('bearer'), updatedAt: z.string(), sealedKey: z.string(), keyHint: z.string() })),
  settings: settingsSchema,
  backups: z.array(z.object({ id: z.string().uuid(), tool: z.enum(['codex', 'claude', 'claudeDesktop']), providerName: z.string(), createdAt: z.string(), restored: z.boolean(), paths: z.array(z.string()), payload: z.string(), afterDigests: z.record(z.string()) })),
  skills: z.array(z.object({ id: z.string().uuid(), name: z.string(), description: z.string(), target: z.enum(['codex', 'claude']), path: z.string(), installedAt: z.string(), fingerprint: z.string() })),
  officialAccounts: z.array(z.object({ id: z.string().uuid(), name: z.string(), email: z.string(), accountHint: z.string(), plan: z.string(), model: z.string().nullable(), expiresAt: z.string().nullable(), capturedAt: z.string(), syncedAt: z.string().optional(), identity: z.string(), sealedAuth: z.string(), revision: z.string() })).default([]),
  pendingOperation: z.object({ backupId: z.string().uuid(), action: z.enum(['apply', 'restore']) }).nullable().default(null),
});

export class Store {
  readonly path: string;
  constructor(readonly root: string, readonly vault: Vault, private readonly home = homedir()) { this.path = join(root, 'state.json'); }
  defaultSettings(): Settings {
    const desktop = process.platform === 'darwin' ? join(this.home, 'Library', 'Application Support', 'Claude-3p') : process.platform === 'win32' ? join(this.home, 'AppData', 'Local', 'Claude-3p') : join(this.home, '.config', 'Claude-3p');
    const official = process.platform === 'win32' ? join(this.home, 'AppData', 'Roaming', 'Claude') : desktop.slice(0, -3);
    return { codexHome: join(this.home, '.codex'), claudeHome: join(this.home, '.claude'), claudeDesktopHome: desktop, claudeDesktopOfficialHome: official, claudeDesktopAppPath: process.platform === 'darwin' ? '/Applications/Claude.app' : '' };
  }
  async read(): Promise<Database> {
    const content = await readText(this.path, 64 * 1024 * 1024);
    if (content === null) return { schema: 1, providers: [], settings: this.defaultSettings(), backups: [], skills: [], officialAccounts: [], pendingOperation: null };
    try { const data = databaseSchema.parse(JSON.parse(content)); return { ...data, settings: { ...this.defaultSettings(), ...data.settings } }; } catch { throw new Error('本地状态文件格式不正确，已停止写入。请保留原文件并检查'); }
  }
  async persist(data: Database): Promise<void> {
    const content = JSON.stringify(data, null, 2);
    if (Buffer.byteLength(content) > 64 * 1024 * 1024) throw new Error('本地状态与备份已超过 64 MB，请保留状态副本后整理旧备份');
    await atomicWrite(this.path, content);
  }
  async update<T>(action: (database: Database, transaction: Transaction) => T | Promise<T>): Promise<T> {
    return withFileLock(this.path, async () => {
      const data = await this.read();
      const rollbacks: (() => Promise<void>)[] = [];
      try { const result = await action(data, { onRollback: (callback) => rollbacks.push(callback) }); await this.persist(data); return result; }
      catch (error) {
        let rollbackFailed = false;
        for (const rollback of rollbacks.reverse()) try { await rollback(); } catch { rollbackFailed = true; }
        if (rollbackFailed) throw new Error('保存失败且部分文件回滚未完成，请保留配置和备份并检查本地目录');
        throw error;
      }
    });
  }
  publicProvider(value: StoredProvider): Provider { const { sealedKey, ...provider } = value; return { ...provider, hasKey: Boolean(sealedKey) }; }
  async saveProvider(input: ProviderInput): Promise<void> {
    const value = providerSchema.parse(input);
    await this.update((database) => {
      const previous = value.id ? database.providers.find((provider) => provider.id === value.id) : undefined;
      if (value.id && !previous) throw new Error('服务商已被删除，请刷新');
      const key = value.apiKey;
      if (!previous && !key) throw new Error('首次添加服务商需要填写 API Key');
      if (key && !this.vault.available()) throw new Error('系统加密服务不可用，暂不能保存 Key');
      const provider: StoredProvider = { id: previous?.id ?? randomUUID(), name: value.name, baseUrl: value.baseUrl.replace(/\/+$/, ''), models: value.models, targets: [...new Set(value.targets)], anthropicAuth: value.anthropicAuth ?? previous?.anthropicAuth ?? 'bearer', sealedKey: key ? this.vault.seal(key) : previous?.sealedKey ?? '', keyHint: key ? `•••• ${key.slice(-4)}` : previous?.keyHint ?? '', updatedAt: new Date().toISOString() };
      if (previous) database.providers.splice(database.providers.indexOf(previous), 1, provider); else database.providers.push(provider);
    });
  }
  async saveSettings(settings: SettingsInput): Promise<void> {
    const value = { ...(await this.read()).settings, ...settingsSchema.parse(settings) };
    for (const path of [value.codexHome, value.claudeHome, value.claudeDesktopHome, value.claudeDesktopOfficialHome]) if (!isAbsolute(path) || resolve(path) === resolve(this.home) || path === '/') throw new Error('请选择独立的绝对配置目录，不要使用根目录或用户主目录');
    if (value.claudeDesktopAppPath && !isAbsolute(value.claudeDesktopAppPath)) throw new Error('桌面应用程序位置必须是绝对路径');
    if (new Set([value.codexHome, value.claudeHome, value.claudeDesktopHome, value.claudeDesktopOfficialHome].map((path) => resolve(path))).size !== 4) throw new Error('不同工具和 Desktop 模式需要使用独立配置目录');
    await this.update((data) => { if (data.pendingOperation) throw new Error('请先恢复未完成的配置操作'); data.settings = { codexHome: resolve(value.codexHome), claudeHome: resolve(value.claudeHome), claudeDesktopHome: resolve(value.claudeDesktopHome), claudeDesktopOfficialHome: resolve(value.claudeDesktopOfficialHome), claudeDesktopAppPath: value.claudeDesktopAppPath ? resolve(value.claudeDesktopAppPath) : '' }; });
  }
}
