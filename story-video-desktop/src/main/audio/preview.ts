import { mkdir, mkdtemp, rm, statfs } from 'node:fs/promises';
import path from 'node:path';
import { projectSchema, type Project } from '../../shared/project';
import { assertMediaReport, checkProjectMedia } from '../media-check';
import { resolveFfmpeg, runFfmpeg } from '../exporter';
import { prepareAudioMix } from './mix';

/** 仅写入新建的试听临时目录；调用方释放授权后删除该目录。 */
export async function renderAudioPreview(raw: Project, parent: string, signal: AbortSignal): Promise<{ file: string; directory: string }> {
  const project = projectSchema.parse(raw); signal.throwIfAborted();
  const effectDurations = new Map<string, number>();
  assertMediaReport(await checkProjectMedia(project, { signal, kinds: ['narration', 'speech', 'bgm', 'soundEffect', 'video'], effectDurations }));
  const total = project.scenes.reduce((sum, scene) => sum + Math.round(scene.duration * 30) / 30, 0);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const disk = await statfs(parent);
  if (disk.bavail * disk.bsize < total * 48000 * 4 * 6 + 512 * 1024 ** 2) throw new Error('试听临时空间不足，请缩短项目或释放磁盘空间。');
  const directory = await mkdtemp(path.join(parent, 'yingxu-audio-'));
  try {
    const binary = await resolveFfmpeg(); const run = (args: string[], duration: number) => runFfmpeg(binary, args, { cwd: directory, signal, duration, progress() {} });
    const audio = await prepareAudioMix(project, directory, signal, run, effectDurations);
    const file = path.join(directory, '试听.m4a');
    await run([...audio.inputs, '-filter_complex', audio.filters.join(';'), '-map', '[audio]', '-vn', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-t', String(total), '-movflags', '+faststart', file], total);
    signal.throwIfAborted(); return { file, directory };
  } catch (cause) { await rm(directory, { recursive: true, force: true }); throw cause; }
}
