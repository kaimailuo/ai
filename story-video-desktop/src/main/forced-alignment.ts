import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, mkdtemp, open, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { alignmentLines, forcedAlignmentSchema, parseForcedAlignment, type ForcedAlignmentRequest, type ForcedAlignmentResult } from '../shared/forced-alignment';
import { assertMedia, AUDIO_EXTENSIONS } from './media-files';
import { resolveFfmpeg, runFfmpeg } from './exporter';
import { assertDiskBudget, DISK_RESERVE } from './resources';
import { loadPcmWave } from './audio/wav';
import { fileDigest } from './render-cache';

/** 仅调用用户原生选择并确认的本地 MFA 3.3 align_one；不寻找／下载模型。 */
export async function runForcedAlignment(raw: ForcedAlignmentRequest, parent: string, signal: AbortSignal): Promise<ForcedAlignmentResult> {
  const request = forcedAlignmentSchema.parse(raw); const lines = alignmentLines(request.transcript); signal.throwIfAborted();
  if (![request.engine, request.dictionary, request.model, request.audio].every((file) => path.isAbsolute(file)) || path.extname(request.model).toLowerCase() !== '.zip' || path.extname(request.dictionary).toLowerCase() !== '.dict') throw new Error('请明确选择本地 MFA 程序、.dict 发音词典与 .zip 声学模型。');
  await access(request.engine, constants.X_OK);
  for (const [file, limit] of [[request.engine, 128 * 1024 ** 2], [request.dictionary, 128 * 1024 ** 2], [request.model, 4 * 1024 ** 3]] as const) {
    const info = await stat(file); if (!info.isFile() || !info.size || info.size > limit) throw new Error('程序、词典或模型不是有效的有界普通文件。');
  }
  await assertMedia(request.audio, AUDIO_EXTENSIONS); await mkdir(parent, { recursive: true, mode: 0o700 });
  // 为模型解压与特征文件留额外空间；不是对外部程序的磁盘硬限制。
  await assertDiskBudget(parent, DISK_RESERVE + 4 * 1024 ** 3);
  const directory = await mkdtemp(path.join(parent, 'align-')); const started = Date.now();
  try {
    const formats: Record<string, string> = { '.mp3': 'mp3', '.wav': 'wav', '.m4a': 'mov', '.aac': 'aac', '.flac': 'flac', '.ogg': 'ogg' };
    await runFfmpeg(await resolveFfmpeg(), ['-protocol_whitelist', 'file,pipe', '-f', formats[path.extname(request.audio).toLowerCase()], '-i', request.audio, '-vn', '-t', '61', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', 'input.wav'], { signal, cwd: directory, duration: 60, progress() {} });
    const wave = await loadPcmWave(path.join(directory, 'input.wav'));
    if (wave.duration < 0.1 || wave.duration > 60) throw new Error('本地对齐仅支持 0.1–60 秒音频，不会静默截断。');
    const audioSha256 = await fileDigest(path.join(directory, 'input.wav'), signal);
    await writeFile(path.join(directory, 'transcript.txt'), lines.join('\n'), { mode: 0o600, flag: 'wx' });
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const child = spawn(request.engine, ['align_one', path.join(directory, 'input.wav'), path.join(directory, 'transcript.txt'), request.dictionary, request.model, path.join(directory, 'alignment.json'), '--output_format', 'json', '--no_tokenization'], {
        shell: false, cwd: directory, stdio: ['ignore', 'ignore', 'ignore'],
        env: { PATH: `${path.dirname(request.engine)}:/usr/bin:/bin`, LANG: 'en_US.UTF-8', TMPDIR: directory, MFA_ROOT_DIR: path.join(directory, 'mfa'), OMP_NUM_THREADS: '2', OPENBLAS_NUM_THREADS: '2', MKL_NUM_THREADS: '2', HF_HUB_OFFLINE: '1', HF_DATASETS_OFFLINE: '1' },
      });
      let timedOut = false; const stop = () => { child.kill('SIGTERM'); };
      const timer = setTimeout(() => { timedOut = true; stop(); }, 10 * 60 * 1000); timer.unref();
      signal.addEventListener('abort', stop, { once: true }); if (signal.aborted) stop();
      const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); };
      child.once('error', () => { cleanup(); reject(new Error('本地 MFA 无法启动，请检查安装环境及程序权限。')); });
      child.once('close', (code) => { cleanup(); if (signal.aborted) reject(signal.reason); else if (timedOut || code !== 0) reject(new Error('本地 MFA 对齐失败或超时，未重试；请核对 3.3 align_one、词典与声学模型。')); else resolve(); });
    });
    signal.throwIfAborted();
    const file = await open(path.join(directory, 'alignment.json'), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const info = await file.stat(); if (!info.isFile() || !info.size || info.size > 4 * 1024 ** 2) throw new Error('对齐结果不是 1 字节–4 MiB 的普通文件。');
      const buffer = Buffer.alloc(info.size + 1); const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== info.size) throw new Error('对齐结果读取时已变化。');
      const parsed = parseForcedAlignment(JSON.parse(buffer.subarray(0, bytesRead).toString('utf8')), wave.duration, lines.join('\n'));
      signal.throwIfAborted(); return { ...parsed, engine: 'mfa-align-one', seconds: wave.duration, elapsedMs: Date.now() - started, audioSha256 };
    } finally { await file.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}
