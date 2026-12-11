import type { Scene } from '../shared/project';
import { cameraAt } from '../shared/camera';
import { sceneFrameCount } from '../shared/captions';

export default function ScenePicture({ preview, scene, frame }: { preview: string; scene: Scene; frame: number }) {
  const camera = scene.camera ? cameraAt(scene.camera, frame, sceneFrameCount(scene.duration)) : null;
  return <img src={preview} alt="当前分镜预览" style={camera ? { transformOrigin: 'top left', transform: `translate(${-camera.x * (camera.zoom - 1) * 100}%, ${-camera.y * (camera.zoom - 1) * 100}%) scale(${camera.zoom})` } : undefined} />;
}
