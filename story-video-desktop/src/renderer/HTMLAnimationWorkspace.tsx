import { useState } from 'react';
import AnimationPreview from './AnimationPreview';
import { htmlAnimationSchema, type GeneratedAnimation, type HTMLAnimation } from '../shared/html-animation';

export default function HTMLAnimationWorkspace({ aspect, saved, onSave, disabled, onBusyChange, onAdopt }: { saved?: HTMLAnimation; onSave(request: HTMLAnimation): void; aspect: HTMLAnimation['aspect']; disabled: boolean; onBusyChange(busy: boolean): void; onAdopt(file: GeneratedAnimation): void }) {
  const [request, setRequest] = useState<Omit<HTMLAnimation, 'aspect'>>(saved ?? { template: 'title', title: '故事，从这里开始', body: '添加标题或引语', background: '#172033', accent: '#60a5fa', duration: 3 });
  const [candidate, setCandidate] = useState<GeneratedAnimation | null>(null); const [running, setRunning] = useState(false); const [error, setError] = useState('');
  const [candidateInput, setCandidateInput] = useState('');
  const full = { ...request, aspect };
  const parsed = htmlAnimationSchema.safeParse(full); const inputKey = JSON.stringify(full); const currentCandidate = candidate && candidateInput === inputKey;
  return <section className="panel ai-workspace" aria-label="HTML模板动画"><div className="panel-heading"><h2>HTML 模板动画</h2></div><div className="ai-workspace-content">
    <p className="field-help">固定标题／引语／要点清单／步骤时间线模板，仅接收文字、颜色和 1–10 秒片长。清单与步骤正文按行填写 2–6 项，会逐项入场。生成会逐帧渲染为本地静音视频；明确采用后添加为新分镜，声音沿用项目混音设置。生成期间可取消，编辑输入会停用旧候选。</p>
    <fieldset disabled={disabled || running} onChange={() => setCandidate(null)}><label>模板<select value={request.template} onChange={(event) => setRequest({ ...request, template: event.target.value as HTMLAnimation['template'] })}><option value="title">标题</option><option value="quote">引语</option><option value="list">要点清单（2–6 行）</option><option value="steps">步骤时间线（2–6 行）</option></select></label>
      <label><input type="checkbox" checked={request.showTitle !== false} onChange={event => setRequest({ ...request, showTitle: event.target.checked })} />显示动画标题</label>
      <label>标题<input disabled={request.showTitle === false} value={request.title} maxLength={80} onChange={(event) => setRequest({ ...request, title: event.target.value })} /></label>
      <label>正文<textarea value={request.body} maxLength={240} onChange={(event) => setRequest({ ...request, body: event.target.value })} /></label>
      <label>背景<input type="color" value={request.background} onChange={(event) => setRequest({ ...request, background: event.target.value })} /></label><label>强调色<input type="color" value={request.accent} onChange={(event) => setRequest({ ...request, accent: event.target.value })} /></label>
      <label>动画时长<input type="number" min={1} max={10} step="0.1" value={request.duration} onChange={(event) => { const duration = event.target.valueAsNumber; if (Number.isFinite(duration) && duration >= 1 && duration <= 10) setRequest({ ...request, duration }); }} /></label>
      <div className="ai-actions">
        <button className="button small" disabled={!parsed.success} onClick={() => { if (parsed.success) onSave(parsed.data); }}>保存模板到项目</button>
        {saved && <button className="text-button" onClick={() => { setCandidate(null); setRequest(saved); setError(''); }}>载入上次模板</button>}
       <button className="button small" disabled={!parsed.success || !window.desktop?.renderHtmlAnimation} onClick={() => {
        setRunning(true); onBusyChange(true); setError(''); setCandidate(null);
         void window.desktop!.renderHtmlAnimation(full).then((value) => { setCandidate(value); setCandidateInput(inputKey); }).catch(() => setError('动画生成未完成，请检查磁盘或缩短时长；取消不会添加分镜。')).finally(() => { setRunning(false); onBusyChange(false); });
      }}>生成本地模板动画</button></div></fieldset>
     {!parsed.success && <p role="alert">{parsed.error.issues[0].message}</p>}
     {parsed.success && <AnimationPreview key={inputKey} request={parsed.data} />}
    {running && <button className="button small" onClick={() => void window.desktop?.cancelHtmlAnimation()}>取消动画生成</button>}
     {currentCandidate && <button className="button small" disabled={disabled || running} onClick={() => { onAdopt(candidate); setCandidate(null); }}>将已生成动画添加为分镜</button>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
