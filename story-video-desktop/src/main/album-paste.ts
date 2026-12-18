import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, open, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { ImportedImage } from '../shared/project';

// 剪贴板位图没有可持久化路径。只保存转正后的静态像素，重复粘贴复用已核对的副本。
export async function savePastedImage(directory: string, data: unknown): Promise<ImportedImage> {
  if (!(data instanceof Uint8Array) || !data.byteLength || data.byteLength > 24 * 1024 * 1024) throw new Error('粘贴图片须在 24 MiB 以内。');
  const source = sharp(data, { limitInputPixels: 24_000_000, failOn: 'warning' });
  const metadata = await source.metadata().catch(() => null);
  if (!metadata || !['png', 'jpeg', 'webp'].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new Error('请粘贴单张静态 PNG、JPG 或 WebP 图片，最多 2400 万像素。');
  const png = await source.timeout({ seconds: 10 }).autoOrient().png().toBuffer();
  const thumbnail = await sharp(png).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  const target = path.join(directory, '粘贴-' + createHash('sha256').update(png).digest('hex') + '.png');
  const temporary = path.join(directory, randomUUID() + '.tmp');
  await mkdir(directory, { recursive: true });
  const file = await open(temporary, 'wx', 0o600);
  try {
    try { await file.writeFile(png); } finally { await file.close(); }
    try { await link(temporary, target); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const stat = await lstat(target);
      if (!stat.isFile() || stat.size !== png.length || !(await readFile(target)).equals(png)) throw new Error('已有粘贴图片内容已改变，已保留原文件。');
    }
  } finally { await rm(temporary, { force: true }); }
  return { path: target, preview: 'data:image/jpeg;base64,' + thumbnail.toString('base64') };
}
