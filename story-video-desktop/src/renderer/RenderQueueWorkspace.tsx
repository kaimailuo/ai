import { useEffect, useRef, useState } from 'react';
import type { Project } from '../shared/project';
import type { RenderQueueOverview } from '../shared/render-queue';
import { queueAdmissionReasonLabels } from '../shared/render-queue';
import QueueOutputEditor from './QueueOutputEditor';
import { productionExportProblems } from '../shared/production';

const names = { queued: '等待开始', running: '执行中', done: '已完成', cancelled: '已取消', failed: '失败', interrupted: '中断待核对' };
function localDateTimeValue(value: string | null): string {
  if (!value) return '';
  const date = new Date(value); if (Number.isNaN(date.valueOf())) return '';
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export default function RenderQueueWorkspace({ project, disabled, reuseCache, onBusyChange }: { project: Project; disabled: boolean; reuseCache: boolean; onBusyChange(value: boolean): void }) {
  const [overview, setOverview] = useState<RenderQueueOverview | null>(null);
  const [maximum, setMaximum] = useState<1 | 2>(1);
  const [error, setError] = useState(''); const [operating, setOperating] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null); const activeUrl = useRef<string | null>(null);
  useEffect(() => {
    if (!window.desktop?.getRenderQueue) return;
    let alive = true;
    void window.desktop.getRenderQueue().then((value) => { if (alive) setOverview(value); }).catch(() => { if (alive) setError('队列记录读取失败；保留原文件，请检查磁盘及锁状态。'); });
    const unsubscribe = window.desktop.onRenderQueue((value) => { if (alive) setOverview(value); });
    return () => { alive = false; unsubscribe(); if (activeUrl.current) void window.desktop?.releaseVideoPreview(activeUrl.current).catch(() => undefined); };
  }, []);
  async function action(run: () => Promise<unknown>, busy = false) {
    if (operating) return false;
    setOperating(true); setError(''); if (busy) onBusyChange(true);
    try { await run(); setOverview(await window.desktop!.getRenderQueue()); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : '队列操作失败。'); return false; }
    finally { setOperating(false); if (busy) onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="本地渲染队列"><div className="panel-heading"><h2>本地渲染队列</h2></div><div className="ai-workspace-content">
    <p className="field-help">加入独立快照后明确开始。默认串行，可选择上限 2；每批重新检查 CPU／可用内存／两项目磁盘预算，资源不足降为串行。同优先级按加入顺序，等待任务可调整优先级。失败或取消会停止派发并取消其他在途项，重启不自动重跑。普通加入按手动规则允许缺配音补静音；制作快照须计划及五审核有效，执行时复核并保存输出依赖。只有明确勾选「保留并复用有效镜头缓存」才启用缓存。成片保存在应用数据目录，可播放或定位后复制。</p>
    <label>队列并发上限<select aria-label="队列并发上限" disabled={disabled || operating} value={maximum} onChange={(event) => setMaximum(Number(event.target.value) as 1 | 2)}><option value={1}>1 · 串行</option><option value={2}>2 · 资源允许时双任务</option></select></label><p className="field-help">本轮实际并发：{overview?.concurrency ?? 1}。此设置仅用于下一次明确开始，重启恢复为 1。</p>
    <div className="ai-actions"><button className="button small" disabled={disabled || operating || !window.desktop?.addRenderQueue} onClick={() => void action(() => window.desktop!.addRenderQueue(project, 'manual', reuseCache))}>将当前项目快照加入队列</button>
      <button className="button small" disabled={disabled || operating || !window.desktop?.addRenderQueue || productionExportProblems(project).length > 0} onClick={() => void action(() => window.desktop!.addRenderQueue(project, 'production', reuseCache))}>将已审核快照加入制作队列</button>
       <button className="button small" disabled={disabled || operating || !overview?.items.some((item) => item.state === 'queued') || overview.lock !== 'free'} onClick={() => void action(() => window.desktop!.runRenderQueue(maximum), true)}>开始本地队列</button>
      <button className="text-button" disabled={operating || !window.desktop?.getRenderQueue} onClick={() => void action(() => window.desktop!.getRenderQueue())}>刷新队列</button></div>
    {overview?.lock === 'abandoned' && <><p role="alert">检测到已退出进程遗留的运行锁。请保留并核对现场；只有明确释放后才能开始等待任务，旧中断项不会重跑。</p><button className="button small" disabled={disabled || operating} onClick={() => void action(() => window.desktop!.releaseRenderQueueLock())}>释放已核实退出进程的运行锁</button></>}
    {(overview?.lock === 'unknown' || (overview?.lock === 'alive' && !overview.running)) && <p role="alert">其他实例仍持有运行锁，或无法核实锁状态。请核对原实例；当前实例不会删除锁。</p>}
    {overview?.items.map((item) => <article key={item.id} className="ai-candidate" aria-label={`队列项目 ${item.title}`}><strong>{item.title} · {names[item.state]} · {item.mode === 'production' ? '制作审核快照' : '手动快照'}</strong><p>{item.message}</p>
      <QueueOutputEditor item={item} disabled={disabled || operating || !window.desktop?.setRenderQueueOutput}
        onSave={(previous, next) => action(() => window.desktop!.setRenderQueueOutput(item.id, previous, next))} />
      {item.admission && <p className="field-help" aria-label={`资源准入 ${item.title}`}>本项开始时：上限 {item.admission.maximum}，采用 {item.admission.effective}；{item.admission.reasons.map((reason) => queueAdmissionReasonLabels[reason]).join('；')}。{item.admission.resources && `当时 CPU ${item.admission.resources.cpuCount} 核，可用内存 ${item.admission.resources.freeMemoryMiB} MiB，磁盘 ${item.admission.resources.freeDiskMiB} MiB／两项预算 ${item.admission.resources.requiredDiskMiB} MiB。`}这是当时的探测，不是资源预留。</p>}
      {item.state === 'queued' && <label>优先级<select aria-label={`队列优先级 ${item.title}`} disabled={(!overview.running && (disabled || operating)) || !window.desktop?.setRenderQueuePriority} value={item.priority} onChange={(event) => {
        void window.desktop!.setRenderQueuePriority(item.id, Number(event.target.value)).then(() => window.desktop!.getRenderQueue()).then(setOverview).catch(() => setError('优先级未确认，任务可能已开始，请刷新状态。'));
      }}><option value={0}>低</option><option value={1}>普通</option><option value={2}>高</option></select></label>}
      {item.state === 'queued' && <div className="queue-schedule"><label>定时开始<input aria-label={`定时开始 ${item.title}`} type="datetime-local" disabled={disabled || operating} value={localDateTimeValue(item.scheduledAt)} onChange={(event) => {
        const value = event.target.value ? new Date(event.target.value).toISOString() : null;
        void action(() => window.desktop!.setRenderQueueSchedule(item.id, value).then(() => window.desktop!.getRenderQueue()).then(setOverview));
      }} /></label>{item.scheduledAt && <button className="text-button" disabled={disabled || operating} onClick={() => void action(() => window.desktop!.setRenderQueueSchedule(item.id, null).then(() => window.desktop!.getRenderQueue()).then(setOverview))}>取消定时</button>}<p className="field-help">应用保持打开且到点后自动开始；关闭应用不会在后台执行。明确点击“开始本地队列”可立即开始等待项。</p></div>}
      {item.cache && <p>镜头缓存：复用 {item.cache.reused}，新增 {item.cache.saved}，不可用 {item.cache.unavailable}。</p>}
      {(item.state === 'queued' || item.state === 'running') && <button className="button small" onClick={() => {
        void window.desktop?.cancelRenderQueue(item.id).then(() => window.desktop!.getRenderQueue()).then(setOverview).catch(() => setError('取消尚未确认，请刷新状态。'));
      }}>取消此队列项目</button>}
      {item.state === 'done' && <><button className="button small" disabled={disabled || operating} onClick={() => void action(async () => {
        if (activeUrl.current) { await window.desktop!.releaseVideoPreview(activeUrl.current); activeUrl.current = null; setPlaying(null); }
        const url = await window.desktop!.previewQueuedVideo(item.id); activeUrl.current = url; setPlaying(url);
      })}>播放队列成片</button><button className="button small" disabled={disabled || operating} onClick={() => void action(() => window.desktop!.revealQueuedVideo(item.id))}>定位队列成片</button></>}
      {item.state !== 'running' && item.state !== 'queued' && <button className="text-button" disabled={disabled || operating} onClick={() => void action(() => window.desktop!.forgetRenderQueue(item.id))}>移除记录（保留成片）</button>}
    </article>)}
    {playing && <video aria-label="队列成片播放器" src={playing} controls preload="metadata" style={{ width: '100%', maxHeight: 400 }} />}
    {error && <p role="alert">{error}</p>}
  </div></section>;
}
