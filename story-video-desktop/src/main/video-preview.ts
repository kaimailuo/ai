import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';

type FileIdentity = { file: string; size: number; dev: number; ino: number; mtimeMs: number; ctimeMs: number; mime: 'video/mp4' | 'audio/mp4' };

function byteRange(value: string | null, size: number): { start: number; end: number } | null {
  if (value === null) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]); const last = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return null;
  if (!match[1]) return last > 0 ? { start: Math.max(0, size - last), end: size - 1 } : null;
  if (first >= size || first > last) return null;
  return { start: first, end: Math.min(last, size - 1) };
}

/** 仅由成功导出白名单或核验后的任务产物授予随机 URL，不接受 URL 中的文件路径。 */
export class VideoPreviewStore {
  private grants = new Map<string, FileIdentity>();
  async grant(file: string, mime: FileIdentity['mime'] = 'video/mp4'): Promise<string> {
    const handle = await open(file, 'r');
    try {
      const info = await handle.stat();
      if (!info.isFile() || !info.size) throw new Error('成片不存在或为空。');
      const token = randomUUID();
      this.grants.set(token, { file, size: info.size, dev: info.dev, ino: info.ino, mtimeMs: info.mtimeMs, ctimeMs: info.ctimeMs, mime });
      if (this.grants.size > 64) this.grants.delete(this.grants.keys().next().value!);
      return `yingxu-media://output/${token}`;
    } finally { await handle.close(); }
  }
  revoke(url: string): void {
    try { this.grants.delete(new URL(url).pathname.slice(1)); } catch { /* 非授权 URL 无需处理。 */ }
  }
  async respond(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const token = url.pathname.slice(1);
    const grant = url.protocol === 'yingxu-media:' && url.host === 'output' && !url.search && !url.hash && /^[a-f0-9-]{36}$/.test(token) ? this.grants.get(token) : undefined;
    if (!grant) return new Response(null, { status: 404 });
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    let handle;
    try {
      handle = await open(grant.file, 'r');
      const info = await handle.stat();
      if (!info.isFile() || !['size', 'dev', 'ino', 'mtimeMs', 'ctimeMs'].every((key) => info[key as keyof typeof info] === grant[key as keyof FileIdentity])) {
        await handle.close(); this.grants.delete(token); return new Response(null, { status: 410 });
      }
      const range = byteRange(request.headers.get('range'), info.size);
      if (!range) { await handle.close(); return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } }); }
      const { start, end } = range;
      const partial = request.headers.has('range');
      const headers: Record<string, string> = { 'Content-Type': grant.mime, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      if (request.method === 'HEAD') { await handle.close(); return new Response(null, { status: partial ? 206 : 200, headers }); }
      const body = Readable.toWeb(handle.createReadStream({ start, end, autoClose: true })) as ReadableStream<Uint8Array>;
      return new Response(body, { status: partial ? 206 : 200, headers });
    } catch { await handle?.close().catch(() => undefined); return new Response(null, { status: 404 }); }
  }
}
