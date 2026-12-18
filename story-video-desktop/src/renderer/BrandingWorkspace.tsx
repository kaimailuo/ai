import { useEffect, useState } from 'react';
import type { ImportedImage, Project } from '../shared/project';
import { coverSchema, watermarkSchema, defaultCover, defaultWatermark, watermarkSvg } from '../shared/branding';
import { createLocalBrandingSuggestions, type BrandingSuggestion, type BrandingSuggestionSet } from '../shared/branding-suggestions';
import VisualLayoutEditor from './VisualLayoutEditor';

export default function BrandingWorkspace({ project, selected, disabled, onBusyChange, onChange, onInsert }: {
  project: Project; selected: number; disabled: boolean; onBusyChange(busy: boolean): void; onChange(changes: Partial<Project>): void;
  onInsert(image: ImportedImage, placement: 'intro' | 'outro', duration: number): void;
}) {
  const [cover, setCover] = useState(project.cover ?? defaultCover(project)); const [watermark, setWatermark] = useState(project.watermark ?? defaultWatermark);
  const [scenePreview, setScenePreview] = useState('');
  const [duration, setDuration] = useState(3); const [preview, setPreview] = useState<{ src: string; snapshot: string } | null>(null);
  const [pending, setPending] = useState(false); const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  const [suggestionCandidate, setSuggestionCandidate] = useState<BrandingSuggestionSet | null>(null);
  useEffect(() => { setCover(project.cover ?? defaultCover({ title: project.title })); setWatermark(project.watermark ?? defaultWatermark); }, [project.cover, project.watermark, project.title]);
  useEffect(() => {
    let cancelled = false;
    const source = project.scenes[selected]?.imagePath;
    if (!cover.useSceneImage || !source || !window.desktop?.previewImage) { setScenePreview(''); return () => { cancelled = true; }; }
    void window.desktop.previewImage(source).then((preview) => { if (!cancelled) setScenePreview(preview); }).catch(() => { if (!cancelled) setScenePreview(''); });
    return () => { cancelled = true; };
  }, [cover.useSceneImage, project.scenes, selected]);
  const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
  let watermarkPreview = '';
  try { if (watermark.enabled) watermarkPreview = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(watermarkSvg(watermark, project.aspect === 'portrait' ? short : long, project.aspect === 'portrait' ? long : short))}`; }
  catch { /* 无效草稿在明确应用时展示校验错误。 */ }
  const changed = JSON.stringify(cover) !== JSON.stringify(project.cover ?? defaultCover(project)) || JSON.stringify(watermark) !== JSON.stringify(project.watermark ?? defaultWatermark);
  const snapshot = JSON.stringify({ cover, aspect: project.aspect, resolution: project.resolution, background: cover.useSceneImage ? project.scenes[selected]?.imagePath : null });
  async function run(action: () => Promise<void>) {
    if (pending || disabled) return; setPending(true); onBusyChange(true); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : '封面处理失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  function apply() {
    try { onChange({ cover: coverSchema.parse(cover), watermark: watermarkSchema.parse(watermark) }); setNotice('封面与水印设置已应用，请保存项目。'); setError(''); }
    catch { setError('请填写有效的封面标题、水印文字及颜色；水印最多 60 字，封面标题最多 100 字。'); }
  }
  function generateSuggestions() {
    try {
      setError('');
      setSuggestionCandidate(createLocalBrandingSuggestions({ title: cover.title, script: project.script }));
      setNotice('已生成本地固定标题候选；采用后仍需点击“应用封面与水印设置”。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地标题候选生成失败。'); }
  }
  function adoptSuggestion(suggestion: BrandingSuggestion) {
    if (!suggestionCandidate) return;
    if (suggestionCandidate.basedOn.title !== cover.title.trim() || suggestionCandidate.basedOn.script !== project.script.trim()) {
      setError('封面标题或文案已变化，请重新生成标题候选。');
      return;
    }
    setCover({ ...cover, title: suggestion.title, subtitle: suggestion.subtitle });
    setSuggestionCandidate(null);
    setNotice('已带入本地标题候选；请继续点击“应用封面与水印设置”后再保存项目。');
  }
  return <section className="panel ai-workspace" aria-label="标题封面与片头片尾"><div className="panel-heading"><h2>标题封面与片头片尾</h2></div><div className="ai-workspace-content">
    <p className="field-help">本地文字排版，不调用模型。封面可使用当前分镜图片或纯色背景；片头／片尾插入普通标题卡分镜，会改变全片时长和审核。已有全片配音仍从片头播放，请重新核对音轨；按镜模式的标题卡没有配音，需补配音或明确手动导出。</p>
    <fieldset disabled={disabled || pending}>
      <label>封面标题<input aria-label="封面标题" maxLength={100} value={cover.title} onChange={(event) => setCover({ ...cover, title: event.target.value })} /></label>
      <label>封面副标题<textarea aria-label="封面副标题" maxLength={180} value={cover.subtitle} onChange={(event) => setCover({ ...cover, subtitle: event.target.value })} /></label>
      <div className="ai-actions"><button className="button small" onClick={generateSuggestions}>生成本地标题建议</button></div>
      {suggestionCandidate && <div role="region" className="ai-candidate" aria-label="本地标题建议候选"><h3>本地标题建议候选</h3><p className="field-help">固定本地响应，仅依据当前封面标题和文案；不调用模型、不代表平台推荐。采用后仍需应用设置。</p>{suggestionCandidate.suggestions.map((suggestion, index) => <article key={`${suggestion.title}-${index}`}><strong>{suggestion.title}</strong><p>{suggestion.subtitle}</p><button className="button small" onClick={() => adoptSuggestion(suggestion)}>采用标题建议 {index + 1}</button></article>)}<button className="button small" onClick={() => setSuggestionCandidate(null)}>丢弃标题候选</button></div>}
      <label><input type="checkbox" checked={cover.useSceneImage} onChange={(event) => setCover({ ...cover, useSceneImage: event.target.checked })} />使用当前分镜图片作封面背景</label>
      <label>封面背景色<input aria-label="封面背景色" type="color" value={cover.background} onChange={(event) => setCover({ ...cover, background: event.target.value })} /></label>
      <label>封面文字颜色<input aria-label="封面文字颜色" type="color" value={cover.color} onChange={(event) => setCover({ ...cover, color: event.target.value })} /></label>
      <VisualLayoutEditor aspect={project.aspect} value={cover} disabled={disabled || pending} imagePreview={scenePreview} onChange={(changes) => setCover({ ...cover, ...changes })} />
      <label><input type="checkbox" checked={watermark.enabled} onChange={(event) => setWatermark({ ...watermark, enabled: event.target.checked })} />烧录全片文字水印</label>
      <label>水印文字<input aria-label="水印文字" maxLength={60} value={watermark.text} onChange={(event) => setWatermark({ ...watermark, text: event.target.value })} /></label>
      <label>水印颜色<input aria-label="水印颜色" type="color" value={watermark.color} onChange={(event) => setWatermark({ ...watermark, color: event.target.value })} /></label>
      <label>水印位置<select aria-label="水印位置" value={watermark.position} onChange={(event) => setWatermark({ ...watermark, position: event.target.value as 'top' | 'bottom' })}><option value="top">顶部</option><option value="bottom">底部</option></select></label>
      <label>水印透明度<input aria-label="水印透明度" type="number" min="0.1" max="1" step="0.1" value={watermark.opacity} onChange={(event) => setWatermark({ ...watermark, opacity: Number(event.target.value) })} /></label>
      <button className="button small" onClick={apply}>应用封面与水印设置</button>
      <div><button className="button small" disabled={changed || !window.desktop?.previewCover} onClick={() => void run(async () => { const src = await window.desktop!.previewCover(project, selected); setPreview({ src, snapshot }); })}>生成本地封面预览</button>{' '}
        <button className="button small" disabled={changed || !window.desktop?.exportCover} onClick={() => void run(async () => { setNotice(await window.desktop!.exportCover(project, selected) ? '封面 PNG 已导出。' : '已取消封面导出。'); })}>导出封面 PNG</button></div>
      <label>标题卡时长（秒）<input aria-label="标题卡时长" type="number" min="1" max="10" step="0.1" value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></label>
      {(['intro', 'outro'] as const).map((placement) => <button key={placement} className="button small" disabled={changed || !window.desktop?.createTitleCard || project.scenes.length >= 100 || !Number.isFinite(duration) || duration < 1 || duration > 10} onClick={() => void run(async () => { const image = await window.desktop!.createTitleCard(project, selected); onInsert(image, placement, duration); setNotice('标题卡已插入普通分镜，请重新核对顺序、音轨与审核后保存。'); })}>{placement === 'intro' ? '插入片头标题卡' : '插入片尾标题卡'}</button>)}
    </fieldset>
    {preview && (preview.snapshot === snapshot ? <img alt="本地封面预览" src={preview.src} style={{ maxWidth: 240, maxHeight: 360 }} /> : <p>封面或背景已改变，请重新生成预览。</p>)}
    {watermarkPreview && <details><summary>水印位置示意</summary><img alt="全片水印位置示意" src={watermarkPreview} style={{ width: 160, background: '#334155' }} /></details>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
