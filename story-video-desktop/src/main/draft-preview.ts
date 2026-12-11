import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { projectSchema, type Project } from '../shared/project';
import { exportVideo } from './exporter';

/** 预览是独立临时成片，不替换项目、素材或用户已导出的文件。 */
export async function renderDraftPreview(raw: Project, parent: string, signal: AbortSignal, cacheDirectory?: string): Promise<{ file: string; directory: string; reused: number; saved: number; unavailable: number }> {
  const project = projectSchema.parse(raw); signal.throwIfAborted();
  await mkdir(parent, { recursive: true, mode: 0o700 }); const directory = await mkdtemp(path.join(parent, 'yingxu-preview-'));
  try {
    const file = path.join(directory, '预览.mp4');
    const size = project.aspect === 'portrait' ? { width: 320, height: 568 } : { width: 568, height: 320 };
    const counts = { reused: 0, saved: 0, unavailable: 0 };
    await exportVideo({ project, outputPath: file, size, signal, cacheDirectory, onProgress() {}, onCache: (event) => { counts[event.result]++; } });
    signal.throwIfAborted(); return { file, directory, ...counts };
  } catch (cause) { await rm(directory, { recursive: true, force: true }); throw cause; }
}
