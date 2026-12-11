import { useState } from 'react';
import type { Project } from '../shared/project';

export default function SubtitleFiles({ project, disabled, onBusyChange, onApply, onExportAss }: {
  project: Project; disabled: boolean; onBusyChange(value: boolean): void; onApply(project: Project): void; onExportAss(): void;
}) {
  const [candidate, setCandidate] = useState<{ source: string; project: Project } | null>(null);
  const [error, setError] = useState('');
  const stale = candidate?.source !== JSON.stringify(project);
  async function load() {
    if (!window.desktop?.importSubtitles) { setError('请启动包含字幕导入功能的新桌面入口。'); return; }
    setError(''); onBusyChange(true);
    const source = JSON.stringify(project);
    try { const imported = await window.desktop.importSubtitles(project); if (imported) setCandidate({ source, project: imported }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '字幕导入失败，原项目未修改。'); }
    finally { onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="字幕文件交换"><div className="panel-heading"><h2>字幕文件</h2></div><div className="ai-workspace-content">
    <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void load()}>导入 SRT／ASS 并预览</button><button className="button small" disabled={disabled} onClick={onExportAss}>导出 ASS 字幕</button></div>
    <p className="field-help">UTF-8 普通字幕按最近 30 FPS 帧量化，跨镜条目在边界拆开；每镜最多 20 条。ASS 仅接受标准静态 Default 条目，不导入文件样式、覆盖指令或特效。采用会替换全片字幕时间轴，保留配音稿和素材。</p>
    {candidate && <div className="ai-candidate"><h3>待采用字幕 · {candidate.project.scenes.reduce((sum, scene) => sum + (scene.subtitleTimeline?.cues.length ?? 0), 0)} 条</h3>
      <details><summary>查看全部镜头字幕</summary>{candidate.project.scenes.map((scene, index) => <article key={scene.id}><h4>分镜 {index + 1}</h4>{scene.subtitleTimeline?.cues.map((cue) => <p key={cue.id}>{cue.start.toFixed(3)}–{cue.end.toFixed(3)} 秒：{cue.text}</p>)}</article>)}</details>
      {stale && <p className="ai-error">当前项目已变化，请重新导入。</p>}
      <div className="ai-actions"><button className="button primary" disabled={disabled || stale} onClick={() => { if (window.confirm('确认替换全片字幕时间轴？配音稿及素材保持，相关制作审核将过期。')) { onApply(candidate.project); setCandidate(null); } }}>确认采用导入字幕</button><button className="button" disabled={disabled} onClick={() => setCandidate(null)}>丢弃导入字幕</button></div>
    </div>}
    {error && <p className="ai-error" role="alert">{error}</p>}
  </div></section>;
}
