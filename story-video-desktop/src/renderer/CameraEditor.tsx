import type { Scene } from '../shared/project';
import { cameraSchema, defaultCamera, type Camera } from '../shared/camera';

export default function CameraEditor({ scene, disabled, onChange }: { scene: Scene; disabled: boolean; onChange(camera: Camera | undefined): void }) {
  const camera = scene.camera ?? defaultCamera;
  function change(side: 'from' | 'to', key: 'zoom' | 'x' | 'y', value: number) {
    const checked = cameraSchema.safeParse({ ...camera, [side]: { ...camera[side], [key]: value } });
    if (checked.success) onChange(checked.data);
  }
  return <fieldset disabled={disabled}><legend>自定义平移与缩放</legend>
    <label><input type="checkbox" checked={Boolean(scene.camera)} onChange={(event) => onChange(event.target.checked ? structuredClone(defaultCamera) : undefined)} />启用起止运镜</label>
    <p className="field-help">启用后覆盖普通运镜。横／纵位置 0 为左／上，1 为右／下；缩放 1–1.5 倍。画面预览游标展示该帧的位置，字幕和水印保持固定。</p>
    {scene.camera && (['from', 'to'] as const).map((side) => <div key={side}><strong>{side === 'from' ? '起点' : '终点'}</strong>{(['zoom', 'x', 'y'] as const).map((key) => <label key={key}>{({ zoom: '缩放', x: '横向位置', y: '纵向位置' })[key]}<input aria-label={`${side === 'from' ? '运镜起点' : '运镜终点'}${key}`} type="number" min={key === 'zoom' ? 1 : 0} max={key === 'zoom' ? 1.5 : 1} step="0.05" value={camera[side][key]} onChange={(event) => change(side, key, event.target.valueAsNumber)} /></label>)}</div>)}
  </fieldset>;
}
