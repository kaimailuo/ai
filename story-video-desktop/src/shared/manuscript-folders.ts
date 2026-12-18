import { z } from 'zod';
import type { Manuscript } from './script-desk';

/** 项目内的逻辑目录，只记录相对名称。 */
export const folderPath = z.string().min(1).max(500).refine(path => path.split('/').length <= 12 && path.split('/').every(name =>
  !!name && name === name.trim() && name.length <= 100 && !/^[._]|[\\:*?"<>|\p{Cc}]/u.test(name)
  && !['skills', '引用来源'].includes(name.toLowerCase())), '请用斜线分隔文件夹名，避开特殊符号、隐藏目录和只读来源。');
export const folderList = z.array(folderPath).max(100, '一个项目最多保存 100 个稿件文件夹。');

export function foldersFor(items: readonly Manuscript[], saved: readonly string[] = []): string[] {
  const paths = new Set<string>();
  for (const path of [...saved, ...items.map(item => item.folder)]) {
    if (!path) continue;
    let prefix = '';
    for (const part of path.split('/')) {
      prefix = prefix ? prefix + '/' + part : part;
      paths.add(prefix);
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function changeFolder(items: Manuscript[], saved: string[], from: string, to: string) {
  const paths = foldersFor(items, saved);
  const inside = (folder: string) => folder === from || folder.startsWith(from + '/');
  if (from && !paths.includes(from)) throw new Error('文件夹已改变，请重新选择。');
  if (!to) {
    if (!from || items.some(item => item.folder && inside(item.folder)) || paths.some(path => path !== from && inside(path))) {
      throw new Error('请先移出稿件和子文件夹。');
    }
    return { scriptDesk: items, manuscriptFolders: paths.filter(path => path !== from) };
  }
  const checked = folderPath.safeParse(to);
  if (!checked.success) throw new Error(checked.error.issues[0].message);
  if (paths.includes(to)) throw new Error('同名文件夹已存在。');
  if (from && inside(to)) throw new Error('不能将文件夹移到自身内部。');
  const move = (path: string) => from && inside(path) ? to + path.slice(from.length) : path;
  const next = items.map(item => item.folder && inside(item.folder) ? { ...item, folder: move(item.folder) } : item);
  const folders = folderList.safeParse(foldersFor(next, [...paths.map(move), to]));
  if (!folders.success) throw new Error(folders.error.issues[0].message);
  return { scriptDesk: next, manuscriptFolders: folders.data };
}
