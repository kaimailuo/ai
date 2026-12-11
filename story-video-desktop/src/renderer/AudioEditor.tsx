import { useEffect, useRef, useState } from 'react';
import type { Project } from '../shared/project';
import { defaultAudioEdit, audioEditSchema, type TrackEdit } from '../shared/audio-edit';
import { productionOutputSnapshot } from '../shared/production';

export default function AudioEditor({ project, disabled, onChange, onBusyChange }: {
  project: Project; disabled: boolean; onChange(changes: Partial<Project>): void; onBusyChange(busy: boolean): void;
}) {
  const [draft, setDraft] = useState(project.audioEdit ?? defaultAudioEdit);
  const [preview, setPreview] = useState<{ url: string; snapshot: string } | null>(null);
  const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const activeUrl = useRef<string | null>(null);
  useEffect(() => { setDraft(project.audioEdit ?? defaultAudioEdit); }, [project.audioEdit]);
  useEffect(() => () => { if (activeUrl.current) void window.desktop?.releaseAudioPreview?.(activeUrl.current).catch(() => undefined); }, []);
  function apply() {
    const checked = audioEditSchema.safeParse(draft);
    if (!checked.success) { setError('裁切时间需为有效秒数，结束需大于开始；淡入淡出为 0–60 秒。'); return; }
    onChange({ audioEdit: checked.data }); setError('');
  }
  function track(kind: 'narration' | 'bgm', title: string) {
    const value = draft[kind]; const change = (patch: Partial<TrackEdit>) => setDraft({ ...draft, [kind]: { ...value, ...patch } });
    return <fieldset disabled={disabled || pending}><legend>{title}</legend>
      <label>开始（秒）<input aria-label={`${title}开始秒`} type="number" min="0" max="21600" step="0.1" value={value.start} onChange={(event) => change({ start: Number(event.target.value) })} /></label>
      <label>结束（空白至源音频结尾）<input aria-label={`${title}结束秒`} type="number" min="0" max="21600" step="0.1" value={value.end ?? ''} onChange={(event) => change({ end: event.target.value === '' ? null : Number(event.target.value) })} /></label>
      <label>淡入（秒）<input aria-label={`${title}淡入秒`} type="number" min="0" max="60" step="0.1" value={value.fadeIn} onChange={(event) => change({ fadeIn: Number(event.target.value) })} /></label>
      <label>淡出（秒）<input aria-label={`${title}淡出秒`} type="number" min="0" max="60" step="0.1" value={value.fadeOut} onChange={(event) => change({ fadeOut: Number(event.target.value) })} /></label>
    </fieldset>;
  }
  const draftStale = JSON.stringify(draft) !== JSON.stringify(project.audioEdit ?? defaultAudioEdit);
  const stale = preview && (preview.snapshot !== productionOutputSnapshot(project) || draftStale);
  async function load() {
    if (!window.desktop?.previewAudioMix || pending || disabled || draftStale) return;
    setPending(true); onBusyChange(true); setError('');
    try {
      if (activeUrl.current) { await window.desktop.releaseAudioPreview(activeUrl.current); activeUrl.current = null; setPreview(null); }
      const url = await window.desktop.previewAudioMix(project); activeUrl.current = url;
      setPreview({ url, snapshot: productionOutputSnapshot(project) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '音轨试听生成失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="全片音轨编辑与试听"><div className="panel-heading"><h2>全片音轨编辑与试听</h2></div><div className="ai-workspace-content">
    <p className="field-help">先应用参数，再生成整片混音试听。试听与 MP4 共用混音处理。这里的淡化作用于整片首尾，视频源音淡化在各镜头设置。BGM 先裁切再循环，短音轨补静音。按镜配音保持分镜边界。</p>
    {track('narration', '全片配音')}{track('bgm', '背景音乐')}
    <fieldset disabled={disabled || pending}><label>配音音量<input aria-label="全片配音音量" type="number" min="0" max="1" step="0.01" value={draft.narrationVolume} onChange={(event) => setDraft({ ...draft, narrationVolume: Number(event.target.value) })} /></label>
      <label><input type="checkbox" checked={draft.bgmLoop} onChange={(event) => setDraft({ ...draft, bgmLoop: event.target.checked })} />循环裁切后的背景音乐</label>
      <button className="button small" onClick={apply}>应用音轨编辑参数</button>
    </fieldset>
    <button className="button small" disabled={disabled || pending || draftStale || !window.desktop?.previewAudioMix} onClick={() => void load()}>生成全片混音试听</button>
    {pending && <><p role="status">正在本地处理音轨……</p><button className="button" onClick={() => void window.desktop?.cancelAudioPreview().catch(() => setError('取消尚未确认，请等待处理结果。'))}>取消音轨试听生成</button></>}
    {preview && <><p role="status">{stale ? '项目或参数已改变，旧试听已过期，请重新应用并生成。' : '本地整片混音已就绪，点击播放试听。'}</p><audio key={`${preview.url}-${Boolean(stale)}`} aria-label="全片混音试听" controls preload="metadata" src={stale ? undefined : preview.url} /></>}
    {error && <p role="alert">{error}</p>}
  </div></section>;
}
