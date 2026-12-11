import { z } from 'zod';

const point = z.object({ zoom: z.number().finite().min(1).max(1.5), x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) }).strict();
export const cameraSchema = z.object({ from: point, to: point }).strict();
export type Camera = z.infer<typeof cameraSchema>;
export const defaultCamera: Camera = { from: { zoom: 1.15, x: 0, y: 0.5 }, to: { zoom: 1.15, x: 1, y: 0.5 } };
export const transitionSchema = z.enum(['cut', 'fade', 'dissolve']);
export const DISSOLVE_FRAMES = 9;
export function cameraAt(raw: Camera, frame: number, frames: number) {
  const camera = cameraSchema.parse(raw); const fraction = Math.max(0, Math.min(1, frame / Math.max(1, frames - 1)));
  return { zoom: camera.from.zoom + (camera.to.zoom - camera.from.zoom) * fraction, x: camera.from.x + (camera.to.x - camera.from.x) * fraction, y: camera.from.y + (camera.to.y - camera.from.y) * fraction };
}
export function cameraFilter(raw: Camera, frames: number, width: number, height: number): string {
  const camera = cameraSchema.parse(raw); const interpolate = (key: 'zoom' | 'x' | 'y') => `(${camera.from[key]}+(${camera.to[key]}-${camera.from[key]})*on/${Math.max(1, frames - 1)})`;
  return `,zoompan=z='${interpolate('zoom')}':x='(iw-iw/zoom)*${interpolate('x')}':y='(ih-ih/zoom)*${interpolate('y')}':d=1:s=${width}x${height}:fps=30`;
}
