import { z } from 'zod';

const position = z.number().finite().min(0).max(1);
export const imageCropSchema = z.object({ zoom: z.number().finite().min(1).max(3), x: position, y: position }).strict();
export type ImageCrop = z.infer<typeof imageCropSchema>;
export const centeredCrop: ImageCrop = { zoom: 1, x: 0.5, y: 0.5 };

// 位置表示可移动余量中的比例。先按方向校正后的原图取景，再缩放到输出尺寸。
export function cropWindow(sourceWidth: number, sourceHeight: number, aspect: number, crop: ImageCrop) {
  const width = Math.max(1, Math.round(Math.min(sourceWidth, sourceHeight * aspect) / crop.zoom));
  const height = Math.max(1, Math.round(Math.min(sourceHeight, sourceWidth / aspect) / crop.zoom));
  return { width, height, left: Math.round((sourceWidth - width) * crop.x), top: Math.round((sourceHeight - height) * crop.y) };
}
