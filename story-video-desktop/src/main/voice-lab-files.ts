import { copyFile, lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { assertMedia, AUDIO_EXTENSIONS } from './media-files';
import { voiceLabScanResultSchema, type VoiceLabScanCandidate, type VoiceLabScanResult } from '../shared/voice-lab';

const MAX_INSPECTED_FILES = 5000;
const MAX_CANDIDATES = 200;
const MANIFEST_FILE_NAMES = new Set(['voicelab_manifest_v1.json', 'voicelab-manifest-v1.json']);

interface ManifestRecord {
  path?: string;
  file?: string;
  audioPath?: string;
  audio?: string;
  name?: string;
  voice?: string;
  voiceId?: string;
  provider?: string;
  createdAt?: string;
}

function textField(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim().length <= max ? value.trim() : undefined;
}

function manifestRecords(raw: unknown): { version: 'voicelab_manifest_v1' | null; entries: ManifestRecord[] } {
  const source = Array.isArray(raw) ? { entries: raw } : raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const version = source.version === 'voicelab_manifest_v1' ? 'voicelab_manifest_v1' : null;
  const values = Array.isArray(source.entries) ? source.entries : Array.isArray(source.records) ? source.records : Array.isArray(source.files) ? source.files : [];
  const entries = values.flatMap((value): ManifestRecord[] => {
    if (!value || typeof value !== 'object') return [];
    const item = value as Record<string, unknown>;
    return [{
      path: textField(item.path, 4096), file: textField(item.file, 4096), audioPath: textField(item.audioPath, 4096), audio: textField(item.audio, 4096),
      name: textField(item.name, 200), voice: textField(item.voice, 200) ?? textField(item.voiceId, 200), provider: textField(item.provider, 100), createdAt: textField(item.createdAt, 100),
    }];
  });
  return { version, entries };
}

function manifestKey(directory: string, value: string): string | null {
  const candidate = path.resolve(directory, value);
  const relative = path.relative(directory, candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return candidate;
}

function validDate(value: string | undefined, fallback: string): string {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : fallback;
}

async function listFiles(directory: string, files: string[], warnings: string[], state: { inspected: number; skipped: number }): Promise<void> {
  if (state.inspected >= MAX_INSPECTED_FILES) return;
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch { warnings.push(`无法读取目录：${path.basename(directory)}`); state.skipped += 1; return; }
  for (const entry of entries) {
    if (state.inspected >= MAX_INSPECTED_FILES) return;
    const fullPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) { state.skipped += 1; continue; }
    if (entry.isDirectory()) { await listFiles(fullPath, files, warnings, state); continue; }
    if (!entry.isFile()) { state.skipped += 1; continue; }
    state.inspected += 1;
    files.push(fullPath);
  }
}

/** 只读扫描本地配音目录，兼容带/不带 voicelab_manifest_v1 清单的部分恢复。 */
export async function scanVoiceLabDirectory(directory: string): Promise<VoiceLabScanResult> {
  if (!path.isAbsolute(directory)) throw new Error('配音历史扫描目录必须是绝对路径。');
  const root = await lstat(directory).catch(() => null);
  if (!root?.isDirectory()) throw new Error(`扫描目录不存在或不是文件夹：${path.basename(directory)}`);
  const files: string[] = [];
  const warnings: string[] = [];
  const state = { inspected: 0, skipped: 0 };
  await listFiles(directory, files, warnings, state);

  const manifests = new Map<string, ManifestRecord>();
  let manifestFiles = 0;
  for (const file of files) {
    if (!MANIFEST_FILE_NAMES.has(path.basename(file).toLowerCase())) continue;
    manifestFiles += 1;
    try {
      const parsed = manifestRecords(JSON.parse(await readFile(file, 'utf8')));
      for (const entry of parsed.entries) {
        const reference = entry.path ?? entry.file ?? entry.audioPath ?? entry.audio;
        if (!reference) continue;
        const key = manifestKey(path.dirname(file), reference);
        if (key) manifests.set(key, entry);
      }
    } catch { warnings.push(`清单无法读取：${path.basename(file)}`); state.skipped += 1; }
  }

  const candidates: VoiceLabScanCandidate[] = [];
  for (const file of files) {
    if (!AUDIO_EXTENSIONS.includes(path.extname(file).toLowerCase()) || candidates.length >= MAX_CANDIDATES) continue;
    const info = await lstat(file).catch(() => null);
    if (!info?.isFile()) { state.skipped += 1; continue; }
    const metadata = manifests.get(file);
    const name = metadata?.name || path.basename(file);
    const candidate = {
      path: file,
      name,
      voice: metadata?.voice ?? '',
      provider: metadata?.provider ?? (metadata ? 'voicelab_manifest_v1' : '本地扫描'),
      createdAt: validDate(metadata?.createdAt, info.mtime.toISOString()),
      manifestVersion: metadata ? 'voicelab_manifest_v1' as const : null,
    } satisfies VoiceLabScanCandidate;
    candidates.push(candidate);
  }
  if (state.inspected >= MAX_INSPECTED_FILES) warnings.push(`扫描已达到 ${MAX_INSPECTED_FILES} 个文件上限。`);
  if (candidates.length >= MAX_CANDIDATES) warnings.push(`候选已达到 ${MAX_CANDIDATES} 条上限。`);
  return voiceLabScanResultSchema.parse({ directory, candidates, inspectedFiles: state.inspected, manifestFiles, skippedFiles: state.skipped, warnings: [...new Set(warnings)].slice(0, 20) });
}

/** 复制本地配音到用户明确选择的位置，不转码、不删除源文件。 */
export async function copyVoiceAudio(source: string, target: string): Promise<void> {
  await assertMedia(source, AUDIO_EXTENSIONS);
  if (!path.isAbsolute(target) || !AUDIO_EXTENSIONS.includes(path.extname(target).toLowerCase())) {
    throw new Error(`不支持的音频保存路径：${path.basename(target)}`);
  }
  await copyFile(source, target);
}
