import { useState } from 'react';
import { sameVideoClip, selectSceneVideo, videoPreviewKey, type Scene } from '../shared/project';
import type { VideoVersion } from '../shared/video-clip';
import AudioFadeEditor from './AudioFadeEditor';

export default function VideoClipEditor({ scene, disabled, onBusyChange, onChange, onImport, onPreviews }: {
  scene: Scene; disabled: boolean; onBusyChange(value: boolean): void; onChange(patch: Partial<Scene>): void;
  onImport(file: { path: string; duration: number; preview: string }): void;
  onPreviews(previews: Record<string, string>): void;
}) {
  const [error, setError] = useState('');
  const video = scene.video;
  async function switchVideo(version?: VideoVersion) {
    if (disabled) return;
    setError('');
    onBusyChange(true);
    try {
      const next = selectSceneVideo(scene, version);
      if (next.video && window.desktop?.previewVideoClip) {
        const preview = await window.desktop.previewVideoClip(next.video);
        onPreviews({ [videoPreviewKey(next.video)]: preview });
      }
      onChange({ video: next.video, videoVersions: next.videoVersions });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '恢复视频失败，请检查原文件。');
    } finally {
      onBusyChange(false);
    }
  }
  return <fieldset aria-label="视频混剪片段" disabled={disabled}><legend>视频混剪片段 <span className="tag">本地文件</span></legend><p className="field-help">导入 MP4、MOV 或 WebM 后，可拖动分镜调整顺序。速度可设为 0.25 至 4 倍，实际裁切长度随速度变化。源音量为 0 时静音，淡化最长为镜头时长。移除视频可恢复原图。</p>
    <button className="button small" disabled={!window.desktop?.importVideoClip} onClick={() => {
      onBusyChange(true); setError('');
      void window.desktop?.importVideoClip().then((file) => { if (file) onImport(file); }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : '视频导入失败。')).finally(() => onBusyChange(false));
    }}>导入当前镜头视频</button>
    {video && <><p>已选择：{video.path.split(/[\\/]/).pop()}</p><label>视频开始（秒）<input aria-label="视频裁切开始" type="number" min={0} max={21600} step="any" value={video.start} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 21600) onChange({ video: { ...video, start: value } }); }} /></label>
      <label>视频播放速度<input aria-label="视频播放速度" type="number" min={0.25} max={4} step="0.05" value={video.speed} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0.25 && value <= 4) onChange({ video: { ...video, speed: value } }); }} /></label>
      <label>视频源音量<input aria-label="视频源音量" type="number" min={0} max={1} step="0.05" value={video.volume} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 1) onChange({ video: { ...video, volume: value } }); }} /></label>
      <AudioFadeEditor label="视频源音" value={video} disabled={!video.volume} onChange={fade => onChange({ video: { ...video, ...fade } })} />
      <button className="text-button" onClick={() => void switchVideo()}>移除视频并恢复图片引用</button></>}
    {scene.videoVersions && scene.videoVersions.length > 0 && <details className="video-versions">
      <summary>历史视频版本（{scene.videoVersions.length}／3）</summary>
      {[...scene.videoVersions].reverse().map((version) => <div key={version.id}>
        <span>{version.path.split(/[\\/]/).pop()} · 起点 {version.start} 秒 · {version.speed} 倍 · {new Date(version.createdAt).toLocaleString()}</span>
        <button className="button small" disabled={disabled || Boolean(video && sameVideoClip(video, version))} onClick={() => void switchVideo(version)}>恢复此版本</button>
      </div>)}
    </details>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
