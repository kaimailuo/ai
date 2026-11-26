import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { parse, type TomlTable } from 'smol-toml';
import { z } from 'zod';
import type { SwitchPreview, ToolId } from '../../shared/types';
import { digest, readText, replaceContent, withFileLocks } from './files';
import { Store, type Database, type StoredBackup, type StoredProvider } from './store';
import { objectValue, readJson } from './json';
import { renderDesktopChanges } from './desktop';
import { modelFor } from '../../shared/tool-info';
import { editToml } from './toml-edit';
export { objectValue, readJson } from './json';

export interface FileChange { path: string; before: string | null; after: string | null }
interface Guard { path: string; before: string | null }
interface Pending { result: SwitchPreview; changes: FileChange[]; guards: Guard[]; validate(database: Database): void }
export interface StageInput { tool: ToolId; providerName: string; model: string; files: FileChange[]; guards?: Guard[]; changes: string[]; validate(database: Database): void }
const payloadSchema = z.array(z.object({ path: z.string(), before: z.string().nullable(), after: z.string().nullable() })).min(1).max(8);
export function apiBase(baseUrl: string): string { return /\/v1$/.test(baseUrl) ? baseUrl : `${baseUrl}/v1`; }
export function renderCodex(before: string | null, provider: StoredProvider, key: string): string {
  let data: TomlTable;
  try { data = before === null ? {} : parse(before); } catch { throw new Error('Codex TOML 配置无法解析，原文件保持不变'); }
  const providers = data.model_providers ?? {};
  if (!providers || typeof providers !== 'object' || Array.isArray(providers) || providers instanceof Date) throw new Error('model_providers 配置不是有效表格');
  const id = `modeldock_${provider.id.replaceAll('-', '')}`;
  const table = providers as TomlTable;
  if (table[id]) {
    const existing = table[id];
    if (!existing || typeof existing !== 'object' || Array.isArray(existing) || existing instanceof Date || existing.name !== `ModelDock · ${provider.id}`) throw new Error('ModelDock 配置标识已被其他配置占用');
  }
  const values = { name: `ModelDock · ${provider.id}`, base_url: apiBase(provider.baseUrl), wire_api: 'responses', experimental_bearer_token: key };
  table[id] = { ...(table[id] as TomlTable | undefined), ...values };
  data.model_providers = table;
  data.model_provider = id;
  data.model = provider.models.codex;
  return editToml(before, { model_provider: id, model: provider.models.codex }, [{ path: ['model_providers', id], values }], data);
}
export function renderClaude(before: string | null, provider: StoredProvider, key: string): string {
  const data = readJson(before, 'Claude settings');
  const env = data.env === undefined ? {} : { ...objectValue(data.env, 'Claude env') };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  env.ANTHROPIC_BASE_URL = provider.baseUrl.replace(/\/v1$/, '');
  env[provider.anthropicAuth === 'x-api-key' ? 'ANTHROPIC_API_KEY' : 'ANTHROPIC_AUTH_TOKEN'] = key;
  env.ANTHROPIC_MODEL = provider.models.claude;
  data.env = env;
  data.model = provider.models.claude;
  return JSON.stringify(data, null, 2) + '\n';
}

export class ConfigService {
  private readonly pending = new Map<string, Pending>();
  private syncCodexAuth: ((database: Database, auth: string | null, config: string | null) => void) | null = null;
  constructor(private readonly store: Store) {}
  setCodexAuthSync(sync: (database: Database, auth: string | null, config: string | null) => void): void { this.syncCodexAuth = sync; }
  invalidate(): void { this.pending.clear(); }
  async stage(input: StageInput): Promise<SwitchPreview> {
    if ((await this.store.read()).pendingOperation) throw new Error('请先恢复未完成的配置操作');
    const result: SwitchPreview = { token: randomUUID(), tool: input.tool, providerName: input.providerName, model: input.model, files: input.files.map((file) => ({ path: file.path, existed: file.before !== null })), changes: input.changes, expiresAt: new Date(Date.now() + 120_000).toISOString() };
    for (const [token, entry] of this.pending) if (Date.parse(entry.result.expiresAt) < Date.now()) this.pending.delete(token);
    if (this.pending.size >= 20) this.pending.clear();
    this.pending.set(result.token, { result, changes: input.files, guards: input.guards ?? [], validate: input.validate });
    return result;
  }
  async preview(tool: ToolId, providerId: string): Promise<SwitchPreview> {
    const database = await this.store.read();
    const provider = database.providers.find((entry) => entry.id === providerId);
    if (!provider || !provider.targets.includes(tool)) throw new Error('服务商不支持所选工具');
    const key = this.store.vault.reveal(provider.sealedKey);
    const home = tool === 'codex' ? database.settings.codexHome : tool === 'claude' ? database.settings.claudeHome : database.settings.claudeDesktopHome;
    const files: FileChange[] = tool === 'claudeDesktop' ? await renderDesktopChanges(database.settings, provider, key) : [];
    if (tool !== 'claudeDesktop') { const path = join(home, tool === 'codex' ? 'config.toml' : 'settings.json'); const before = await readText(path); files.push({ path, before, after: tool === 'codex' ? renderCodex(before, provider, key) : renderClaude(before, provider, key) }); }
    const fingerprint = digest(JSON.stringify(provider));
    const authPath = join(database.settings.codexHome, 'auth.json');
    const guards = tool === 'codex' ? [{ path: authPath, before: await readText(authPath) }] : [];
    return this.stage({ tool, providerName: provider.name, model: modelFor(provider.models, tool), files, guards, changes: [`接入 ${provider.name} · ${provider.baseUrl}`, `默认模型设为 ${modelFor(provider.models, tool)}`, '保存加密的原配置备份；保留其他配置字段', ...(tool === 'codex' ? ['写入独立 Responses 服务商；不修改官方 auth.json', '切换前采纳同一已保存官方身份的最新磁盘凭据', '仅局部编辑受管理字段，保留无关配置、注释和排版'] : tool === 'claude' ? ['按所选认证方式更新 Anthropic 环境配置，并移除冲突凭据'] : ['保存独立第三方推理 profile，更新已应用的配置标识', '需要完全退出并重启 Claude Desktop；MDM 管理配置优先'])], validate: (latest) => {
      const current = latest.providers.find((entry) => entry.id === providerId);
      const currentHome = tool === 'codex' ? latest.settings.codexHome : tool === 'claude' ? latest.settings.claudeHome : latest.settings.claudeDesktopHome;
      if (!current || digest(JSON.stringify(current)) !== fingerprint || currentHome !== home || (tool === 'claudeDesktop' && latest.settings.claudeDesktopOfficialHome !== database.settings.claudeDesktopOfficialHome)) throw new Error('服务商或目录已变更，请重新预览');
    } });
  }
  async apply(token: string): Promise<void> {
    const preview = this.pending.get(token);
    this.pending.delete(token);
    if (!preview || Date.parse(preview.result.expiresAt) < Date.now()) throw new Error('预览已过期，请重新预览');
    if (!preview.changes.length) throw new Error('预览没有配置文件');
    await withFileLocks([...preview.changes, ...preview.guards].map((change) => change.path), () => this.store.update(async (database, transaction) => {
      if (database.pendingOperation) throw new Error('请先恢复未完成的配置操作');
      preview.validate(database);
      for (const change of [...preview.changes, ...preview.guards]) if (digest(await readText(change.path)) !== digest(change.before)) throw new Error('配置或认证已被其他程序修改，请重新预览');
      if (preview.result.tool === 'codex' && this.syncCodexAuth) {
        const authPath = join(database.settings.codexHome, 'auth.json'); const configPath = join(database.settings.codexHome, 'config.toml');
        const auth = [...preview.changes, ...preview.guards].find((change) => change.path === authPath)?.before ?? null;
        this.syncCodexAuth(database, auth, preview.changes.find((change) => change.path === configPath)?.before ?? null);
      }
      const backup: StoredBackup = { id: randomUUID(), tool: preview.result.tool, providerName: preview.result.providerName, createdAt: new Date().toISOString(), restored: false, paths: preview.changes.map((change) => change.path), payload: this.store.vault.seal(JSON.stringify(preview.changes)), afterDigests: Object.fromEntries(preview.changes.map((change) => [change.path, digest(change.after)])) };
      // 先持久化恢复信息，再触碰目标配置；状态落盘失败不会造成无备份写入。
      database.backups.unshift(backup);
      database.pendingOperation = { backupId: backup.id, action: 'apply' };
      await this.store.persist(database);
      transaction.onRollback(async () => {
        await this.revert(preview.changes, 'before'); backup.restored = true; database.pendingOperation = null; await this.store.persist(database);
      });
      for (const change of preview.changes) {
        for (const guard of preview.guards) if (digest(await readText(guard.path)) !== digest(guard.before)) throw new Error('官方认证在切换前发生变化，请重新预览');
        if (digest(await readText(change.path)) !== digest(change.before)) throw new Error('配置在写入前发生变化，请重新预览');
        await replaceContent(change.path, change.after);
      }
      database.pendingOperation = null;
    }));
  }
  async restore(id: string): Promise<void> {
    const initial = (await this.store.read()).backups.find((backup) => backup.id === id);
    if (!initial || !initial.paths[0]) throw new Error('备份不存在');
    await withFileLocks(initial.paths, () => this.store.update(async (database, transaction) => {
      if (database.pendingOperation) throw new Error('请先恢复未完成的配置操作');
      const backup = database.backups.find((item) => item.id === id);
      if (!backup || backup.restored) throw new Error('此备份已恢复或不存在');
      const changes = payloadSchema.parse(JSON.parse(this.store.vault.reveal(backup.payload)));
      if (changes.length !== backup.paths.length || changes.some((change, index) => change.path !== backup.paths[index])) throw new Error('备份文件清单校验失败');
      for (const change of changes) if (digest(await readText(change.path)) !== backup.afterDigests[change.path]) throw new Error('当前配置已在此备份之后发生变化，拒绝覆盖。请先恢复最新的备份');
      database.pendingOperation = { backupId: backup.id, action: 'restore' }; await this.store.persist(database);
      transaction.onRollback(async () => {
        await this.revert(changes, 'after'); backup.restored = false; database.pendingOperation = null; await this.store.persist(database);
      });
      for (const change of changes) {
        if (digest(await readText(change.path)) !== backup.afterDigests[change.path]) throw new Error('配置在恢复前发生变化，拒绝覆盖');
        await replaceContent(change.path, change.before);
      }
      backup.restored = true;
      database.pendingOperation = null;
    }));
    this.invalidate();
  }
  private async revert(changes: FileChange[], target: 'before' | 'after'): Promise<void> {
    for (const change of changes) { const current = digest(await readText(change.path)); if (current !== digest(change.before) && current !== digest(change.after)) throw new Error('恢复前配置被外部修改，已停止覆盖'); }
    for (const change of [...changes].reverse()) if (digest(await readText(change.path)) !== digest(change[target])) await replaceContent(change.path, change[target]);
  }
  async recover(): Promise<void> {
    const initial = await this.store.read(); const operation = initial.pendingOperation;
    if (!operation) return;
    const backup = initial.backups.find((entry) => entry.id === operation.backupId);
    if (!backup) throw new Error('缺少未完成操作的备份，请保留状态文件并检查');
    await withFileLocks(backup.paths, () => this.store.update(async (database) => {
      if (JSON.stringify(database.pendingOperation) !== JSON.stringify(operation)) throw new Error('恢复状态已变化，请刷新');
      const changes = payloadSchema.parse(JSON.parse(this.store.vault.reveal(backup.payload)));
      if (changes.some((change, index) => change.path !== backup.paths[index]) || changes.length !== backup.paths.length) throw new Error('备份清单校验失败');
      await this.revert(changes, operation.action === 'apply' ? 'before' : 'after');
      const current = database.backups.find((entry) => entry.id === backup.id); if (!current) throw new Error('备份已变化');
      current.restored = operation.action === 'apply'; database.pendingOperation = null;
    }));
    this.invalidate();
  }
}
