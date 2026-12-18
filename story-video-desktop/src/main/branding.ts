import { open, rename, rm, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { projectSchema, type Project, type ImportedImage } from '../shared/project';
import { coverLayers, defaultCover } from '../shared/branding';
import { assertMedia, assertSeparateOutput, projectVisualFiles, IMAGE_EXTENSIONS } from './media-files';

export async function renderCover(raw: Project, sceneIndex: number): Promise<Buffer> {
  const project = projectSchema.parse(raw); const settings = project.cover ?? defaultCover(project);
  if (!Number.isInteger(sceneIndex) || !project.scenes[sceneIndex]) throw new Error('请选择有效分镜作为封面背景。');
  const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
  const width = project.aspect === 'portrait' ? short : long; const height = project.aspect === 'portrait' ? long : short;
  const overlays: sharp.OverlayOptions[] = [];
  const image = sharp({ create: { width, height, channels: 4, background: settings.background } });
  if (settings.useSceneImage) {
    const source = project.scenes[sceneIndex].imagePath;
    if (!source) throw new Error('当前分镜没有图片，请导入背景或关闭使用当前分镜图片。');
    await assertMedia(source, IMAGE_EXTENSIONS);
    const imageWidth = Math.max(1, Math.round(width * settings.imageScale));
    const imageHeight = Math.max(1, Math.round(height * settings.imageScale));
    const normalized = sharp(source, { limitInputPixels: 80_000_000 }).timeout({ seconds: 10 }).rotate().resize(imageWidth, imageHeight, { fit: 'cover' });
    const left = Math.round(width * settings.imageX / 100 - imageWidth / 2);
    const top = Math.round(height * settings.imageY / 100 - imageHeight / 2);
    const x = Math.max(0, left);
    const y = Math.max(0, top);
    const visible = normalized.extract({
      left: x - left, top: y - top,
      width: Math.min(width, left + imageWidth) - x,
      height: Math.min(height, top + imageHeight) - y,
    });
    overlays.push({ input: await visible.png().toBuffer(), left: x, top: y });
  }
  overlays.push(...coverLayers(settings, width, height).map((svg) => ({ input: Buffer.from(svg) })));
  return image.composite(overlays).png().toBuffer();
}
export async function writeCover(raw: Project, sceneIndex: number, file: string): Promise<string> {
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.png') throw new Error('封面目标必须是本地 PNG 文件。');
  const buffer = await renderCover(raw, sceneIndex); const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(buffer); await handle.sync(); } finally { await handle.close(); }
    await assertSeparateOutput(file, projectVisualFiles(raw));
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
