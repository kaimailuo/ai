import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { localASRScanResultSchema, localASRSchema, parseWhisperResult, type LocalASRFileInspection, type LocalASRRequest, type LocalASRResult, type LocalASRScanResult } from '../shared/local-asr';
import { assertMedia, AUDIO_EXTENSIONS } from './media-files';
import { resolveFfmpeg, runFfmpeg } from './exporter';
import { assertDiskBudget, DISK_RESERVE } from './resources';
import { loadPcmWave } from './audio/wav';
import { fileDigest } from './render-cache';

export async function inspectLocalASRFiles(raw: { engine: string; model: string }): Promise<LocalASRFileInspection> {
  const result: LocalASRFileInspection = {
    engine: raw.engine ? 'invalid' : 'missing',
    model: raw.model ? 'invalid' : 'missing',
  };
  if (raw.engine && path.isAbsolute(raw.engine)) {
    try {
      const file = await stat(raw.engine); await access(raw.engine, constants.X_OK);
      result.engine = file.isFile() ? 'ready' : 'invalid';
    } catch { result.engine = 'invalid'; }
  }
  if (raw.model && path.isAbsolute(raw.model) && path.extname(raw.model).toLowerCase() === '.bin') {
    try {
      const file = await stat(raw.model);
      result.modelBytes = file.size;
      result.model = file.isFile() && file.size > 0 && file.size <= 4 * 1024 ** 3 ? 'ready' : 'invalid';
    } catch { result.model = 'invalid'; }
  }
  return result;
}

/** 只读扫描用户明确选择的目录；不读取模型内容、不跟随符号链接、不启动候选程序。 */
export async function scanLocalASRDirectory(directory: string): Promise<LocalASRScanResult> {
  if (!path.isAbsolute(directory)) throw new Error('本地识别目录必须是绝对路径。');
  const root = await stat(directory);
  if (!root.isDirectory()) throw new Error('本地识别目录不是普通目录。');
  const candidates: LocalASRScanResult['candidates'] = [];
  const warnings: string[] = []; let inspectedFiles = 0; let skippedFiles = 0; let limited = false;
  const visit = async (current: string, depth: number): Promise<void> => {
    if (depth > 5 || candidates.length >= 100) return;
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); }
    catch { skippedFiles += 1; return; }
    for (const entry of entries) {
      if (candidates.length >= 100) { limited = true; return; }
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) { skippedFiles += 1; continue; }
      if (entry.isDirectory()) { await visit(full, depth + 1); continue; }
      if (!entry.isFile()) { skippedFiles += 1; continue; }
      if (inspectedFiles >= 5000) { limited = true; return; }
      inspectedFiles += 1;
      if (path.extname(entry.name).toLowerCase() === '.bin') {
        try { const file = await stat(full); if (file.size > 0 && file.size <= 4 * 1024 ** 3) candidates.push({ path: full, kind: 'model', name: entry.name, bytes: file.size }); else skippedFiles += 1; }
        catch { skippedFiles += 1; }
        continue;
      }
      try { await access(full, constants.X_OK); candidates.push({ path: full, kind: 'engine', name: entry.name }); }
      catch { /* 普通不可执行文件不是 whisper-cli 候选。 */ }
    }
  };
  await visit(directory, 0);
  if (limited) warnings.push('目录扫描达到候选或文件上限，未继续读取其余内容。');
  if (skippedFiles) warnings.push(`有 ${skippedFiles} 项无法读取、不是普通文件或被符号链接跳过。`);
  return localASRScanResultSchema.parse({ directory, candidates, inspectedFiles, skippedFiles, warnings });
}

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
