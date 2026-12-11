import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { projectSchema, type Project } from '../shared/project';
import { projectSrt } from '../shared/captions';
import { projectAss } from '../shared/subtitle-files';

export async function exportSubtitles(project: Project, outputPath: string, format: 'srt' | 'ass' = 'srt'): Promise<string> {
  const parsed = projectSchema.parse(project);
  const srt = format === 'ass' ? projectAss(parsed) : projectSrt(parsed);
  if (!path.isAbsolute(outputPath) || path.extname(outputPath).toLowerCase() !== `.${format}`) throw new Error(`字幕导出目标必须是本地 ${format.toUpperCase()} 文件。`);
  const temporary = `${outputPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, srt, { flag: 'wx', mode: 0o600 });
    await rename(temporary, outputPath);
    return outputPath;
  } finally { await rm(temporary, { force: true }); }
}
