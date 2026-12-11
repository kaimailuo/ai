import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Project } from '../shared/project';
import { productionStepLabels } from '../shared/production';
import { ProductionGenerationContext } from './ProductionGenerationContext';
import { enqueueModelProject, modelQueueItems, modelQueueReviewed, modelQueueStage, removeModelItem, type ModelQueueItem } from './model-queue';

interface Props {
  project: Project;
  workspaceId: string;
  disabled: boolean;
  open(item: ModelQueueItem): Promise<boolean>;
  checkpoint(): Promise<string>;
  onActive(value: boolean): void;
}

export default function ModelQueueWorkspace({ project, workspaceId, disabled, open, checkpoint, onActive }: Props) {
  const generation = useContext(ProductionGenerationContext)!;
  useSyncExternalStore(generation.subscribe, generation.getRevision);
  const [items, setItems] = useState<ModelQueueItem[]>([]);
  const [active, setActive] = useState<ModelQueueItem | null>(null);
  const [message, setMessage] = useState('');
  const [operating, setOperating] = useState(false);
  const pending = useRef(false);
  const release = useRef<(() => void) | null>(null);
  const lockName = 'yingxu-model-queue-runner';
  useEffect(() => {
    let mounted = true;
    void modelQueueItems().then(list => { if (mounted) setItems(list); }).catch(() => { if (mounted) setMessage('无法读取生成队列。'); });
    return () => { mounted = false; release.current?.(); };
  }, []);

  async function act(operation: () => Promise<void>) {
    if (pending.current || disabled) return;
    pending.current = true; setOperating(true); setMessage('');
    try { await operation(); }
    catch (error) { setMessage(error instanceof Error ? error.message : '生成队列操作失败。'); }
    finally { pending.current = false; setOperating(false); }
  }

  async function start() {
    // 持锁直到明确结束本项或窗口关闭。重新打开应用只显示等待项。
    await new Promise<void>((resolve, reject) => {
      void navigator.locks.request(lockName, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('其他窗口正在处理生成队列。');
        const list = await modelQueueItems(); setItems(list);
        const head = list[0];
        if (!head || head.id !== items[0]?.id) throw new Error('队首已改变，请核对后开始。');
        if (!await open(head)) { resolve(); return; }
        const held = new Promise<void>(done => { release.current = done; });
        setActive(head); onActive(true); resolve();
        await held;
      }).catch(reject);
    });
  }

  const current = active?.id === workspaceId ? active : null;
  const workflow = generation.workflow(project);
  const blocked = disabled || operating;
  async function finish(completed: boolean) {
    if (!current || (completed && !modelQueueReviewed(current, project))) return;
    if (await checkpoint() !== current.id) throw new Error('工作区已改变，请重新核对。');
    setItems(await removeModelItem(current));
    setActive(null); onActive(false); release.current?.(); release.current = null;
    setMessage(completed ? '本项已完成，下一项等待单独开始。' : '本项已移出，保留当前工作草稿及任务产物。');
  }

  return <section className="panel ai-workspace" aria-label="多项目模型生成队列"><div className="panel-heading"><h2>多项目模型生成队列</h2></div><div className="ai-workspace-content">
    <p className="field-help">每项保存当前待生成阶段的项目快照，按加入顺序逐项开始。打开后请继续制作运行，在原工具预览并采用候选。每项单独结束，制作渲染队列单独开始。</p>
    <div className="ai-actions">
      <button className="button small" disabled={blocked || !!active || !modelQueueStage(project) || workflow.target !== 'generate' || items.some(item => item.source === workspaceId || item.id === workspaceId)} onClick={() => void act(async () => { setItems(await enqueueModelProject(project, workspaceId)); })}>将当前生成阶段加入队列</button>
      <button className="button small" disabled={blocked || !!active || !items.length} onClick={() => void act(start)}>开始队首项目</button>
      <button className="text-button" disabled={blocked} onClick={() => void act(async () => { setItems(await modelQueueItems()); })}>刷新生成队列</button>
    </div>
    {items.map(item => <article className="ai-candidate" key={item.id} aria-label={`排队生成 ${item.project.title}`}><strong>{item.project.title} · {productionStepLabels[item.stage]} · {active?.id === item.id ? '处理中' : '等待开始'}</strong>
      {!active && <button className="text-button" disabled={blocked} onClick={() => void act(async () => {
        await navigator.locks.request(lockName, { ifAvailable: true }, async lock => {
          if (!lock) throw new Error('请在处理队列的窗口结束当前项。');
          setItems(await removeModelItem(item));
        });
      })}>移出等待项</button>}
    </article>)}
    {current && <div className="ai-actions">
      <button className="button small" disabled={blocked || workflow.step !== current.stage || workflow.target !== 'generate'} onClick={() => void act(async () => { await generation.generate(project); setMessage('请核对原工具的候选或调用结果。'); })}>确认本项生成范围</button>
      <button className="button small" disabled={blocked || !modelQueueReviewed(current, project)} onClick={() => void act(() => finish(true))}>完成本项并保留草稿</button>
      <button className="text-button" disabled={blocked} onClick={() => void act(() => finish(false))}>结束排队并保留草稿</button>
    </div>}
    {message && <p role="status">{message}</p>}
  </div></section>;
}
