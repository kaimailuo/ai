import { open } from 'node:fs/promises';
import path from 'node:path';
import { atomicJson } from './recovery-store';
import { defaultLocalASRSettings, localASRSettingsSchema, parseLocalASRSettings, type LocalASRSettings } from '../shared/local-asr-settings';

async function readSettings(file: string): Promise<LocalASRSettings> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > 64 * 1024) throw new Error('本地识别设置超过 64 KiB 或不是普通文件。');
    const buffer = Buffer.alloc(before.size + 1); let count = 0;
    while (count < buffer.length) {
      const next = await handle.read(buffer, count, buffer.length - count, count);
      if (!next.bytesRead) break;
      count += next.bytesRead;
    }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('本地识别设置读取期间改变，请重试。');
    return parseLocalASRSettings(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, count))));
  } finally { await handle.close(); }
}

export class LocalASRSettingsStore {
  private pending: Promise<unknown> = Promise.resolve();
  private readonly file: string;
  constructor(directory: string) { this.file = path.join(directory, 'local-asr-settings-v1.json'); }
  async get(): Promise<LocalASRSettings> {
    await this.pending;
    try { return await readSettings(this.file); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(defaultLocalASRSettings); throw new Error('本地识别设置无效，原文件保留；请重新选择模型或修复设置。'); }
  }
  save(raw: LocalASRSettings): Promise<void> {
    const data = localASRSettingsSchema.parse(raw);
    const next = this.pending.then(() => atomicJson(this.file, data), () => atomicJson(this.file, data));
    this.pending = next.catch(() => undefined); return next;
  }
}
