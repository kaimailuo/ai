import { selectSceneImage, type ImportedImage, type Scene } from './project';

export type ImageImportMode = 'one-to-one' | 'loop';

/** 外部图片可分批到达。只接受全片镜号，避免选择顺序或当前选中镜头改变配对。 */
export function matchNumberedImages(scenes: readonly Scene[], images: readonly ImportedImage[]) {
  const entries = images.map(image => {
    const name = image.path.split(/[\\/]/u).pop() ?? '';
    const number = Number(/^(?:分镜|scene[-_]?)?(\d+)\.(?:png|jpe?g|webp)$/iu.exec(name)?.[1]);
    return { image, name, number };
  });
  const matches: { image: ImportedImage; name: string; number: number }[] = [];
  const skipped: string[] = [];
  for (const entry of entries) {
    const { number, name } = entry;
    const scene = scenes[number - 1];
    if (!Number.isInteger(number)) skipped.push(name + '（文件名不含有效镜号）');
    else if (!scene) skipped.push(name + '（镜号越界）');
    else if (scene.imagePath || scene.video) skipped.push(name + '（已有画面）');
    else if (entries.some(other => other !== entry && other.number === number)) skipped.push(name + '（镜号重复）');
    else matches.push(entry);
  }
  matches.sort((a, b) => a.number - b.number);
  return { matches, skipped };
}

export function fillNumberedImages(scenes: readonly Scene[], images: readonly ImportedImage[]) {
  const { matches } = matchNumberedImages(scenes, images);
  const next = [...scenes];
  for (const { number, image } of matches) next[number - 1] = assignImage(next[number - 1], image);
  return next;
}

function assignImage(scene: Scene, image: ImportedImage) {
  return selectSceneImage(scene, {
    id: crypto.randomUUID(), path: image.path, prompt: '', model: '',
    createdAt: new Date().toISOString(), source: 'imported',
  });
}

/** 静图和构图一起移动。生成图保留来源信息，让审核继续核对目标镜的提示词。 */
export function arrangeSceneImages(scenes: readonly Scene[], fromId: string, toId: string, mode: 'copy' | 'swap'): Scene[] {
  const source = scenes.find((item) => item.id === fromId);
  const target = scenes.find((item) => item.id === toId);
  if (!source || !target || source === target) throw new Error('请选择另一个分镜。');
  if (source.video || target.video) throw new Error('请先切换到静态图片。');
  if (!source.imagePath || (mode === 'swap' && !target.imagePath)) throw new Error('交换需要两镜都有图片。');
  function apply(destination: Scene, origin: Scene) {
    if (destination.imagePath === origin.imagePath) return { ...destination, imageCrop: origin.imageCrop && { ...origin.imageCrop } };
    const version = origin.imageVersions?.find((item) => item.path === origin.imagePath)
      ?? { id: crypto.randomUUID(), path: origin.imagePath!, prompt: '', model: '', createdAt: new Date().toISOString(), source: 'imported' as const };
    // 两镜曾引用同一文件时，使用这次复制的版本信息，避免取到目标镜内的旧来源。
    const prior = destination.imageVersions?.filter((item) => item.path !== origin.imagePath);
    const next = selectSceneImage({ ...destination, imageVersions: prior }, version);
    return { ...next, imageCrop: origin.imageCrop && { ...origin.imageCrop } };
  }
  return scenes.map((item) => {
    if (item === target) return apply(target, source);
    if (mode === 'swap' && item === source) return apply(source, target);
    return item;
  });
}

export interface ImageImportAssignment {
  scenes: Scene[];
  assignedCount: number;
  createdCount: number;
}

/**
 * 将原生选图结果从当前分镜开始铺到分镜列表。
 * 循环铺图只覆盖已有分镜，默认的一图一镜模式才会按需要追加分镜。
 */
export function assignImportedImagesToScenes(
  scenes: readonly Scene[],
  images: readonly ImportedImage[],
  startIndex: number,
  mode: ImageImportMode,
  defaultMotion: Scene['motion'],
): ImageImportAssignment {
  if (!images.length || !scenes.length) return { scenes: [...scenes], assignedCount: 0, createdCount: 0 };
  const next = [...scenes];
  const start = Math.min(Math.max(0, startIndex), next.length - 1);

  if (mode === 'loop') {
    let assignedCount = 0;
    for (let index = start; index < next.length; index += 1) {
      next[index] = assignImage(next[index], images[assignedCount % images.length]);
      assignedCount += 1;
    }
    return { scenes: next, assignedCount, createdCount: 0 };
  }

  let assignedCount = 0;
  let createdCount = 0;
  for (const image of images) {
    const index = start + assignedCount;
    if (index < next.length) next[index] = assignImage(next[index], image);
    else if (next.length < 100) {
      next.push({
        id: crypto.randomUUID(),
        text: '',
        prompt: '',
        description: '',
        imagePath: image.path,
        duration: 5,
        motion: defaultMotion,
      });
      createdCount += 1;
    } else break;
    assignedCount += 1;
  }
  return { scenes: next, assignedCount, createdCount };
}
