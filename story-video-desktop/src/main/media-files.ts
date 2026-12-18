import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import type { Project } from '../shared/project';

async function fileIdentity(file: string) {
  try { return await stat(file, { bigint: true }); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** 同一文件可能通过目录别名、大小写或硬链接被再次选作输出。 */
export async function assertSeparateOutput(target: string, sources: Iterable<string>) {
  const files = new Set(sources);
  const conflict = new Error('保存结果不能覆盖源图或项目素材，请另选文件名。');
  if (files.has(target)) throw conflict;
  const output = await fileIdentity(target);
  if (!output) return;
  for (const file of files) {
    if (!path.isAbsolute(file)) continue;
    const input = await fileIdentity(file);
    if (input && input.dev === output.dev && input.ino === output.ino) throw conflict;
  }
}

export function projectVisualFiles(project: Project): string[] {
  return [
    ...project.scenes.flatMap(scene => [scene.imagePath, scene.video?.path,
      ...scene.imageVersions?.map(item => item.path) ?? [], ...scene.videoVersions?.map(item => item.path) ?? []]),
    ...project.visualLibrary?.characters.flatMap(card => card.referencePaths) ?? [],
    ...project.assetAlbums?.flatMap(album => album.items.map(item => item.path)) ?? [],
    ...project.scriptDesk?.flatMap(item => item.turns?.flatMap(turn => turn.imagePaths ?? []) ?? []) ?? [],
    ...project.scriptDesk?.flatMap(item => item.otherSessions?.flatMap(row => row.turns.flatMap(turn => turn.imagePaths ?? [])) ?? []) ?? [],
    ...project.playgroundJobs?.flatMap(job => [...job.referencePaths, ...job.assets.map(item => item.path)]) ?? [],
    ...project.bookSelection?.flatMap(book => [book.coverPath, ...book.detailPaths]) ?? [],
    ...project.assetSources?.sources.map(item => item.localPath) ?? [],
  ].filter((file): file is string => Boolean(file));
}

export async function resolveFfmpeg(): Promise<string> {
  const candidates = [ffmpegStatic?.replace(/app\.asar\//, 'app.asar.unpacked/'), '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    try { await access(candidate, constants.X_OK); return candidate; } catch { /* 尝试下一个已知路径。 */ }
  }
  throw new Error('未找到可执行的 FFmpeg，请重新安装客户端。');
}

export async function assertMedia(filePath: string, extensions: readonly string[]): Promise<void> {
  if (!path.isAbsolute(filePath) || !extensions.includes(path.extname(filePath).toLowerCase())) throw new Error(`不支持的素材路径：${path.basename(filePath)}`);
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) throw new Error(`素材不存在或不是普通文件：${path.basename(filePath)}`);
  await access(filePath, constants.R_OK).catch(() => { throw new Error(`素材不可读取：${path.basename(filePath)}`); });
}

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'];
