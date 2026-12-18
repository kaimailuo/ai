import { randomUUID } from 'node:crypto';
import { link, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkMarkdown } from '../shared/manuscript-file';

/** 只导出正文，使用独占链接发布，始终保留现有同名文件。 */
export async function writeMarkdown(file: string, value: unknown) {
  const text = checkMarkdown(value);
  if (!path.isAbsolute(file) || !['.md', '.markdown'].includes(path.extname(file).toLowerCase())) {
    throw new Error('请将稿件另存为 Markdown 文件。');
  }
  const temporary = path.join(path.dirname(file), '.' + randomUUID() + '.tmp');
  try {
    await writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
    await link(temporary, file);
    return file;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名文件已存在，请换用新文件名。');
    throw cause;
  } finally { await rm(temporary, { force: true }); }
}
