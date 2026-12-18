import { link, open, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { parseScenePlanFile, type ScenePlanFile } from '../shared/scene-plan';

export async function readScenePlan(file: string): Promise<ScenePlanFile> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > 4 * 1024 * 1024) throw new Error('分镜协作 JSON 必须是 4 MiB 以内的普通文件。');
    const buffer = Buffer.alloc(before.size + 1); let size = 0;
    while (size < buffer.length) {
      const next = await handle.read(buffer, size, buffer.length - size, size);
      if (!next.bytesRead) break;
      size += next.bytesRead;
    }
    const after = await handle.stat();
    if (size !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('分镜协作 JSON 在读取期间改变，请重新选择。');
    let value: unknown;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)).replace(/^\uFEFF/u, '')); }
    catch { throw new Error('分镜协作 JSON 不是有效的 UTF-8 JSON 文件。'); }
    return parseScenePlanFile(value);
  } finally { await handle.close(); }
}

export async function writeScenePlan(file: string, raw: ScenePlanFile): Promise<string> {
  const plan = parseScenePlanFile(raw, 'export');
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.json') throw new Error('分镜协作导出目标必须是本地 JSON 文件。');
  // 原生面板允许选择任意 JSON。仅同格式协作文件可被另一次导出替换。
  let exists = false;
  try {
    const previous = await readScenePlan(file);
    if (Array.isArray(plan) || Array.isArray(previous)) throw new Error('分句数组可能含额外信息，请另存。');
    exists = true;
  }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new Error('目标已有其他内容，请另选文件名，避免覆盖项目或素材包清单。');
    }
  }
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(plan, null, 2), { flag: 'wx', mode: 0o600 });
    if (exists) await rename(temporary, file);
    else await link(temporary, file);
    return file;
  } finally { await rm(temporary, { force: true }); }
}
