import { useRef } from 'react';
import type { Scene } from '../shared/project';
import { centeredCrop, type ImageCrop } from '../shared/image-crop';
import { cameraAt } from '../shared/camera';
import { sceneFrameCount } from '../shared/captions';

function transform({ x, y, zoom }: ImageCrop) {
  return `translate(${-x * (zoom - 1) * 100}%, ${-y * (zoom - 1) * 100}%) scale(${zoom})`;
}

function position(start: number, distance: number, overflow: number) {
  return overflow < 1 ? start : Math.max(0, Math.min(1, Math.round((start - distance / overflow) * 1000) / 1000));
}

export default function ScenePicture({ preview, scene, frame, onCrop }: {
  preview: string; scene: Scene; frame: number; onCrop?(value: ImageCrop): void;
}) {
  const drag = useRef<{ id: number; x: number; y: number; dx: number; dy: number; crop: ImageCrop } | null>(null);
  const camera = scene.camera ? cameraAt(scene.camera, frame, sceneFrameCount(scene.duration))
    : { ...centeredCrop, zoom: scene.motion === 'zoom' ? Math.min(1 + frame * 0.0004, 1.08) : 1 };
  const crop = (!scene.video && scene.imageCrop) || centeredCrop;
  const editable = !scene.video && onCrop;
  return <img src={preview} alt="当前分镜预览" draggable={false} style={{
    objectPosition: `${crop.x * 100}% ${crop.y * 100}%`, transformOrigin: 'top left',
    transform: `${transform(camera)} ${transform(crop)}`, cursor: editable ? 'grab' : undefined, touchAction: editable ? 'none' : undefined,
  }} onPointerDown={(event) => {
    const image = event.currentTarget;
    if (!editable || !event.isPrimary || event.button !== 0 || !image.naturalWidth) return;
    const { clientWidth: w, clientHeight: h, naturalWidth, naturalHeight } = image;
    const scale = Math.max(w / naturalWidth, h / naturalHeight) * crop.zoom;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, crop,
      dx: (naturalWidth * scale - w) * camera.zoom, dy: (naturalHeight * scale - h) * camera.zoom };
    image.setPointerCapture(event.pointerId);
  }} onLostPointerCapture={() => { drag.current = null; }} onPointerMove={(event) => {
    const start = drag.current;
    if (!editable || start?.id !== event.pointerId) return;
    const x = position(start.crop.x, event.clientX - start.x, start.dx);
    const y = position(start.crop.y, event.clientY - start.y, start.dy);
    if (x !== crop.x || y !== crop.y) editable({ zoom: crop.zoom, x, y });
  }} />;
}
