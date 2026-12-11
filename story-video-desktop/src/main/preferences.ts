import { open } from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from './recovery-store';
import { defaultPreferences, parsePreferences, preferencesSchema, type Preferences } from '../shared/preferences';

export async function readPreferences(file: string): Promise<Preferences> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > 64 * 1024) throw new Error('媒体设置超过 64 KiB 或不是普通文件。');
    const buffer = Buffer.alloc(before.size + 1); let count = 0;
    while (count < buffer.length) { const next = await handle.read(buffer, count, buffer.length - count, count); if (!next.bytesRead) break; count += next.bytesRead; }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('媒体设置读取期间改变，请重试。');
    return parsePreferences(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, count))));
  } finally { await handle.close(); }
}

export class PreferencesStore {
  private pending: Promise<unknown> = Promise.resolve();
  private readonly file: string;
  constructor(directory: string) { this.file = path.join(directory, 'media-preferences-v2.json'); }
  async get(): Promise<Preferences> {
    await this.pending;
    try { return await readPreferences(this.file); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(defaultPreferences); throw new Error('媒体默认设置无效，原文件保留；请修复设置或导入有效备份。'); }
  }
  save(raw: Preferences): Promise<void> {
    const data = preferencesSchema.parse(raw);
    const next = this.pending.then(() => atomicJson(this.file, data), () => atomicJson(this.file, data));
    this.pending = next.catch(() => undefined); return next;
  }
}
