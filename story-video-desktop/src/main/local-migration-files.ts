import { open, rm, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { localMigrationSchema, type LocalMigrationBundle } from '../shared/local-migration';

const MAX_BYTES = 4 * 1024 * 1024;

export async function readLocalMigration(file: string): Promise<LocalMigrationBundle> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > MAX_BYTES) throw new Error('配置迁移包必须是 4 MiB 以内的 JSON 文件。');
    const buffer = Buffer.alloc(before.size + 1); let size = 0;
    while (size < buffer.length) { const next = await handle.read(buffer, size, buffer.length - size, size); if (!next.bytesRead) break; size += next.bytesRead; }
    const after = await handle.stat();
    if (size !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('配置迁移包读取期间改变，请重新选择。');
    return localMigrationSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)).replace(/^\uFEFF/u, '')));
  } finally { await handle.close(); }
}

export async function writeLocalMigration(file: string, raw: LocalMigrationBundle): Promise<string> {
  const bundle = localMigrationSchema.parse(raw);
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.json') throw new Error('配置迁移包目标必须是本地 JSON 文件。');
  const temporary = `${file}.${randomUUID()}.tmp`;
  try { await writeFile(temporary, JSON.stringify(bundle, null, 2), { flag: 'wx', mode: 0o600 }); await rename(temporary, file); return file; }
  finally { await rm(temporary, { force: true }); }
}
