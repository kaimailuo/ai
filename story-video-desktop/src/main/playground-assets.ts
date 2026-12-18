import { createHash, randomUUID } from 'node:crypto';
import { access, copyFile, mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { assertSeparateOutput } from './media-files';
import { playgroundAssetKindSchema, playgroundJobSchema, type PlaygroundAsset, type PlaygroundAssetKind, type PlaygroundBatchAssets, type PlaygroundJob } from '../shared/playground';
import { resolveFfmpeg, runFfmpeg } from './exporter';

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (value) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[value] ?? value);
}

function assetSvg(job: PlaygroundJob, width: number, height: number): string {
  const prompt = Array.from(job.prompt).slice(0, 140).join('');
  const mode = { text: '文生图', reference: '参考图', plan: '智能规划', cover: '封面海报', 'style-transfer': '风格化转绘' }[job.mode];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#172033"/><rect x="${width * 0.08}" y="${height * 0.08}" width="${width * 0.84}" height="${height * 0.84}" rx="${Math.round(width * 0.04)}" fill="#243b5a" stroke="#60a5fa" stroke-width="${Math.max(2, Math.round(width / 240))}"/><text x="${width / 2}" y="${height * 0.38}" text-anchor="middle" fill="#ffffff" font-size="${Math.round(width / 18)}" font-family="Arial, sans-serif" font-weight="700">本地固定预览</text><text x="${width / 2}" y="${height * 0.48}" text-anchor="middle" fill="#bfdbfe" font-size="${Math.round(width / 28)}" font-family="Arial, sans-serif">${escapeXml(mode)} · ${job.aspect === 'portrait' ? '9:16' : '16:9'}</text><text x="${width / 2}" y="${height * 0.62}" text-anchor="middle" fill="#e5e7eb" font-size="${Math.round(width / 42)}" font-family="Arial, sans-serif">${escapeXml(prompt)}</text></svg>`;
}

function styleTransferImage(input: sharp.Sharp, job: PlaygroundJob): sharp.Sharp {
  const strength = job.styleStrength;
  if (job.style === 'sketch') return input.grayscale().modulate({ brightness: 1 + strength * 0.12, saturation: 0.05 }).sharpen({ sigma: 1.2 + strength * 0.8 });
  if (job.style === 'ink') return input.grayscale().modulate({ brightness: 1 + strength * 0.08, saturation: 0.08 }).tint('#d7cfbd').sharpen({ sigma: 0.8 + strength * 0.8 });
  if (job.style === 'gongbi') return input.modulate({ brightness: 1 + strength * 0.06, saturation: 0.35 + strength * 0.25 }).sharpen({ sigma: 0.6 + strength * 0.5 });
  if (job.style === 'neon') return input.modulate({ brightness: 1 + strength * 0.12, saturation: 1 + strength * 1.4 }).linear(1 + strength * 0.12, 0);
  if (job.style === 'documentary') return input.modulate({ brightness: 1 + strength * 0.04, saturation: 1 - strength * 0.3 }).sharpen({ sigma: 0.4 + strength * 0.5 });
  return input.modulate({ brightness: 1 + strength * 0.05, saturation: 1 + strength * 0.35 }).sharpen({ sigma: 0.4 + strength * 0.35 });
}

export interface StyleTransferWriteResult {
  cacheHit: boolean;
  fallback: boolean;
}

type StyleTransferTransformer = (input: sharp.Sharp, job: PlaygroundJob) => sharp.Sharp;

function styleTransferCacheKey(source: Buffer, job: PlaygroundJob): string {
  return createHash('sha256').update(source).update(JSON.stringify({ style: job.style, customStyle: job.customStyle, styleStrength: job.styleStrength })).digest('hex');
}

/**
 * 风格化转绘使用目标目录中的隐藏缓存作为本地检查点：变换中断后可复用已完成的 PNG，
 * 变换失败时退回同一源图的 PNG 表示，源文件本身永远不覆盖。
 */
export async function writeStyleTransferImage(job: PlaygroundJob, target: string, transform: StyleTransferTransformer = styleTransferImage): Promise<StyleTransferWriteResult> {
  const source = job.referencePaths[0];
  if (!source) throw new Error('风格化转绘缺少本地源图。');
  if (!path.isAbsolute(source)) throw new Error('风格化转绘源图必须是本地绝对路径。');
  await assertSeparateOutput(target, job.referencePaths);
  const sourceBytes = await readFile(source);
  const cacheDirectory = path.join(path.dirname(target), '.yingxu-style-transfer-cache');
  const cachePath = path.join(cacheDirectory, `${styleTransferCacheKey(sourceBytes, job)}.png`);
  await mkdir(cacheDirectory, { recursive: true, mode: 0o700 });
  try {
    await access(cachePath);
    await copyFile(cachePath, target);
    return { cacheHit: true, fallback: false };
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause;
  }
  const cacheTemporary = path.join(cacheDirectory, `.${path.basename(cachePath)}.${randomUUID()}.tmp`);
  try {
    await transform(sharp(source).rotate(), job).png().toFile(cacheTemporary);
    await rename(cacheTemporary, cachePath);
    await copyFile(cachePath, target);
    return { cacheHit: false, fallback: false };
  } catch (cause) {
    await rm(cacheTemporary, { force: true });
    try {
      await sharp(source).rotate().png().toFile(target);
      return { cacheHit: false, fallback: true };
    } catch {
      throw cause;
    }
  } finally {
    await rm(cacheTemporary, { force: true });
  }
}

function assertTarget(target: string, kind: PlaygroundAssetKind): void {
  if (!path.isAbsolute(target)) throw new Error('画图实验室产物目标必须是本地绝对路径。');
  const expected = kind === 'image' ? '.png' : '.mp4';
  if (path.extname(target).toLowerCase() !== expected) throw new Error(`画图实验室${kind === 'image' ? '图片' : '视频'}目标必须是 ${expected} 文件。`);
}

/** 生成不调用模型的确定性本地产物，供实验室保存／回读交互使用。 */
export async function writePlaygroundAsset(rawJob: PlaygroundJob, rawKind: PlaygroundAssetKind, target: string): Promise<PlaygroundAsset> {
  const job = playgroundJobSchema.parse(rawJob);
  const kind = playgroundAssetKindSchema.parse(rawKind);
  assertTarget(target, kind);
  await assertSeparateOutput(target, job.referencePaths);
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, `.${path.basename(target)}.${randomUUID()}${kind === 'image' ? '.png' : '.mp4'}`);
  const width = job.aspect === 'portrait' ? 360 : 640;
  const height = job.aspect === 'portrait' ? 640 : 360;
  const image = path.join(directory, `.${path.basename(target)}.${randomUUID()}.png`);
  let transfer: PlaygroundAsset['transfer'];
  try {
    if (job.mode === 'style-transfer') {
      if (kind !== 'image') throw new Error('风格化转绘本地产物仅支持 PNG 图片。');
      transfer = await writeStyleTransferImage(job, image);
      await rename(image, temporary);
    } else {
      await sharp(Buffer.from(assetSvg(job, width, height))).png().toFile(image);
      if (kind === 'image') await rename(image, temporary);
    }
    if (kind === 'video') {
      const binary = await resolveFfmpeg();
      await runFfmpeg(binary, ['-loop', '1', '-framerate', '30', '-i', image, '-t', '1', '-r', '30', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', temporary], { signal: new AbortController().signal, cwd: directory, duration: 1, progress() {} });
    }
    await assertSeparateOutput(target, job.referencePaths);
    await rename(temporary, target);
    return { kind, path: target, createdAt: new Date().toISOString(), ...(transfer ? { transfer } : {}) };
  } finally {
    await rm(image, { force: true });
    await rm(temporary, { force: true });
  }
}

async function nextBatchTarget(directory: string, job: PlaygroundJob, kind: PlaygroundAssetKind): Promise<string> {
  const extension = kind === 'image' ? 'png' : 'mp4';
  const stem = `映序-画图实验室-${job.id.slice(0, 8)}-${kind}`;
  for (let index = 0; index < 1000; index += 1) {
    const suffix = index === 0 ? '' : `-${index}`;
    const candidate = path.join(directory, `${stem}${suffix}.${extension}`);
    try { await access(candidate); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return candidate;
      throw error;
    }
  }
  throw new Error(`画图实验室批量保存的${kind === 'image' ? '图片' : '视频'}文件名已达到上限。`);
}

/** 按候选已有产物类型批量写入本地固定文件；无已保存产物的候选默认生成 PNG。 */
export async function writePlaygroundAssets(rawJobs: readonly PlaygroundJob[], directory: string): Promise<PlaygroundBatchAssets[]> {
  if (!path.isAbsolute(directory)) throw new Error('画图实验室批量保存目录必须是本地绝对路径。');
  const jobs = rawJobs.map((rawJob) => playgroundJobSchema.parse(rawJob));
  await mkdir(directory, { recursive: true });
  const results: PlaygroundBatchAssets[] = [];
  for (const job of jobs) {
    const kinds = job.assets.length > 0
      ? [...new Set(job.assets.map((asset) => asset.kind))]
      : ['image' as const];
    const assets: PlaygroundAsset[] = [];
    for (const kind of kinds) assets.push(await writePlaygroundAsset(job, kind, await nextBatchTarget(directory, job, kind)));
    results.push({ jobId: job.id, assets });
  }
  return results;
}
