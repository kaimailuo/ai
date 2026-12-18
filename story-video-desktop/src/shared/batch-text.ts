import { z } from 'zod';
import { createProject, type Project } from './project';
import type { MediaCheckReport } from './media-check';

export const batchTextItemSchema = z.object({
  name: z.string().trim().min(1).max(255),
  text: z.string().trim().min(1).max(30_000),
}).strict();

export type BatchTextItem = z.infer<typeof batchTextItemSchema>;

export const MAX_BATCH_TEXT_LENGTH = 30_000;

/** 只检查选中的候选录音。当前项目中的缺图、旧配音或其他集的素材不参与本次判断。 */
export async function prepareBatchPair(project: Project, text: string, path: string, check: (candidate: Project) => Promise<MediaCheckReport>): Promise<Partial<Project>> {
  if (!path || path.length > 4096) throw new Error('无法关联本地配音，请重新选择文件。');
  const report = await check({ ...createProject(), captions: false, narrationMode: 'global', narrationPath: path });
  const track = report.items.find(item => item.kind === 'narration' && item.path === path && item.active);
  if (track?.status !== 'ok') throw new Error(track?.messages.join('、') || '未能确认配音可用，文案和配音均未替换。');
  const patch: Partial<Project> = { script: text, narrationPath: path, narrationMode: 'global' };
  const edit = project.audioEdit;
  if (edit && path !== project.narrationPath && (edit.narration.start || edit.narration.end !== null)) {
    patch.audioEdit = { ...edit, narration: { ...edit.narration, start: 0, end: null } };
  }
  return patch;
}

/** 仅匹配同目录同名的配音，不从相邻集或其他季借用文件。 */
export function batchTextGroups<T extends { name: string; webkitRelativePath: string }>(files: readonly T[], localPath?: (file: T) => string) {
  const audio = new Map<string, T[]>();
  const entries: { file: T; relative: string; key: string }[] = [];
  for (const file of files) {
    const relative = file.webkitRelativePath || file.name;
    if (relative.split('/').some(part => part.startsWith('.'))) continue;
    if (!/\.(?:txt|md|mp3|wav|m4a|aac|flac|ogg)$/iu.test(file.name)) continue;
    const location = file.webkitRelativePath || localPath?.(file) || file.name;
    const key = location.replace(/\.[^.]+$/u, '');
    if (/\.(?:txt|md)$/iu.test(file.name)) entries.push({ file, relative, key });
    else if (/\.(?:mp3|wav|m4a|aac|flac|ogg)$/iu.test(file.name)) {
      const group = audio.get(key) ?? [];
      group.push(file); audio.set(key, group);
    }
  }
  if (entries.some(entry => entry.file.webkitRelativePath)) {
    const order = new Intl.Collator('zh-CN', { numeric: true });
    entries.sort((a, b) => order.compare(a.relative, b.relative));
  }
  return entries.map(({ file, relative, key }) => ({ file, relative, recordings: audio.get(key) ?? [] }));
}

/** 清理 UTF-8 BOM 和 Windows 换行；不改写正文语义。 */
export function normalizeBatchText(name: string, text: string): BatchTextItem {
  return batchTextItemSchema.parse({
    name: name.replace(/^.*[\\/]/u, '').trim(),
    text: text.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n').trim(),
  });
}

export function mergeBatchText(current: string, incoming: string): string {
  const merged = [current.trim(), incoming.trim()].filter(Boolean).join('\n\n');
  if (merged.length > MAX_BATCH_TEXT_LENGTH) throw new Error(`合并后的文案超过 ${MAX_BATCH_TEXT_LENGTH} 字符上限。`);
  return merged;
}
