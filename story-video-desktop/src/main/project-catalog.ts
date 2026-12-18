import { randomUUID } from 'node:crypto';
import { mkdir, open, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { projectCatalogSchema, type CatalogEntry, type CatalogOverview } from '../shared/project-catalog';
import type { Project } from '../shared/project';
import { atomicJson } from './recovery-store';

/** 仅保存用户明确打开／保存过的文件元数据，不扫描磁盘、删除文件或保存正文。 */
export class ProjectCatalog {
  private pending: Promise<unknown> = Promise.resolve();
  private warnings = new Set<string>();
  private readonly file: string;
  constructor(directory: string) { this.file = path.join(directory, 'project-catalog-v1.json'); }
  private serial<T>(run: () => Promise<T>): Promise<T> {
    const locked = async () => {
      await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
      const lockFile = `${this.file}.lock`;
      let handle;
      try { handle = await open(lockFile, 'wx', 0o600); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('项目目录正在由其他实例写入，或上次异常退出遗留锁；已停止本次写入，原记录保留。'); throw error; }
      try { return await run(); }
      finally { await handle.close(); await rm(lockFile, { force: true }); }
    };
    const next = this.pending.then(locked, locked); this.pending = next.catch(() => undefined); return next;
  }
  private async read(): Promise<z.infer<typeof projectCatalogSchema>> {
    let handle;
    try { handle = await open(this.file, 'r'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, entries: [] }; throw error; }
    try {
      const before = await handle.stat(); if (!before.isFile() || before.size > 4 * 1024 * 1024) throw new Error('项目目录文件无效或超过 4 MiB。');
      const bytes = Buffer.alloc(before.size + 1); let count = 0;
      while (count < bytes.length) { const next = await handle.read(bytes, count, bytes.length - count, count); if (!next.bytesRead) break; count += next.bytesRead; }
      const after = await handle.stat();
      if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('项目目录在读取时改变，请刷新。');
      return projectCatalogSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, count))));
    } finally { await handle.close(); }
  }
  async overview(): Promise<CatalogOverview> {
    await this.pending;
    return { entries: (await this.read()).entries.sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt)), warnings: [...this.warnings] };
  }
  async remember(file: string, project: Pick<Project, 'title' | 'category'>): Promise<boolean> {
    try {
      await this.serial(async () => {
        const canonical = await realpath(file); const catalog = await this.read();
        const existing = catalog.entries.find((entry) => entry.path === canonical);
        if (!existing && catalog.entries.length >= 500) throw new Error('目录已达到 500 项上限。');
        const entry = { id: existing?.id ?? randomUUID(), path: canonical, title: project.title, category: project.category, archived: existing?.archived ?? false, lastUsedAt: new Date().toISOString() };
        await atomicJson(this.file, projectCatalogSchema.parse({ version: 1, entries: [...catalog.entries.filter((item) => item.id !== entry.id), entry] }));
      });
      return true;
    } catch { this.warnings.add('最近项目登记失败或已达 500 项上限；项目文件已保存／打开，仍可使用原生选择器。目录原记录保留，请检查磁盘权限和目录文件。'); return false; }
  }
  async find(id: string): Promise<CatalogEntry> {
    z.string().uuid().parse(id); await this.pending;
    const entry = (await this.read()).entries.find((item) => item.id === id);
    if (!entry) throw new Error('此项目不在已登记目录中，请用文件选择器打开。');
    return entry;
  }
  async archive(id: string, archived: boolean): Promise<void> {
    z.string().uuid().parse(id); z.boolean().parse(archived);
    return this.serial(async () => {
      const catalog = await this.read(); if (!catalog.entries.some((entry) => entry.id === id)) throw new Error('项目记录不存在。');
      await atomicJson(this.file, { version: 1, entries: catalog.entries.map((entry) => entry.id === id ? { ...entry, archived } : entry) });
    });
  }
}
