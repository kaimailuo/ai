import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixtures';
import { desktopProfileId, desktopRoute } from '../src/main/core/desktop';
import { ConfigService } from '../src/main/core/config';
import { replaceContent, withFileLock } from '../src/main/core/files';

const roots: string[] = [];
async function setup() { const result = await fixture(); roots.push(result.root); await result.store.saveProvider({ name: 'Desktop 测试', baseUrl: 'https://gateway.example.com/v1', models: { codex: '', claude: 'claude-fixture' }, targets: ['claudeDesktop'], apiKey: 'desktop-fixture-secret', anthropicAuth: 'x-api-key' }); return { ...result, id: (await result.store.read()).providers[0]!.id }; }
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('Claude Desktop 配置库', () => {
  it('写入受支持的 UUID profile、元数据和模式，保留 MCP 与其他 profile，完整恢复', async () => {
    const { store, config, id } = await setup(); const settings = (await store.read()).settings; const library = join(settings.claudeDesktopHome, 'configLibrary'); const other = randomUUID(); await mkdir(library, { recursive: true });
    const meta = JSON.stringify({ appliedId: other, entries: [{ id: other, name: '原配置', note: 'keep' }], future: true, hybridPointer: { bootstrapUrl: 'https://original.example.com' } });
    await writeFile(join(library, '_meta.json'), meta); await mkdir(settings.claudeDesktopOfficialHome, { recursive: true });
    const original = JSON.stringify({ deploymentMode: '1p', mcpServers: { notes: { command: 'keep' } } }); await writeFile(join(settings.claudeDesktopOfficialHome, 'claude_desktop_config.json'), original);
    const preview = await config.preview('claudeDesktop', id); expect(preview.files).toHaveLength(5); expect(JSON.stringify(preview)).not.toContain('desktop-fixture-secret');
    await config.apply(preview.token); const profile = JSON.parse(await readFile(join(library, `${desktopProfileId(id)}.json`), 'utf8')) as Record<string, unknown>;
    expect(profile.inferenceProvider).toBe('gateway'); expect(profile.inferenceGatewayAuthScheme).toBe('x-api-key'); expect(profile.inferenceGatewayBaseUrl).toBe('https://gateway.example.com'); expect(profile.inferenceModels).toEqual([{ name: 'claude-fixture' }]);
    const active = JSON.parse(await readFile(join(library, '_meta.json'), 'utf8')) as { entries: unknown[]; appliedId: string; future: boolean; hybridPointer?: unknown };
    expect(active.appliedId).toBe(desktopProfileId(id)); expect(active.entries).toContainEqual({ id: other, name: '原配置', note: 'keep' }); expect(active.future).toBe(true); expect(active.hybridPointer).toBeUndefined();
    expect(await desktopRoute(settings)).toEqual({ provider: 'Desktop 测试', model: 'claude-fixture' });
    expect(JSON.parse(await readFile(join(settings.claudeDesktopOfficialHome, 'claude_desktop_config.json'), 'utf8'))).toEqual({ deploymentMode: '3p', mcpServers: { notes: { command: 'keep' } } });
    expect(await readFile(store.path, 'utf8')).not.toContain('desktop-fixture-secret');
    await config.restore((await store.read()).backups[0]!.id); expect(await readFile(join(library, '_meta.json'), 'utf8')).toBe(meta); expect(await readFile(join(settings.claudeDesktopOfficialHome, 'claude_desktop_config.json'), 'utf8')).toBe(original); await expect(readFile(join(library, `${desktopProfileId(id)}.json`))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('拒绝 profile 碰撞与未知元数据结构', async () => {
    const { store, config, id } = await setup(); const library = join((await store.read()).settings.claudeDesktopHome, 'configLibrary'); await mkdir(library, { recursive: true });
    await writeFile(join(library, `${desktopProfileId(id)}.json`), '{}'); await expect(config.preview('claudeDesktop', id)).rejects.toThrow('占用'); await rm(join(library, `${desktopProfileId(id)}.json`));
    await writeFile(join(library, '_meta.json'), JSON.stringify({ entries: {}, appliedId: 'bad' })); await expect(config.preview('claudeDesktop', id)).rejects.toThrow('格式');
  });
  it('元数据在预览后变化时，不写入任何目标文件', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('claudeDesktop', id); const library = join((await store.read()).settings.claudeDesktopHome, 'configLibrary'); await mkdir(library, { recursive: true }); await writeFile(join(library, '_meta.json'), 'changed');
    await expect(config.apply(preview.token)).rejects.toThrow('重新预览'); await expect(readFile(join(library, `${desktopProfileId(id)}.json`))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('多文件切换最后落盘失败时完整回滚，并清除恢复日志', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('claudeDesktop', id); const persist = store.persist.bind(store); let calls = 0; vi.spyOn(store, 'persist').mockImplementation((data) => ++calls === 2 ? Promise.reject(new Error('模拟磁盘故障')) : persist(data));
    await expect(config.apply(preview.token)).rejects.toThrow('故障'); for (const file of preview.files) await expect(readFile(file.path)).rejects.toMatchObject({ code: 'ENOENT' }); expect((await store.read()).pendingOperation).toBeNull();
  });
  it('重启后恢复部分写入的事务，不覆盖外部修改', async () => {
    const { store, config, id } = await setup(); const preview = await config.preview('claudeDesktop', id); await config.apply(preview.token); const data = await store.read(); const backup = data.backups[0]!; const files = JSON.parse(store.vault.reveal(backup.payload)) as { path: string; before: string | null; after: string | null }[];
    await replaceContent(files[0]!.path, files[0]!.before); await store.update((state) => { state.pendingOperation = { backupId: backup.id, action: 'apply' }; });
    const restarted = new ConfigService(store); await restarted.recover(); for (const file of files) await expect(readFile(file.path)).rejects.toMatchObject({ code: 'ENOENT' }); expect((await store.read()).pendingOperation).toBeNull();
    const next = await config.preview('claudeDesktop', id); await config.apply(next.token); const latest = (await store.read()).backups[0]!; await store.update((state) => { state.pendingOperation = { backupId: latest.id, action: 'apply' }; }); await writeFile(next.files[0]!.path, 'user-edited');
    await expect(restarted.recover()).rejects.toThrow('外部修改'); expect(await readFile(next.files[0]!.path, 'utf8')).toBe('user-edited'); expect((await store.read()).pendingOperation).not.toBeNull();
  });
  it('清理确认已死亡进程的锁，但不抢占活跃锁', async () => {
    const { root } = await setup(); const path = join(root, 'lock-target'); await writeFile(`${path}.modeldock.lock`, JSON.stringify({ pid: 2147483647 })); expect(await withFileLock(path, async () => 'ok')).toBe('ok');
    await writeFile(`${path}.modeldock.lock`, JSON.stringify({ pid: process.pid })); await expect(withFileLock(path, async () => 'bad')).rejects.toThrow('正在执行');
  });
});
