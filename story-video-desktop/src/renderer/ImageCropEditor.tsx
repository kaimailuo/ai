import { centeredCrop, type ImageCrop } from '../shared/image-crop';

const controls = { zoom: '缩放', x: '水平位置', y: '垂直位置' };

export default function ImageCropEditor({ value, disabled, onChange }: {
  value?: ImageCrop; disabled: boolean; onChange(value?: ImageCrop): void;
}) {
  const crop = value ?? centeredCrop;
  return <fieldset className="image-crop" disabled={disabled}>
    <legend>图片裁切</legend>
    <p className="field-help">拖动画面调整取景。没有移动空间时可先放大。仅影响本镜，原图保留。</p>
    {(['zoom', 'x', 'y'] as const).map((key) => <label key={key}>{controls[key]}
      <input aria-label={'裁切' + controls[key]} type="range" min={key === 'zoom' ? 1 : 0} max={key === 'zoom' ? 3 : 1}
        step={0.01} value={crop[key]} onChange={(event) => onChange({ ...crop, [key]: event.target.valueAsNumber })} />
      <span>{key === 'zoom' ? crop.zoom.toFixed(2) + '×' : Math.round(crop[key] * 100) + '%'}</span>
    </label>)}
    <button className="button small" disabled={!value} onClick={() => onChange()}>重置裁切</button>
  </fieldset>;
}
