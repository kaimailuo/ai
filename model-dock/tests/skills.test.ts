import { afterEach, describe, expect, it, vi } from 'vitest';
import AdmZip from 'adm-zip';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/main/core/store';
import { inspectArchive, SkillService } from '../src/main/core/skills';

const roots: string[] = [];
const zip = (): Buffer => { const archive = new AdmZip(); archive.addFile('writer/SKILL.md', Buffer.from('---\nname: writer\ndescription: 示例写作技能\n---\n# 写作\n')); archive.addFile('writer/references/guide.md', Buffer.from('guide')); return archive.toBuffer(); };
async function setup(): Promise<{ store: Store; skills: SkillService }> {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'modeldock-skills-')); roots.push(root);
  const store = new Store(join(root, 'data'), { available: () => false, seal: () => { throw new Error('unused'); }, reveal: () => { throw new Error('unused'); } }, join(root, 'home'));
  return { store, skills: new SkillService(store) };
}
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('Skill 包安装', () => {
  it('安装到独立目标、登记清单并允许卸载未修改内容', async () => {
    const { skills } = await setup(); await skills.install(zip(), 'codex'); const items = await skills.list(); expect(items).toHaveLength(1);
    const item = items[0]!; expect(item.name).toBe('writer'); expect(item.modified).toBe(false); expect(await readFile(join(item.path, 'references/guide.md'), 'utf8')).toBe('guide');
    await skills.uninstall(item.id); expect(await skills.list()).toHaveLength(0);
  });
  it('本地修改后阻止自动卸载', async () => {
    const { skills } = await setup(); await skills.install(zip(), 'claude'); const item = (await skills.list())[0]!;
    await writeFile(join(item.path, 'SKILL.md'), '用户的修改'); expect((await skills.list())[0]?.modified).toBe(true);
    await expect(skills.uninstall(item.id)).rejects.toThrow('已被修改'); expect(await readFile(join(item.path, 'SKILL.md'), 'utf8')).toBe('用户的修改');
  });
  it('不覆盖同名技能', async () => { const { skills } = await setup(); await skills.install(zip(), 'codex'); await expect(skills.install(zip(), 'codex')).rejects.toThrow('同名'); expect(await skills.list()).toHaveLength(1); });
  it('拒绝缺少 SKILL.md 和超大的包', () => { const archive = new AdmZip(); archive.addFile('readme.md', Buffer.from('test')); expect(() => inspectArchive(archive.toBuffer())).toThrow('SKILL.md'); expect(() => inspectArchive(Buffer.alloc(20 * 1024 * 1024 + 1))).toThrow('20 MB'); });
  it('拒绝符号链接条目', () => { const archive = new AdmZip(zip()); archive.addFile('writer/link', Buffer.from('/etc/passwd')); const entry = archive.getEntry('writer/link'); if (!entry) throw new Error('缺失条目'); entry.header.attr = (0xa1ff << 16) >>> 0; expect(() => inspectArchive(archive.toBuffer())).toThrow('符号链接'); });
  it('拒绝中央目录与本地头中的路径穿越文件名', () => {
    const archive = new AdmZip(); archive.addFile('SKILL.md', Buffer.from('---\nname: safe\n---')); archive.addFile('safe/note.txt', Buffer.from('note'));
    const content = archive.toBuffer(); const original = Buffer.from('safe/note.txt'); const malicious = Buffer.from('../x/note.txt');
    let position = -1; while ((position = content.indexOf(original, position + 1)) !== -1) malicious.copy(content, position);
    expect(() => inspectArchive(content)).toThrow('不安全路径');
  });
  it('安装登记失败时移除此次安装的目录', async () => {
    const { store, skills } = await setup(); const path = join((await store.read()).settings.codexHome, 'skills', 'writer');
    vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('模拟登记失败'));
    await expect(skills.install(zip(), 'codex')).rejects.toThrow('登记'); await expect(readFile(join(path, 'SKILL.md'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('卸载登记失败时恢复技能目录和内容', async () => {
    const { store, skills } = await setup(); await skills.install(zip(), 'codex'); const item = (await skills.list())[0]!;
    vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('模拟卸载登记失败'));
    await expect(skills.uninstall(item.id)).rejects.toThrow('登记'); expect(await readFile(join(item.path, 'references/guide.md'), 'utf8')).toBe('guide'); expect(await skills.list()).toHaveLength(1);
  });
});
