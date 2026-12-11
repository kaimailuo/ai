import { open, rename, rm, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { projectSchema, type Project, type ImportedImage } from '../shared/project';
import { coverLayers, defaultCover } from '../shared/branding';
import { assertMedia, IMAGE_EXTENSIONS } from './media-files';

export async function renderCover(raw: Project, sceneIndex: number): Promise<Buffer> {
  const project = projectSchema.parse(raw); const settings = project.cover ?? defaultCover(project);
  if (!Number.isInteger(sceneIndex) || !project.scenes[sceneIndex]) throw new Error('请选择有效分镜作为封面背景。');
  const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
  const width = project.aspect === 'portrait' ? short : long; const height = project.aspect === 'portrait' ? long : short;
  let image = sharp({ create: { width, height, channels: 4, background: settings.background } });
  if (settings.useSceneImage) {
    const source = project.scenes[sceneIndex].imagePath;
    if (!source) throw new Error('当前分镜没有图片，请导入背景或关闭使用当前分镜图片。');
    await assertMedia(source, IMAGE_EXTENSIONS);
    const normalized = await sharp(source, { limitInputPixels: 80_000_000 }).timeout({ seconds: 10 }).rotate().resize(width, height, { fit: 'cover' }).png().toBuffer();
    image = sharp(normalized);
  }
  return image.composite(coverLayers(settings, width, height).map((svg) => ({ input: Buffer.from(svg) }))).png().toBuffer();
}
export async function writeCover(raw: Project, sceneIndex: number, file: string): Promise<string> {
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.png') throw new Error('封面目标必须是本地 PNG 文件。');
  const buffer = await renderCover(raw, sceneIndex); const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(buffer); await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, file); return file;
  } finally { await rm(temporary, { force: true }); }
}
export async function createTitleCard(raw: Project, sceneIndex: number, directory: string): Promise<ImportedImage> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, `${randomUUID()}.png`); await writeCover(raw, sceneIndex, file);
  try {
    const thumbnail = await sharp(file).resize(640, 640, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
    return { path: file, preview: `data:image/jpeg;base64,${thumbnail.toString('base64')}` };
  } catch (cause) { await rm(file, { force: true }); throw cause; }
}
