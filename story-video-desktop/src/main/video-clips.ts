import { spawn } from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';
import { assertMedia, resolveFfmpeg } from './media-files';

export const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm'];
export function videoInput(file: string, start = 0): string[] {
  if (!path.isAbsolute(file) || !VIDEO_EXTENSIONS.includes(path.extname(file).toLowerCase())) throw new Error('只接受本地 MP4／MOV／WebM 视频。');
  return ['-protocol_whitelist', 'file,pipe', '-f', path.extname(file).toLowerCase() === '.webm' ? 'matroska' : 'mov', '-ss', String(start), '-i', file];
}
/** 白名单本地解复用、实际解码计帧；不接受播放列表或远端协议。 */
export async function inspectVideo(file: string, options: { start?: number; duration?: number; signal?: AbortSignal; timeoutMs?: number; thumbnail?: boolean; requireAudio?: boolean } = {}): Promise<{ duration: number; frames: number; preview?: string }> {
  await assertMedia(file, VIDEO_EXTENSIONS); options.signal?.throwIfAborted();
  const binary = await resolveFfmpeg();
  const result = await new Promise<{ frames: number; metadata: string; bytes: Buffer }>((resolve, reject) => {
    const args = options.thumbnail ? ['-an', '-vf', 'scale=640:640:force_original_aspect_ratio=decrease', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1'] : ['-map', '0:v:0', '-map', options.requireAudio ? '0:a:0' : '0:a:0?', '-vf', 'fps=30', ...(options.duration ? ['-t', String(options.duration)] : ['-t', '1']), '-f', 'null', '-'];
    const child = spawn(binary, ['-nostdin', '-hide_banner', '-xerror', '-max_alloc', '268435456', '-threads', '1', ...(!options.thumbnail ? ['-progress', 'pipe:1', '-nostats'] : []), ...videoInput(file, options.start), ...args], { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let metadata = ''; let stdout = ''; let frames = 0; let size = 0; const buffers: Buffer[] = []; let timedOut = false; let oversized = false;
    const stop = () => { child.kill('SIGKILL'); };
    const timer = setTimeout(() => { timedOut = true; stop(); }, options.timeoutMs ?? 30000); timer.unref();
    options.signal?.addEventListener('abort', stop, { once: true }); if (options.signal?.aborted) stop();
    child.stderr.on('data', (chunk: Buffer) => { metadata = (metadata + chunk.toString()).slice(-32000); });
    child.stdout.on('data', (chunk: Buffer) => {
      if (options.thumbnail) { size += chunk.length; if (size > 16 * 1024 ** 2) { oversized = true; stop(); } else buffers.push(chunk); }
      else { stdout += chunk.toString(); const lines = stdout.split('\n'); stdout = lines.pop()!.slice(-2048); for (const line of lines) if (/^frame=\d+$/.test(line)) frames = Math.max(frames, Number(line.slice(6))); }
    });
    const cleanup = () => { clearTimeout(timer); options.signal?.removeEventListener('abort', stop); };
    child.once('error', () => { cleanup(); reject(new Error('视频解码器无法启动。')); });
    child.once('close', (code) => { cleanup(); if (options.signal?.aborted) reject(options.signal.reason); else if (timedOut || oversized || code !== 0) reject(new Error('视频解码失败、超时或超过资源限制，请转为普通 MP4 后重试。')); else resolve({ frames, metadata, bytes: Buffer.concat(buffers) }); });
  });
  const durationMatch = result.metadata.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = durationMatch ? Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]) : 0;
  if (!Number.isFinite(duration) || duration < 1 || duration > 21600) throw new Error('视频需要明确的 1 秒–6 小时片长。');
  if (!options.thumbnail && result.frames < (options.duration ? Math.round(options.duration * 30) : 1)) throw new Error('所选视频区间不足镜头时长或没有可解码视频帧。');
  return { duration, frames: result.frames, ...(options.thumbnail ? { preview: `data:image/jpeg;base64,${(await sharp(result.bytes).jpeg({ quality: 80 }).toBuffer()).toString('base64')}` } : {}) };
}
