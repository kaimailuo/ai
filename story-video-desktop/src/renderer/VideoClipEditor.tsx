import { useState } from 'react';
import type { Scene } from '../shared/project';
import AudioFadeEditor from './AudioFadeEditor';

export default function VideoClipEditor({ scene, disabled, onBusyChange, onChange, onImport }: { scene: Scene; disabled: boolean; onBusyChange(value: boolean): void; onChange(patch: Partial<Scene>): void; onImport(file: { path: string; duration: number; preview: string }): void }) {
  const [error, setError] = useState('');
  const video = scene.video;
  return <fieldset disabled={disabled}><legend>视频混剪片段</legend><p className="field-help">导入 MP4／MOV／WebM 后使用视频画面，可用现有分镜按钮排序。开始时间加镜头时长为裁切区间，源音量 0 表示静音；非零需要视频含音轨。源音淡化作用于裁切后的镜头，最多持续该镜的时长。可生成整片低清预览或试听混音。已有图片引用保留，可移除视频恢复；改用图片会停用视频。</p>
    <button className="button small" disabled={!window.desktop?.importVideoClip} onClick={() => {
      onBusyChange(true); setError('');
      void window.desktop?.importVideoClip().then((file) => { if (file) onImport(file); }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : '视频导入失败。')).finally(() => onBusyChange(false));
    }}>导入当前镜头视频</button>
    {video && <><p>已选择：{video.path.split(/[\\/]/).pop()}</p><label>视频开始（秒）<input aria-label="视频裁切开始" type="number" min={0} max={21600} step="any" value={video.start} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 21600) onChange({ video: { ...video, start: value } }); }} /></label>
      <label>视频源音量<input aria-label="视频源音量" type="number" min={0} max={1} step="0.05" value={video.volume} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 1) onChange({ video: { ...video, volume: value } }); }} /></label>
      <AudioFadeEditor label="视频源音" value={video} disabled={!video.volume} onChange={fade => onChange({ video: { ...video, ...fade } })} />
      <button className="text-button" onClick={() => onChange({ video: undefined })}>移除视频并恢复图片引用</button></>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
