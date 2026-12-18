import { useRef, useState, type PointerEvent } from 'react';
import type { Cover } from '../shared/branding';

type LayoutKey = 'image' | 'title' | 'subtitle' | 'caption' | 'disclaimer';
type DragState = { key: LayoutKey; pointerId: number; dx: number; dy: number };

const labels: Record<LayoutKey, string> = { image: '图片', title: '标题', subtitle: '副标题', caption: '字幕', disclaimer: '声明' };

function clamp(value: number): number {
  return Math.max(4, Math.min(96, Math.round(value * 10) / 10));
}

export default function VisualLayoutEditor({ value, disabled, imagePreview, aspect, onChange }: { value: Cover; disabled: boolean; imagePreview?: string; aspect: 'portrait' | 'landscape'; onChange(value: Partial<Cover>): void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);

  function position(key: LayoutKey): { x: number; y: number; text: string; visible: boolean } {
    if (key === 'image') return { x: value.imageX, y: value.imageY, text: '', visible: Boolean(value.useSceneImage && imagePreview) };
    if (key === 'title') return { x: value.titleX, y: value.titleY, text: value.title, visible: value.titleEnabled };
    if (key === 'subtitle') return { x: value.subtitleX, y: value.subtitleY, text: value.subtitle || '副标题', visible: Boolean(value.subtitle.trim()) };
    if (key === 'caption') return { x: value.captionX, y: value.captionY, text: value.caption || '示例字幕', visible: value.captionEnabled };
    return { x: value.disclaimerX, y: value.disclaimerY, text: value.disclaimer || '声明文字', visible: Boolean(value.disclaimer.trim()) };
  }

  function updatePosition(key: LayoutKey, x: number, y: number) {
    const fields: Record<LayoutKey, Partial<Cover>> = {
      image: { imageX: clamp(x), imageY: clamp(y) },
      title: { titleX: clamp(x), titleY: clamp(y) }, subtitle: { subtitleX: clamp(x), subtitleY: clamp(y) },
      caption: { captionX: clamp(x), captionY: clamp(y) }, disclaimer: { disclaimerX: clamp(x), disclaimerY: clamp(y) },
    };
    onChange(fields[key]);
  }

  function startDrag(event: PointerEvent<HTMLElement>, key: LayoutKey) {
    if (disabled || !event.isPrimary || event.button !== 0 || !stage.current) return;
    const bounds = stage.current.getBoundingClientRect();
    const item = position(key);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging({ key, pointerId: event.pointerId,
      dx: event.clientX - bounds.left - item.x * bounds.width / 100,
      dy: event.clientY - bounds.top - item.y * bounds.height / 100 });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (disabled || dragging?.pointerId !== event.pointerId || !stage.current) return;
    const bounds = stage.current.getBoundingClientRect();
    updatePosition(dragging.key,
      ((event.clientX - bounds.left - dragging.dx) / bounds.width) * 100,
      ((event.clientY - bounds.top - dragging.dy) / bounds.height) * 100);
  }

  return <div className="visual-layout-editor">
    <div className="visual-layout-heading"><strong>可视化排版</strong><span>拖动图片或文字层调整位置</span></div>
    <div
      ref={stage}
      className={`visual-layout-stage ${value.frame !== 'none' ? 'has-frame' : ''}`}
      style={{ background: value.background, aspectRatio: aspect === 'portrait' ? '9 / 16' : '16 / 9' }}
      onLostPointerCapture={() => setDragging(null)}
      onPointerMove={move}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
    >
      {value.useSceneImage && imagePreview && <img className="visual-layout-image" src={imagePreview} alt="封面图片层" draggable={false} aria-label="拖动图片" onPointerDown={(event) => startDrag(event, 'image')} style={{ left: `${value.imageX}%`, top: `${value.imageY}%`, width: 100 * value.imageScale + '%', height: 100 * value.imageScale + '%' }} />}
      {(['title', 'subtitle', 'caption', 'disclaimer'] as LayoutKey[]).map((key) => {
        const item = position(key); if (!item.visible) return null;
        return <button
          key={key}
          type="button"
          className={`visual-layout-layer visual-layout-${key}`}
          aria-label={`拖动${labels[key]}`}
          disabled={disabled}
          onPointerDown={(event) => startDrag(event, key)}
          style={{ left: `${item.x}%`, top: `${item.y}%`, color: value.color }}
        >{item.text}</button>;
      })}
      {value.frame !== 'none' && <span className={`visual-layout-frame ${value.frame}`} style={{ borderColor: value.frameColor, borderWidth: value.frameWidth }} />}
      <span className="visual-layout-hint">{dragging ? `正在调整${labels[dragging.key]}` : '拖动图片或文字层'}</span>
    </div>
    <fieldset disabled={disabled} className="visual-layout-controls">
      <div className="form-row"><label>图框<select aria-label="封面图框" value={value.frame} onChange={(event) => onChange({ frame: event.target.value as Cover['frame'] })}><option value="none">无</option><option value="line">直角线框</option><option value="rounded">圆角线框</option></select></label><label>图框颜色<input aria-label="封面图框颜色" type="color" value={value.frameColor} onChange={(event) => onChange({ frameColor: event.target.value })} /></label><label>图框宽度<input aria-label="封面图框宽度" type="number" min="1" max="20" step="1" value={value.frameWidth} onChange={(event) => onChange({ frameWidth: Number(event.target.value) })} /></label></div>
      <div className="form-row"><label>图片水平位置<input aria-label="封面图片水平位置" type="number" min="4" max="96" step="0.1" value={value.imageX} onChange={(event) => onChange({ imageX: Number(event.target.value) })} /></label><label>图片垂直位置<input aria-label="封面图片垂直位置" type="number" min="4" max="96" step="0.1" value={value.imageY} onChange={(event) => onChange({ imageY: Number(event.target.value) })} /></label><label>图片缩放<input aria-label="封面图片缩放" type="number" min="0.5" max="1.5" step="0.05" value={value.imageScale} onChange={(event) => onChange({ imageScale: Number(event.target.value) })} /></label></div>
      <div className="form-row"><label className="checkbox-label"><input type="checkbox" aria-label="显示封面标题层" checked={value.titleEnabled} onChange={(event) => onChange({ titleEnabled: event.target.checked })} />显示标题层</label><label>字幕示例<input aria-label="排版字幕示例" maxLength={180} value={value.caption} onChange={(event) => onChange({ caption: event.target.value })} /></label><label className="checkbox-label"><input type="checkbox" checked={value.captionEnabled} onChange={(event) => onChange({ captionEnabled: event.target.checked })} />显示字幕层</label></div>
      <label>声明／版权文字<textarea aria-label="排版声明文字" maxLength={180} value={value.disclaimer} onChange={(event) => onChange({ disclaimer: event.target.value })} /></label>
    </fieldset>
    <p className="field-help">当前排版会写入项目 JSON，并由封面 PNG、片头／片尾标题卡共用。分镜字幕仍按「字幕时间轴」设置；这里的字幕层用于版式预览和封面声明。</p>
  </div>;
}
