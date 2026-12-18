import { lstat, realpath, readdir } from 'node:fs/promises';
import path from 'node:path';
import { catalogScanResultSchema, type CatalogEntry, type CatalogScanEntry, type CatalogScanResult } from '../shared/project-catalog';
import type { Project } from '../shared/project';
import { readProjectFile } from './project-package';

const MAX_DEPTH = 4;
const MAX_FILES = 1000;

function invalidEntry(file: string, reason: string): CatalogScanEntry {
  return { path: file, status: 'invalid', title: null, category: null, reason: reason.slice(0, 500) };
}

function validEntry(file: string, project: Pick<Project, 'title' | 'category'>, registered: boolean): CatalogScanEntry {
  return { path: file, status: registered ? 'registered' : 'unregistered', title: project.title, category: project.category, reason: null };
}

async function walk(directory: string, depth: number, files: string[], warnings: string[]): Promise<boolean> {
  if (depth > MAX_DEPTH || files.length >= MAX_FILES) return true;
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (warnings.length < 20) warnings.push(`${directory}：无法读取目录（${error instanceof Error ? error.message : '未知错误'}）。`); return false; }
  let truncated = false;
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (files.length >= MAX_FILES) { truncated = true; break; }
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (depth < MAX_DEPTH) truncated = (await walk(target, depth + 1, files, warnings)) || truncated;
      continue;
    }
    if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.json') files.push(target);
  }
  return truncated;
}

/** 只读扫描用户明确选择的目录；不跟随符号链接、不写入目录、不自动打开项目。 */
export async function scanProjectDirectory(root: string, registered: readonly CatalogEntry[]): Promise<CatalogScanResult> {
  if (!path.isAbsolute(root)) throw new Error('扫描目录必须是本机绝对路径。');
  const canonicalRoot = await realpath(root);
  const info = await lstat(canonicalRoot);
  if (!info.isDirectory()) throw new Error('请选择本机目录。');
  const files: string[] = []; const warnings: string[] = [];
  const truncated = await walk(canonicalRoot, 0, files, warnings);
  const registeredPaths = new Set(registered.map((entry) => entry.path));
  const entries: CatalogScanEntry[] = [];
  for (const file of files) {
    let canonical: string;
    try { canonical = await realpath(file); }
    catch (error) { entries.push(invalidEntry(file, error instanceof Error ? error.message : '文件路径无法解析。')); continue; }
    try {
      const project = await readProjectFile(canonical);
      entries.push(validEntry(canonical, project, registeredPaths.has(canonical)));
    } catch (error) {
      entries.push(invalidEntry(canonical, error instanceof Error ? error.message : '项目文件校验失败。'));
    }
  }
  return catalogScanResultSchema.parse({ root: canonicalRoot, entries, scannedFiles: files.length, skippedFiles: entries.filter((entry) => entry.status === 'invalid').length, truncated, warnings });
}
