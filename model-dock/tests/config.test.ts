import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { parse } from 'smol-toml';
import { Store, type Vault } from '../src/main/core/store';
import { ConfigService } from '../src/main/core/config';
import { providerSchema } from '../src/shared/validation';

const roots: string[] = [];
export function testVault(): Vault {
  const key = randomBytes(32);
  return {
    available: () => true,
    seal(value) { const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv); const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]); return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'); },
    reveal(value) { const buffer = Buffer.from(value, 'base64'); const decipher = createDecipheriv('aes-256-gcm', key, buffer.subarray(0, 12)); decipher.setAuthTag(buffer.subarray(12, 28)); return Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString('utf8'); },
  };
}
async function setup(): Promise<{ root: string; store: Store; config: ConfigService; id: string }> {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'modeldock-test-')); roots.push(root);
  const store = new Store(join(root, 'data'), testVault(), join(root, 'home'));
  await store.saveProvider({ name: '测试服务', baseUrl: 'https://example.com', models: { codex: 'gpt-test', claude: 'claude-test' }, targets: ['codex', 'claude'], apiKey: 'sk-fixture-secret-1234' });
  const id = (await store.read()).providers[0]?.id;
  if (!id) throw new Error('测试服务商缺失');
  return { root, store, config: new ConfigService(store), id };
}
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

describe('配置切换与恢复', () => {
  it('预览不写文件或暴露 Key，切换保留其他 TOML 字段，恢复保留原始注释', async () => {
    const { store, config, id } = await setup();
    const data = await store.read(); const path = join(data.settings.codexHome, 'config.toml');
    await mkdir(data.settings.codexHome, { recursive: true });
    const before = '# 我的配置\nmodel = "original"\napproval_policy = "on-request"\n[projects."/work"]\ntrust_level = "trusted"\n';
    await writeFile(path, before);
    const preview = await config.preview('codex', id);
    expect(await readFile(path, 'utf8')).toBe(before);
    expect(JSON.stringify(preview)).not.toContain('sk-fixture-secret');
    await config.apply(preview.token);
    expect(await readFile(path, 'utf8')).toContain('# 我的配置');
    const active = parse(await readFile(path, 'utf8'));
    expect(active.model).toBe('gpt-test'); expect(active.approval_policy).toBe('on-request'); expect(active.projects).toEqual({ '/work': { trust_level: 'trusted' } });
    const persisted = await readFile(store.path, 'utf8'); expect(persisted).not.toContain('sk-fixture-secret'); expect(persisted).not.toContain('我的配置');
    const backup = (await store.read()).backups[0]; if (!backup) throw new Error('备份缺失');
    await config.restore(backup.id); expect(await readFile(path, 'utf8')).toBe(before);
  });
  it('拒绝覆盖预览后被修改的文件', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id);
    const home = (await store.read()).settings.codexHome; await mkdir(home, { recursive: true });
    await writeFile(join(home, 'config.toml'), 'model = "other-process"');
    await expect(config.apply(preview.token)).rejects.toThrow('重新预览');
    expect(await readFile(join(home, 'config.toml'), 'utf8')).toContain('other-process');
    expect((await store.read()).backups).toHaveLength(0);
  });
  it('Claude 切换保留权限和其他环境变量，移除冲突 Key，恢复原文件', async () => {
    const { store, config, id } = await setup(); const home = (await store.read()).settings.claudeHome; await mkdir(home, { recursive: true });
    const path = join(home, 'settings.json'); const original = JSON.stringify({ permissions: { allow: ['Read'] }, env: { CUSTOM: 'keep', ANTHROPIC_API_KEY: 'old' }, model: 'old' });
    await writeFile(path, original); const preview = await config.preview('claude', id); await config.apply(preview.token);
    const result: Record<string, unknown> = JSON.parse(await readFile(path, 'utf8'));
    expect(result.permissions).toEqual({ allow: ['Read'] }); expect(result.env).toEqual({ CUSTOM: 'keep', ANTHROPIC_BASE_URL: 'https://example.com', ANTHROPIC_AUTH_TOKEN: 'sk-fixture-secret-1234', ANTHROPIC_MODEL: 'claude-test' });
    const backup = (await store.read()).backups[0]; if (!backup) throw new Error('备份缺失'); await config.restore(backup.id);
    expect(await readFile(path, 'utf8')).toBe(original);
  });
  it('恢复原先不存在的文件会删除生成文件', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id); await config.apply(preview.token);
    const backup = (await store.read()).backups[0]; if (!backup) throw new Error('备份缺失'); await config.restore(backup.id);
    await expect(readFile(preview.files[0]!.path)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('恢复拒绝覆盖后来新增的用户修改', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id); await config.apply(preview.token);
    await writeFile(preview.files[0]!.path, 'model = "user-edit"');
    await expect(config.restore((await store.read()).backups[0]!.id)).rejects.toThrow('拒绝覆盖');
    expect(await readFile(preview.files[0]!.path, 'utf8')).toContain('user-edit');
  });
  it('拒绝写入符号链接和无效配置', async () => {
    const { root, store, config, id } = await setup(); const home = (await store.read()).settings.codexHome; await mkdir(home, { recursive: true });
    const target = join(root, 'external.toml'); await writeFile(target, 'model = "external"'); await symlink(target, join(home, 'config.toml'));
    await expect(config.preview('codex', id)).rejects.toThrow('符号链接');
    expect(await readFile(target, 'utf8')).toBe('model = "external"');
    await rm(join(home, 'config.toml')); await writeFile(join(home, 'config.toml'), 'not valid = ]');
    await expect(config.preview('codex', id)).rejects.toThrow('无法解析');
  });
  it('修改服务商后拒绝应用旧预览，保存时保留未修改的 Key', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id);
    await store.saveProvider({ id, name: '新名称', baseUrl: 'https://other.example.com', models: { codex: 'new-model', claude: 'claude-test' }, targets: ['codex'] });
    await expect(config.apply(preview.token)).rejects.toThrow('重新预览');
    const provider = (await store.read()).providers[0]!; expect(store.vault.reveal(provider.sealedKey)).toBe('sk-fixture-secret-1234');
    expect(JSON.stringify(store.publicProvider(provider))).not.toContain('sealedKey');
  });
  it('加密服务不可用时不保存明文 Key', async () => {
    const { root } = await setup(); const vault = testVault(); vault.available = () => false;
    const store = new Store(join(root, 'unavailable'), vault);
    await expect(store.saveProvider({ name: '服务', baseUrl: 'https://example.com', models: { codex: 'model', claude: '' }, targets: ['codex'], apiKey: 'secret' })).rejects.toThrow('加密');
    expect((await store.read()).providers).toHaveLength(0);
  });
  it('最终状态写入失败时回滚目标配置，仍保留先行保存的恢复快照', async () => {
    const { store, config, id } = await setup();
    const home = (await store.read()).settings.codexHome; await mkdir(home, { recursive: true });
    const path = join(home, 'config.toml'); const original = 'model = "original"\n'; await writeFile(path, original);
    const preview = await config.preview('codex', id);
    const persist = store.persist.bind(store); let writes = 0;
    vi.spyOn(store, 'persist').mockImplementation((data) => ++writes === 2 ? Promise.reject(new Error('模拟磁盘写入失败')) : persist(data));
    await expect(config.apply(preview.token)).rejects.toThrow('磁盘');
    expect(await readFile(path, 'utf8')).toBe(original); expect((await store.read()).backups).toHaveLength(1);
  });
  it('恢复状态写入失败时回滚恢复操作', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id); await config.apply(preview.token);
    const path = preview.files[0]!.path; const active = await readFile(path, 'utf8'); const backup = (await store.read()).backups[0]!;
    vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('模拟恢复落盘失败'));
    await expect(config.restore(backup.id)).rejects.toThrow('落盘'); expect(await readFile(path, 'utf8')).toBe(active);
    expect((await store.read()).backups[0]?.restored).toBe(false);
  });
  it('即使更新时间相同，也识别服务商内容的变化', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('codex', id);
    await store.update((data) => { const provider = data.providers[0]!; provider.baseUrl = 'https://changed.example.com'; });
    await expect(config.apply(preview.token)).rejects.toThrow('重新预览');
  });
});
describe('服务地址校验', () => {
  const input = { name: '服务', models: { codex: 'model', claude: '' }, targets: ['codex'], apiKey: 'secret' };
  it.each(['http://remote.example.com', 'https://user:pass@example.com', 'https://example.com?key=secret', 'file:///tmp/key'])('拒绝无效地址 %s', (baseUrl) => { expect(providerSchema.safeParse({ ...input, baseUrl }).success).toBe(false); });
  it('允许 localhost 测试服务', () => { expect(providerSchema.safeParse({ ...input, baseUrl: 'http://127.0.0.1:1234' }).success).toBe(true); });
});
