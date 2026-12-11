import { useEffect, useState } from 'react';
import { defaultPreferences, preferencesSchema, type Preferences } from '../shared/preferences';
import CaptionStyleEditor from './CaptionStyleEditor';

export default function PreferencesWorkspace({ disabled, onBusyChange }: { disabled: boolean; onBusyChange(busy: boolean): void }) {
  const [draft, setDraft] = useState<Preferences>(defaultPreferences); const [candidate, setCandidate] = useState<Preferences | null>(null);
  const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [pending, setPending] = useState(false);
  useEffect(() => {
    let disposed = false;
    void window.desktop?.getPreferences?.().then((value) => { if (!disposed) setDraft(value); }).catch(() => { if (!disposed) setError('媒体默认设置读取失败，原文件保留；可明确保存有效设置或导入备份。'); });
    return () => { disposed = true; };
  }, []);
  async function run(action: () => Promise<void>) {
    if (pending || disabled || !window.desktop?.getPreferences) return;
    setPending(true); onBusyChange(true); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : '媒体设置操作失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="媒体默认设置"><div className="panel-heading"><h2>媒体默认设置</h2></div><div className="ai-workspace-content">
    <p className="field-help">保存后用于下一次点击「新建」；已有项目保持原设置。备份仅包含媒体参数，不含项目、素材、模型地址或密钥。v1 备份预览时补齐默认字幕样式，确认保存才生效。</p>
    <fieldset disabled={disabled || pending || !window.desktop?.getPreferences}>
      <label>默认比例<select aria-label="默认画面比例" value={draft.media.aspect} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, aspect: event.target.value as Preferences['media']['aspect'] } })}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label>
      <label>默认分辨率<select aria-label="默认输出分辨率" value={draft.media.resolution} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, resolution: event.target.value as Preferences['media']['resolution'] } })}><option value="720p">720p</option><option value="1080p">1080p</option></select></label>
      <label>默认转场<select aria-label="默认转场" value={draft.media.transition} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, transition: event.target.value as Preferences['media']['transition'] } })}><option value="cut">直接切换</option><option value="fade">淡入淡出</option><option value="dissolve">尾帧叠化 · 保持时间轴</option></select></label>
      <label>默认运镜<select aria-label="默认运镜" value={draft.media.motion} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, motion: event.target.value as Preferences['media']['motion'] } })}><option value="zoom">缓慢推进</option><option value="still">静态画面</option></select></label>
      <label><input type="checkbox" checked={draft.media.captions} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, captions: event.target.checked } })} />新项目默认烧录字幕</label>
      <label>默认 BGM 音量<input aria-label="默认背景音乐音量" type="number" min="0" max="1" step="0.01" value={draft.media.bgmVolume} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, bgmVolume: Number(event.target.value) } })} /></label>
      <details><summary>默认字幕样式</summary><CaptionStyleEditor labelPrefix="默认" value={draft.media.captionStyle} disabled={disabled || pending} onChange={(captionStyle) => setDraft({ ...draft, media: { ...draft.media, captionStyle } })} /></details>
      <button className="button small" onClick={() => void run(async () => { await window.desktop!.savePreferences(preferencesSchema.parse(draft)); setNotice('媒体默认设置已保存，下一次新建项目时应用。'); })}>保存媒体默认设置</button>{' '}
      <button className="button small" onClick={() => void run(async () => { setCandidate(await window.desktop!.importPreferences()); })}>预览导入媒体设置</button>{' '}
      <button className="button small" onClick={() => void run(async () => { const file = await window.desktop!.exportPreferences(preferencesSchema.parse(draft)); setNotice(file ? '媒体设置备份已导出。' : '已取消备份导出。'); })}>导出媒体设置备份</button>
    </fieldset>
    {candidate && <div><pre>{JSON.stringify(candidate.media, null, 2)}</pre><button className="button" disabled={disabled || pending} onClick={() => { setDraft(candidate); setCandidate(null); setNotice('已载入备份候选，请检查后保存媒体默认设置。'); }}>载入设置候选</button>{' '}<button className="button" onClick={() => setCandidate(null)}>放弃设置候选</button></div>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
