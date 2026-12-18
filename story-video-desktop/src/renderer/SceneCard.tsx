import type { DragEvent, PointerEvent } from 'react';
import type { Scene } from '../shared/project';

function Icon({ name, size }: { name: 'image' | 'check'; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={name === 'image' ? 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M8 7h.01' : 'M5 12l4 4L19 6'} /></svg>;
}

export default function SceneCard({ scene, index, preview, selected, disabled, onSelect, onDragStart, onDragOver, onDrop, onDragEnd, onPointerDown, onPointerEnter, onPointerUp, onPointerCancel, dragging, dropTarget }: { scene: Scene; index: number; preview?: string; selected: boolean; disabled: boolean; onSelect(): void; onDragStart?(event: DragEvent<HTMLButtonElement>): void; onDragOver?(event: DragEvent<HTMLButtonElement>): void; onDrop?(event: DragEvent<HTMLButtonElement>): void; onDragEnd?(event: DragEvent<HTMLButtonElement>): void; onPointerDown?(event: PointerEvent<HTMLButtonElement>): void; onPointerEnter?(event: PointerEvent<HTMLButtonElement>): void; onPointerUp?(event: PointerEvent<HTMLButtonElement>): void; onPointerCancel?(event: PointerEvent<HTMLButtonElement>): void; dragging?: boolean; dropTarget?: boolean }) {
  const file = scene.video?.path ?? scene.imagePath;
  return <button disabled={disabled} draggable={!disabled} aria-label={`分镜 ${index + 1}`} aria-grabbed={dragging || undefined} className={`scene-card ${selected ? 'is-selected' : ''}${dragging ? ' is-dragging' : ''}${dropTarget ? ' is-drop-target' : ''}`} onClick={onSelect} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd} onPointerDown={onPointerDown} onPointerEnter={onPointerEnter} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
    <div className="scene-thumbnail">{file && preview ? <img src={preview} alt={`分镜 ${index + 1}`} /> : <Icon name="image" size={22} />}<span>{String(index + 1).padStart(2, '0')}</span></div>
    <div className="scene-summary"><div><strong>分镜 {String(index + 1).padStart(2, '0')}</strong><span>{Number(scene.duration.toFixed(3))}s{scene.video ? ' · 视频' : ''}</span></div><p>{scene.text || '添加这个画面的字幕或解说'}</p><small>{file ? preview ? file.split(/[\\/]/).pop() : '素材缺失，请重新导入' : '等待导入画面'}</small></div>
    <span className={`scene-status ${file && preview ? 'complete' : ''}`}>{file && preview ? <Icon name="check" size={14} /> : '待补充'}</span>
  </button>;
}
