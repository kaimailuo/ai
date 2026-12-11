import { open, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { visualLibraryFileSchema, visualLibrarySchema, type VisualLibrary } from '../shared/visual-library';

export async function readVisualLibrary(file: string): Promise<VisualLibrary> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > 1024 * 1024) throw new Error('角色库必须是 1 MiB 以内的 JSON 文件。');
    const buffer = Buffer.alloc(before.size + 1); let size = 0;
    while (size < buffer.length) {
      const next = await handle.read(buffer, size, buffer.length - size, size);
      if (!next.bytesRead) break;
      size += next.bytesRead;
    }
    const after = await handle.stat();
    if (size !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('角色库在读取期间改变，请重新选择。');
    return visualLibraryFileSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)).replace(/^\uFEFF/u, ''))).library;
  } finally { await handle.close(); }
}

export async function writeVisualLibrary(file: string, raw: VisualLibrary): Promise<string> {
  const library = visualLibrarySchema.parse(raw);
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.json') throw new Error('角色库导出目标必须是本地 JSON 文件。');
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify({ format: 'yingxu-visual-library', version: 1, library }, null, 2), { flag: 'wx', mode: 0o600 });
    await rename(temporary, file); return file;
  } finally { await rm(temporary, { force: true }); }
}
