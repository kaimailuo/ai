import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { localASRSchema, parseWhisperResult, type LocalASRRequest, type LocalASRResult } from '../shared/local-asr';
import { assertMedia, AUDIO_EXTENSIONS } from './media-files';
import { resolveFfmpeg, runFfmpeg } from './exporter';
import { assertDiskBudget, DISK_RESERVE } from './resources';
import { loadPcmWave } from './audio/wav';
import { fileDigest } from './render-cache';

/** 不下载、不寻找云端后备；调用方须核对程序由用户原生选择并明确确认。 */
export async function runLocalASR(raw: LocalASRRequest, parent: string, signal: AbortSignal): Promise<LocalASRResult> {
  const request = localASRSchema.parse(raw); signal.throwIfAborted();
  if (![request.engine, request.model, request.audio].every((file) => path.isAbsolute(file)) || path.extname(request.model).toLowerCase() !== '.bin') throw new Error('请明确选择本机 whisper-cli、GGML .bin 模型及音频。');
  await access(request.engine, constants.X_OK); const model = await stat(request.model);
  if (!model.isFile() || !model.size || model.size > 4 * 1024 ** 3) throw new Error('模型必须是 1 字节–4 GiB 的本地普通 .bin 文件。');
  await assertMedia(request.audio, AUDIO_EXTENSIONS); await mkdir(parent, { recursive: true, mode: 0o700 }); await assertDiskBudget(parent, DISK_RESERVE);
  const directory = await mkdtemp(path.join(parent, 'asr-')); const started = Date.now();
  try {
    const binary = await resolveFfmpeg(); const formats: Record<string, string> = { '.mp3': 'mp3', '.wav': 'wav', '.m4a': 'mov', '.aac': 'aac', '.flac': 'flac', '.ogg': 'ogg' };
    await runFfmpeg(binary, ['-protocol_whitelist', 'file,pipe', '-f', formats[path.extname(request.audio).toLowerCase()], '-i', request.audio, '-vn', '-t', '61', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', 'input.wav'], { signal, cwd: directory, duration: 60, progress() {} });
    const wave = await loadPcmWave(path.join(directory, 'input.wav'));
    if (wave.duration > 60 || wave.duration < 0.1) throw new Error('当前本地识别仅支持 0.1–60 秒音频，请先裁切源文件；不会静默截断。');
    const audioSha256 = await fileDigest(path.join(directory, 'input.wav'), signal);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(request.engine, ['-m', request.model, '-f', path.join(directory, 'input.wav'), '-l', request.language, '-t', '2', '-ng', '-ojf', '-of', path.join(directory, 'recognition'), ...(request.level === 'tokens' ? ['-ml', '1', '-sow'] : [])], { shell: false, cwd: directory, stdio: ['ignore', 'ignore', 'ignore'], env: { PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', TMPDIR: directory } });
      let timedOut = false; const stop = () => { child.kill('SIGTERM'); };
      const timer = setTimeout(() => { timedOut = true; stop(); }, 10 * 60 * 1000); timer.unref();
      signal.addEventListener('abort', stop, { once: true }); if (signal.aborted) stop();
      const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); };
      child.once('error', () => { cleanup(); reject(new Error('本地 whisper-cli 无法启动，请核对程序与系统架构。')); });
      child.once('close', (code) => { cleanup(); if (signal.aborted) reject(signal.reason); else if (timedOut || code !== 0) reject(new Error('本地识别失败或超过十分钟；未重试、未使用云端服务。')); else resolve(); });
    });
    const output = path.join(directory, 'recognition.json'); if ((await stat(output)).size > 4 * 1024 ** 2) throw new Error('识别结果超过 4 MiB，未读取。');
    const cues = parseWhisperResult(JSON.parse(await readFile(output, 'utf8')), wave.duration, request.level);
    signal.throwIfAborted(); return { cues, seconds: wave.duration, elapsedMs: Date.now() - started, level: request.level, engine: 'whisper.cpp', audioSha256 };
  } finally { await rm(directory, { recursive: true, force: true }); }
}
