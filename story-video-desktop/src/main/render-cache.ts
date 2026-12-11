import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, open, readFile, readdir, rm, stat, statfs } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { atomicJson } from './recovery-store';

const entrySchema = z.object({ version: z.literal(1), key: z.string().regex(/^[a-f0-9]{64}$/),
  file: z.string().uuid(), bytes: z.number().int().positive().max(256 * 1024 * 1024), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const lockSchema = z.object({ version: z.literal(1), pid: z.number().int().positive(), token: z.string().uuid(), startedAt: z.string().datetime() });
const MAX_BYTES = 2 * 1024 * 1024 * 1024;

function processAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

export async function fileDigest(file: string, signal: AbortSignal): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** 仅保留完整编码的无声镜头；清单最后原子发布，遗留或损坏文件绝不自动删除。 */
export class RenderCache {
  constructor(private readonly directory: string) {}
  async restore(key: string, target: string, signal: AbortSignal, validate: () => Promise<void>): Promise<boolean> {
    const name = entrySchema.shape.key.parse(key);
    try {
      signal.throwIfAborted();
      const manifest = path.join(this.directory, name + '.json');
      if ((await stat(manifest)).size > 2048) return false;
      const entry = entrySchema.parse(JSON.parse(await readFile(manifest, 'utf8')));
      if (entry.key !== key) return false;
      const source = path.join(this.directory, entry.file + '.mp4');
      if ((await stat(source)).size !== entry.bytes) return false;
      await copyFile(source, target);
      if ((await stat(target)).size !== entry.bytes || await fileDigest(target, signal) !== entry.sha256) return false;
      await validate(); signal.throwIfAborted();
      return true;
    } catch (error) { if (signal.aborted) throw error; return false; }
  }
  async save(key: string, source: string, signal: AbortSignal): Promise<boolean> {
    entrySchema.shape.key.parse(key); signal.throwIfAborted();
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const lock = path.join(this.directory, 'write.lock');
    const handle = await this.acquireLock(lock);
    if (!handle) return false;
    try { return await this.saveLocked(key, source, signal); }
    finally { await handle.close(); await rm(lock, { force: true }); }
  }
  private async acquireLock(lock: string) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const handle = await open(lock, 'wx', 0o600);
        try {
          await handle.writeFile(JSON.stringify({ version: 1, pid: process.pid, token: randomUUID(), startedAt: new Date().toISOString() }));
          await handle.sync();
          return handle;
        } catch (error) {
          await handle.close(); await rm(lock, { force: true }); throw error;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || attempt > 0) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
          throw error;
        }
        let abandoned = false;
        try {
          const metadata = lockSchema.safeParse(JSON.parse(await readFile(lock, 'utf8')));
          abandoned = metadata.success && !processAlive(metadata.data.pid);
        } catch { abandoned = false; }
        // 旧版空锁、损坏锁及活动实例的锁均保留；只回收带元数据且确认持锁进程已退出的锁。
        if (!abandoned) return null;
        try { await rm(lock); } catch (removeError) {
          if ((removeError as NodeJS.ErrnoException).code !== 'ENOENT') return null;
        }
      }
    }
    return null;
  }
  private async saveLocked(key: string, source: string, signal: AbortSignal): Promise<boolean> {
    const info = await stat(source);
    if (!info.isFile() || !info.size || info.size > 256 * 1024 * 1024) return false;
    const names = await readdir(this.directory);
    if (names.length + 2 > 1024) return false;
    let bytes = 0;
    for (const name of names) { signal.throwIfAborted(); bytes += (await stat(path.join(this.directory, name))).size; }
    const disk = await statfs(this.directory);
    if (bytes + info.size > MAX_BYTES || disk.bavail * disk.bsize < info.size + 512 * 1024 * 1024) return false;
    const file = randomUUID(); const target = path.join(this.directory, file + '.mp4');
    await copyFile(source, target, constants.COPYFILE_EXCL);
    const digest = await fileDigest(target, signal); signal.throwIfAborted();
    await atomicJson(path.join(this.directory, key + '.json'), { version: 1, key, file, bytes: info.size, sha256: digest });
    return true;
  }
}
