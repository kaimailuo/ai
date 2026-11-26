import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import AdmZip from 'adm-zip';
import type { Skill, CliToolId } from '../../shared/types';
import { assertSafePath, isMissing, withFileLock } from './files';
import { Store } from './store';

interface SkillFile { path: string; data: Buffer }
export function inspectArchive(buffer: Buffer): { name: string; description: string; files: SkillFile[] } {
  if (buffer.length > 20 * 1024 * 1024) throw new Error('Skill ZIP 不能超过 20 MB');
  let entries: AdmZip.IZipEntry[];
  try { entries = new AdmZip(buffer).getEntries(); } catch { throw new Error('无法读取 ZIP 文件'); }
  if (entries.length > 500) throw new Error('技能包文件数量超过 500');
  const names = new Set<string>();
  let size = 0;
  for (const entry of entries) {
    const name = entry.entryName;
    if (!name || name.startsWith('/') || name.includes('\\') || name.split('/').some((part) => part === '..' || part === '.' || /[\x00-\x1f:]/.test(part)) || ((entry.header.attr >>> 16) & 0xf000) === 0xa000) throw new Error('技能包包含不安全路径或符号链接');
    if (names.has(name.toLowerCase())) throw new Error('技能包包含重复文件');
    names.add(name.toLowerCase());
    size += entry.header.size;
    if (entry.header.size > 5 * 1024 * 1024 || size > 40 * 1024 * 1024) throw new Error('技能包解压大小超过限制');
  }
  const manifests = entries.filter((entry) => !entry.isDirectory && /(^|\/)SKILL\.md$/.test(entry.entryName) && !entry.entryName.startsWith('__MACOSX/'));
  if (manifests.length !== 1) throw new Error('技能包必须包含一份 SKILL.md');
  const manifest = manifests[0];
  if (!manifest) throw new Error('技能包缺少 SKILL.md');
  const prefix = manifest.entryName.slice(0, -'SKILL.md'.length);
  const files = entries.filter((entry) => !entry.isDirectory && !entry.entryName.startsWith('__MACOSX/')).map((entry) => {
    if (!entry.entryName.startsWith(prefix)) throw new Error('文件必须位于 SKILL.md 所在目录内');
    const path = entry.entryName.slice(prefix.length);
    if (path === '.modeldock-skill.json' || path.split('/').some((part) => /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part) || /[ .]$/.test(part))) throw new Error('技能包包含保留文件名');
    const data = entry.getData();
    if (data.length !== entry.header.size) throw new Error('技能包内容大小校验失败');
    return { path, data };
  });
  const text = manifest.getData().toString('utf8');
  const name = text.match(/^name:\s*["']?([^\r\n"']+)["']?\s*$/m)?.[1]?.trim();
  if (!name || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name)) throw new Error('SKILL.md 需要 name 字段，使用英文、数字、下划线或连字符');
  const description = text.match(/^description:\s*["']?([^\r\n]+)$/m)?.[1]?.replace(/["']$/, '').trim() ?? '';
  return { name, description: description.slice(0, 500), files };
}
export async function fingerprintDirectory(root: string): Promise<string> {
  const hash = createHash('sha256');
  let bytes = 0;
  let count = 0;
  const visit = async (directory: string): Promise<void> => {
    await assertSafePath(directory);
    const names = (await readdir(directory)).sort();
    for (const name of names) {
      const path = join(directory, name);
      const stat = await lstat(path);
      if (stat.isSymbolicLink()) throw new Error('技能目录包含符号链接');
      if (stat.isDirectory()) await visit(path);
      else {
        if (!stat.isFile() || ++count > 501 || (bytes += stat.size) > 45 * 1024 * 1024) throw new Error('技能目录超出读取限制');
        hash.update(relative(root, path)).update('\0').update(await readFile(path));
      }
    }
  };
  await visit(root);
  return hash.digest('hex');
}
export class SkillService {
  constructor(private readonly store: Store) {}
  async list(): Promise<Skill[]> {
    const database = await this.store.read();
    return Promise.all(database.skills.map(async ({ fingerprint, ...skill }) => ({ ...skill, modified: await fingerprintDirectory(skill.path).then((value) => value !== fingerprint, () => true) })));
  }
  async install(buffer: Buffer, target: CliToolId): Promise<string> {
    const archive = inspectArchive(buffer);
    const settings = (await this.store.read()).settings;
    const root = join(target === 'codex' ? settings.codexHome : settings.claudeHome, 'skills');
    return withFileLock(root, () => this.store.update(async (database, transaction) => {
      if (JSON.stringify(database.settings) !== JSON.stringify(settings)) throw new Error('配置目录已变化，请重新导入');
      const path = join(root, archive.name);
      await assertSafePath(path);
      try { await lstat(path); throw new Error('同名 Skill 已存在，原文件不会被覆盖'); } catch (error) { if (!isMissing(error)) throw error; }
      const temporary = join(root, `.modeldock-staging-${randomUUID()}`);
      await mkdir(temporary, { recursive: true, mode: 0o700 });
      try {
        for (const file of archive.files) {
          const destination = resolve(temporary, file.path);
          if (!destination.startsWith(temporary + sep)) throw new Error('技能路径超出安装目录');
          await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
          await writeFile(destination, file.data, { flag: 'wx', mode: 0o600 });
        }
        const id = randomUUID();
        const installedAt = new Date().toISOString();
        await writeFile(join(temporary, '.modeldock-skill.json'), JSON.stringify({ id, name: archive.name, installedAt }), { flag: 'wx', mode: 0o600 });
        const fingerprint = await fingerprintDirectory(temporary);
        await rename(temporary, path);
        transaction.onRollback(async () => {
          if (await fingerprintDirectory(path) !== fingerprint) throw new Error('技能在回滚前被修改');
          await rm(path, { recursive: true });
        });
        database.skills.push({ id, name: archive.name, description: archive.description, target, path, installedAt, fingerprint });
      } finally { await rm(temporary, { recursive: true, force: true }); }
      return archive.name;
    }));
  }
  async uninstall(id: string): Promise<void> {
    const item = (await this.store.read()).skills.find((skill) => skill.id === id);
    if (!item) throw new Error('技能不存在');
    await withFileLock(dirname(item.path), async () => {
      const removedPath = await this.store.update(async (database, transaction) => {
      const skill = database.skills.find((entry) => entry.id === id);
      if (!skill || await fingerprintDirectory(skill.path) !== skill.fingerprint) throw new Error('技能文件已被修改，无法自动卸载；请检查本地目录');
      const removed = `${skill.path}.modeldock-removed-${randomUUID()}`;
      await rename(skill.path, removed);
      transaction.onRollback(() => rename(removed, skill.path));
      database.skills = database.skills.filter((entry) => entry.id !== id);
      return removed;
      });
      try { await rm(removedPath, { recursive: true }); } catch { throw new Error(`卸载已完成，但临时目录未能清理：${removedPath}`); }
    });
  }
}
