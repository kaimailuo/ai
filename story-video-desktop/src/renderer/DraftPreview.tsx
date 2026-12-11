import { useEffect, useRef, useState } from 'react';
import type { Project } from '../shared/project';
import { productionOutputSnapshot } from '../shared/production';

export default function DraftPreview({ project, reuseCache, disabled, onBusyChange }: { project: Project; reuseCache: boolean; disabled: boolean; onBusyChange(busy: boolean): void }) {
  const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ url: string; snapshot: string; reused: number; saved: number; unavailable: number } | null>(null); const activeUrl = useRef<string | null>(null);
  useEffect(() => () => { if (activeUrl.current) void window.desktop?.releaseDraftPreview?.(activeUrl.current).catch(() => undefined); }, []);
  const stale = Boolean(preview && preview.snapshot !== productionOutputSnapshot(project));
  async function render() {
    if (pending || disabled || !window.desktop?.renderDraftPreview) return;
    setPending(true); onBusyChange(true); setError('');
    try {
      if (activeUrl.current) { await window.desktop.releaseDraftPreview(activeUrl.current); activeUrl.current = null; setPreview(null); }
      const result = await window.desktop.renderDraftPreview(project, reuseCache); activeUrl.current = result.url;
      setPreview({ ...result, snapshot: productionOutputSnapshot(project) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '低清预览未完成。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="整片低清预览"><div className="panel-heading"><h2>整片低清预览</h2></div><div className="ai-workspace-content">
    <p className="field-help">本地渲染可播放预览，使用当前运镜、转场、字幕、水印及混音设置。预览不代替制作审核或正式导出；修改项目后需重新生成。勾选「保留并复用有效镜头缓存」时也缓存低清镜头，正式输出按尺寸单独核验。</p>
    <button className="button small" disabled={disabled || pending || !window.desktop?.renderDraftPreview} onClick={() => void render()}>生成整片低清预览</button>
    {pending && <><p role="status">正在本地渲染预览……</p><button className="button" onClick={() => void window.desktop?.cancelDraftPreview().catch(() => setError('取消尚未确认，请等待处理结果。'))}>取消低清预览</button></>}
    {preview && <><p role="status">{stale ? '项目已改变，旧低清预览已停用。' : '低清预览已就绪，可播放、暂停和跳转。'}</p><video key={`${preview.url}-${stale}`} aria-label="整片低清预览播放器" controls preload="metadata" src={stale ? undefined : preview.url} style={{ width: '100%', maxHeight: 400 }} /></>}
    {preview && <p aria-label="低清镜头缓存">本次复用 {preview.reused} 镜；新存 {preview.saved} 镜；无法保存 {preview.unavailable} 镜。</p>}
    {error && <p role="alert">{error}</p>}
  </div></section>;
}
