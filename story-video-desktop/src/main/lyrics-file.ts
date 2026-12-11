import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { parseLrc, type ImportedLyrics } from '../shared/music-video';

/** 调用方仅传入原生选择的文件；只读 UTF-8，同一文件描述符有界读取。 */
export async function readLyricsFile(file: string): Promise<ImportedLyrics> {
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.lrc') throw new Error('请选择本地普通 .lrc 歌词文件。');
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size < 1 || before.size > 400000) throw new Error('歌词必须是 1–400000 字节的普通 UTF-8 文件。');
    const bytes = Buffer.alloc(before.size + 1); let count = 0;
    while (count < bytes.length) {
      const next = await handle.read(bytes, count, bytes.length - count, count); if (!next.bytesRead) break; count += next.bytesRead;
    }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('歌词读取时已变化，请重新选择。');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, count)).replace(/^\uFEFF/u, '');
    const lines = parseLrc(text); return { name: path.basename(file), text, lineCount: lines.length };
  } finally { await handle.close(); }
}
