import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, parse, resolve } from 'node:path';

export const digest = (value: string | null): string => createHash('sha256').update(value === null ? 'missing:' : `present:${value}`).digest('hex');

export async function assertSafePath(path: string): Promise<void> {
  if (!isAbsolute(path)) throw new Error('配置路径必须是绝对路径');
  const parts: string[] = [];
  let current = resolve(path);
  while (current !== parse(current).root) { parts.unshift(current); current = dirname(current); }
  for (const part of parts) {
    try { if ((await lstat(part)).isSymbolicLink()) throw new Error(`路径包含符号链接，请选择真实目录：${part}`); }
    catch (error) { if (!isMissing(error)) throw error; }
  }
}
export function isMissing(error: unknown): boolean { return error instanceof Error && 'code' in error && error.code === 'ENOENT'; }
export async function readText(path: string, maximumBytes = 8 * 1024 * 1024): Promise<string | null> {
  await assertSafePath(path);
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > maximumBytes) throw new Error(`文件不是普通文件或超过 ${Math.floor(maximumBytes / 1024 / 1024)} MB`);
    return await readFile(path, 'utf8');
  } catch (error) { if (isMissing(error)) return null; throw error; }
}
export async function atomicWrite(path: string, content: string): Promise<void> {
  await assertSafePath(path);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.modeldock-${randomUUID()}.tmp`;
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(content, 'utf8'); await file.sync(); } finally { await file.close(); }
    await assertSafePath(path);
    await rename(temporary, path);
  } finally { await unlink(temporary).catch((error: unknown) => { if (!isMissing(error)) throw error; }); }
}
export async function replaceContent(path: string, content: string | null): Promise<void> {
  if (content !== null) await atomicWrite(path, content);
  else { await assertSafePath(path); await unlink(path).catch((error: unknown) => { if (!isMissing(error)) throw error; }); }
}
export async function withFileLock<T>(path: string, action: () => Promise<T>): Promise<T> {
  await assertSafePath(path);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.modeldock.lock`;
  let handle;
  try { handle = await open(lockPath, 'wx', 0o600); }
  catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    const stat = await lstat(lockPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024) throw new Error('配置锁文件无效，请检查 .modeldock.lock 文件');
    const content = await readFile(lockPath, 'utf8');
    let pid: number;
    try { const metadata: unknown = JSON.parse(content); if (!metadata || typeof metadata !== 'object' || !('pid' in metadata) || !Number.isInteger(metadata.pid) || Number(metadata.pid) < 1) throw new Error(); pid = Number(metadata.pid); }
    catch { throw new Error('旧版锁文件需要人工检查，请保留配置后清理 .modeldock.lock 文件'); }
    let stale = false;
    try { process.kill(pid, 0); } catch (failure) { stale = failure instanceof Error && 'code' in failure && failure.code === 'ESRCH'; }
    if (!stale) throw new Error('另一项配置操作正在执行，请稍后重试');
    const latest = await lstat(lockPath);
    if (latest.ino !== stat.ino || await readFile(lockPath, 'utf8') !== content) throw new Error('配置锁已变化，请重试');
    await unlink(lockPath);
    handle = await open(lockPath, 'wx', 0o600);
  }
  try { await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })); await handle.sync(); return await action(); } finally { await handle.close(); await unlink(lockPath); }
}
export async function withFileLocks<T>(paths: string[], action: () => Promise<T>): Promise<T> {
  const ordered = [...new Set(paths.map((path) => resolve(path)))].sort();
  const acquire = (index: number): Promise<T> => { const path = ordered[index]; return path ? withFileLock(path, () => acquire(index + 1)) : action(); };
  return acquire(0);
}
