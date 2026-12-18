import { useContext, useEffect, useRef, useState } from 'react';
import { correctScript, type ScriptCorrections } from '../shared/ai';
import ScriptCorrectionsEditor from './ScriptCorrectionsEditor';
import type { AIResult, AISettingsView, GeneratedScene, TextRecoveryRequest } from '../shared/ai';
import type { RecoveryTask } from '../shared/recovery';
import { sceneReplacementWarning, type Project } from '../shared/project';
import { PreparedTask } from '../shared/task-control';
import { planText, type TextWork } from '../shared/text-plan';
import LongTextWorkspace from './LongTextWorkspace';
import { needsScriptCheck, productionInstructions, productionPlanState } from '../shared/production';
import { TaskCancellationContext } from './TaskCancellationContext';
import { useProductionGenerator } from './ProductionGenerationContext';

type ContentResult = Exclude<AIResult, { kind: 'test' | 'manuscript' }>;
interface Draft {
  sourceScript: string;
  category: Project['category'];
  instructions: string;
  result: ContentResult;
  recovery?: { taskId: string; artifactId: string; settingsRevision: number };
}
interface Props {
  project: Project;
  disabled: boolean;
  settingsRevision: number;
  onOpenSettings(): void;
  onBusyChange(busy: boolean): void;
  onBeforeTask(): Promise<string>;
  onRewrite(original: string, rewritten: string, instructions: string, model: string, source?: 'review'): void;
  onKeepScript(): void;
  onStoryboard(scenes: GeneratedScene[]): void;
  onWork(work: TextWork | undefined): void;
  onCheckpoint(work: TextWork): Promise<string>;
}

export default function AIWorkspace(props: Props) {
  const cancellation = useContext(TaskCancellationContext);
  const [settings, setSettings] = useState<AISettingsView | null>(null);
  const [instructions, setInstructions] = useState(props.project.textWork?.instructions ?? productionInstructions(props.project.production?.setup));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [running, setRunning] = useState<'rewrite' | 'storyboard' | 'review' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [historyTasks, setHistoryTasks] = useState<RecoveryTask[]>([]);
  const recovering = useRef(false);
  const activeTask = useRef<PreparedTask | null>(null);
  const configured = Boolean(settings?.hasKey && settings.encryptionAvailable);
  const stale = draft && (draft.sourceScript !== props.project.script || draft.category !== props.project.category || draft.instructions !== instructions || (draft.recovery && draft.recovery.settingsRevision !== props.settingsRevision));
  const inputIdentity = JSON.stringify([props.project.script, props.project.category, instructions, props.settingsRevision]);
  const latestInput = useRef(inputIdentity); latestInput.current = inputIdentity;
  const history = props.project.rewriteHistory ?? [];
  const planId = props.project.production?.plan.id;
  const lastPlanId = useRef(planId);
  const plannedInstructions = productionInstructions(props.project.production?.setup);
  const generationBlocked = props.disabled || running || recovering.current ? '当前工具正在处理任务，请等待或停止。' : !configured ? '请先配置文本模型。' : instructions !== plannedInstructions ? '工具中的补充要求与制作计划不同，请先更新计划或恢复计划要求。' : draft && !stale && draft.result.kind !== 'review' ? '已有文本候选，请先预览并明确采用或丢弃，未重复生成。' : '';
  const pendingCandidates = Boolean(draft && !stale && draft.result.kind !== 'review');
  useProductionGenerator('rewrite', { project: props.project, pendingCandidates, blocked: generationBlocked, run: () => run('rewrite') });
  useProductionGenerator('storyboard', { project: props.project, pendingCandidates, blocked: generationBlocked, run: () => run('storyboard') });

  useEffect(() => {
    if (lastPlanId.current !== planId) { lastPlanId.current = planId; setInstructions(plannedInstructions); }
  }, [planId, plannedInstructions]);

  useEffect(() => {
    let disposed = false;
    const api = window.desktop;
    if (!api?.getAISettings) return;
    void api.getAISettings().then((value) => {
      if (!disposed) setSettings(value);
    }).catch(() => { if (!disposed) setError('无法读取模型设置，请打开设置检查。'); });
    return () => { disposed = true; };
  }, [props.settingsRevision]);

  useEffect(() => () => { void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => undefined); }, []);

  function cancel() {
    void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => setError('取消请求未确认，请检查任务状态；不要重复生成。'));
  }

  async function run(kind: 'rewrite' | 'storyboard' | 'review') {
    if (activeTask.current || !window.desktop || !settings || !props.project.script.trim()) return;
    if (kind !== 'review' && planText(props.project.script, kind).length > 1) { setError('文案超过单次本地预算，请使用下方长文分段预览，确认分段数量后处理。'); return; }
    if (!window.confirm(`将向 ${settings.settings.baseUrl} 发送当前${props.project.script.length}字符文案、视频类型和补充要求，模型为 ${settings.settings.model}。本次发送 1 次${kind === 'review' ? '审核' : ''}请求，可能产生费用，不自动重试。是否继续？`)) return;
    const snapshot = { sourceScript: props.project.script, category: props.project.category, instructions };
    const id = crypto.randomUUID();
    const task = new PreparedTask(id); activeTask.current = task;
    const release = cancellation?.track(() => task.cancel((taskId) => window.desktop!.cancelAI(taskId)));
    setRunning(kind); props.onBusyChange(true); setError(''); setDraft(null); setMessage('正在保存草稿并准备请求，可随时取消……');
    try {
      const outcome = await task.run(props.onBeforeTask, (workspaceId) => window.desktop!.runAI({ id, kind, workspaceId, script: snapshot.sourceScript, category: snapshot.category, instructions }, settings.activeProfileRevision));
      if (!outcome) { setMessage('AI 请求已取消，尚未发送模型请求。'); return; }
      if (!outcome.ok) {
        setMessage(outcome.error.code === 'cancelled' ? outcome.error.message : '');
        if (outcome.error.code !== 'cancelled') setError(outcome.error.message);
      } else if (outcome.result.kind !== 'test' && outcome.result.kind !== 'manuscript') {
        setDraft({ ...snapshot, result: outcome.result });
        const tokens = outcome.result.usage?.totalTokens;
        setMessage(`已生成候选，尚未修改项目。${tokens === undefined ? '服务未报告 Token 用量。' : `服务报告用量：${tokens} Token（非价格）。`}`);
      }
    } catch {
      if (task.isCancelled) setMessage('AI 请求已取消；请核对草稿状态，未自动重发。');
      else { setError('AI 请求未完成，请检查客户端状态后手动重试。'); setMessage(''); }
    } finally { release?.(); activeTask.current = null; setRunning(null); props.onBusyChange(false); }
  }

  async function readHistory() {
    if (!window.desktop || recovering.current || activeTask.current) return;
    recovering.current = true; props.onBusyChange(true); setError('');
    try {
      const overview = await window.desktop.getRecovery();
      const tasks = overview.tasks.filter((task) => task.state !== 'running' && ['rewrite', 'storyboard', 'review'].includes(task.kind) && task.artifacts.some((artifact) => artifact.kind === 'text'));
      setHistoryTasks(tasks); setMessage(`读取 ${tasks.length} 条文本任务；选择后核对当前输入与配置，不会发起模型请求。`);
    } catch { setError('无法读取历史文本任务，未发起请求。'); }
    finally { recovering.current = false; props.onBusyChange(false); }
  }

  async function restoreCandidate(task: RecoveryTask, artifactId: string) {
    if (!window.desktop?.prepareTextCandidate || recovering.current || activeTask.current || !['rewrite', 'storyboard', 'review'].includes(task.kind)) return;
    const kind = task.kind as TextRecoveryRequest['kind'];
    const request: TextRecoveryRequest = { id: crypto.randomUUID(), kind, script: props.project.script, category: props.project.category, instructions };
    const snapshot = inputIdentity;
    recovering.current = true; props.onBusyChange(true); setError(''); setDraft(null); setMessage('正在核对历史文本结果……');
    try {
      const result = await window.desktop.prepareTextCandidate(task.id, artifactId, request);
      if (latestInput.current !== snapshot) throw new Error('核对期间输入已改变，请重新预览。');
      setDraft({ sourceScript: request.script, category: request.category, instructions, result, recovery: { taskId: task.id, artifactId, settingsRevision: props.settingsRevision } });
      setMessage('已核对参数与结果文件，仅恢复候选预览；采用前再次核验，不自动改变项目或审核。');
    } catch (failure) { setError(failure instanceof Error ? failure.message : '历史候选核对失败，未修改项目。'); setMessage(''); }
    finally { recovering.current = false; props.onBusyChange(false); }
  }

  async function adopt(edits?: ScriptCorrections) {
    if (!draft || stale) return;
    if (draft.result.kind === 'storyboard' && !window.confirm(sceneReplacementWarning(props.project.scenes))) return;
    let result = draft.result;
    if (draft.recovery) {
      if (!window.desktop?.prepareTextCandidate || recovering.current || activeTask.current) return;
      const snapshot = inputIdentity;
      recovering.current = true; props.onBusyChange(true); setError('');
      try {
        result = await window.desktop.prepareTextCandidate(draft.recovery.taskId, draft.recovery.artifactId, { id: crypto.randomUUID(), kind: draft.result.kind, script: props.project.script, category: props.project.category, instructions });
        if (latestInput.current !== snapshot || JSON.stringify(result) !== JSON.stringify(draft.result)) throw new Error('候选或输入已改变，请重新预览后采用。');
      } catch (failure) { setDraft(null); setError(failure instanceof Error ? failure.message : '采用前核验失败，未修改项目。'); return; }
      finally { recovering.current = false; props.onBusyChange(false); }
    }
    if (result.kind === 'review') {
      if (!edits) return;
      const corrected = correctScript(draft.sourceScript, result.report, edits);
      if (!corrected.count) return;
      props.onRewrite(draft.sourceScript, corrected.result, draft.instructions, result.model, 'review');
      setMessage('已保存修订及原文。请重新核对制作计划与分镜。');
    } else if (result.kind === 'rewrite') {
      props.onRewrite(draft.sourceScript, result.text, draft.instructions, result.model);
      setMessage('已采用改写，原文保存在改写记录中。现有分镜保持不变，需要时请重新生成分镜。');
    } else if (result.kind === 'storyboard') {
      props.onStoryboard(result.scenes);
      setMessage('已采用 AI 分镜。可继续编辑画面描述、提示词和时长，再到生图面板生成图片，或手动导入。');
    }
    setDraft(null);
  }

  return <section className="panel ai-workspace" aria-label="AI 文案与分镜">
    <div className="panel-heading"><h2>AI 文案与分镜</h2><button className="text-button" disabled={props.disabled} onClick={props.onOpenSettings}>模型设置</button></div>
    <div className="ai-workspace-content">
      {needsScriptCheck(props.project) && productionPlanState(props.project) === 'planned' && <section className="ai-candidate" aria-label="文案预审">
        <h3>文案预审</h3>
        <p className="field-help">核对人名、数字、错别字和广告用语。可直接确认原稿，或点击下方「AI 审核文案」后逐条采用修订。</p>
        <pre className="batch-text-preview">{props.project.script}</pre>
        <button className="button small" disabled={props.disabled} onClick={() => {
          props.onKeepScript(); if (draft?.result.kind === 'review') setDraft(null);
          setMessage('已核对并保留当前文案。');
        }}>已核对，保留当前文案</button>
      </section>}
      <p className="ai-provider">{configured ? `${settings!.settings.model} · ${settings!.settings.baseUrl}` : '尚未配置可用文本模型。可以先完成本地编辑，稍后在模型设置中填写。'}</p>
      <label>补充要求<textarea aria-label="AI 补充要求" maxLength={2000} rows={2} disabled={props.disabled} placeholder="例如：保持原意，语气自然，适合一分钟讲解。" value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
      {props.project.production && <p className="field-help">采用新分镜时使用制作设置的默认运镜「{props.project.production.setup.motion === 'zoom' ? '缓慢推进' : '静态画面'}」，覆盖候选中的模型运镜建议；不修改现有分镜。</p>}
      <div className="ai-actions"><button className="button" disabled={props.disabled || !configured || !props.project.script.trim()} onClick={() => void run('review')}>AI 审核文案</button><button className="button" disabled={props.disabled || !configured || !props.project.script.trim()} onClick={() => void run('rewrite')}>AI 改写文案</button><button className="button" disabled={props.disabled || !configured || !props.project.script.trim()} onClick={() => void run('storyboard')}>AI 生成分镜</button>{running && <button className="button" onClick={cancel}>取消 AI 请求</button>}</div>
      <p className="field-help">审核先显示引用和建议，可逐条勾选、编辑并预览全文。明确采用后才会修改正文。最多展示 30 条；需核实的事实由你另行查证。审核支持当前完整文案的一次调用，可能因供应商上下文或输出限制失败。</p>
      <p className="field-help">上方短文操作仅发送 1 次请求；超过本地预算请使用下方分段处理。可能计费，结果只作候选，确认采用后才修改正文／分镜。图片与配音独立生成。</p>
      <LongTextWorkspace project={props.project} settings={settings} instructions={instructions} disabled={props.disabled} onBusyChange={props.onBusyChange} onWork={props.onWork} onCheckpoint={props.onCheckpoint} onRewrite={props.onRewrite} onStoryboard={props.onStoryboard} />
      <details><summary>恢复历史文本候选</summary>
        <p className="field-help">先核对当前原文、类别、补充要求和模型配置，再校验文件与候选结构。不会联网或读取 Key；没有指纹的旧任务及长文分段结果不能从此恢复。选择只预览，采用仍需明确确认；审核建议不会批准制作审核。</p>
        <button className="button small" disabled={props.disabled || !window.desktop?.prepareTextCandidate} onClick={() => void readHistory()}>读取历史文本任务</button>
        {historyTasks.map((task) => <article key={task.id} aria-label={`历史文本 ${task.kind} ${task.id}`}><p className="field-help">{({ rewrite: '文案改写', storyboard: 'AI 分镜', review: '文案审核' } as Record<string, string>)[task.kind]} · {new Date(task.createdAt).toLocaleString()} · {task.id}</p>
          {task.artifacts.filter((artifact) => artifact.kind === 'text').map((artifact) => <button key={artifact.id} className="button small" disabled={props.disabled || !props.project.script.trim() || !task.parameters} onClick={() => void restoreCandidate(task, artifact.id)}>核对并预览历史{task.kind === 'rewrite' ? '改写' : task.kind === 'storyboard' ? '分镜' : '审核'}</button>)}
          {!task.parameters && <p className="field-help">旧任务未登记参数指纹，保留原文件供人工查看。</p>}
          {task.parameters?.adapter === 'openai-compatible-v1-20261203' && <p className="field-help">旧任务未记录协议，请人工核对原服务和模型。当前关闭思考时无法复用旧任务。</p>}
        </article>)}
      </details>
      {error && <div className="ai-error" role="alert">{error}</div>}
      {message && <p className="ai-status" role="status">{message}</p>}
      {draft && <section className="ai-candidate" aria-label="AI 候选结果"><h3>{draft.result.kind === 'review' ? '文案审核建议' : draft.result.kind === 'rewrite' ? '文案改写候选' : `分镜候选 · ${draft.result.scenes.length} 镜`}</h3>
        {draft.result.kind === 'review' ? <ScriptCorrectionsEditor report={draft.result.report} script={draft.sourceScript} disabled={props.disabled || Boolean(stale)} onApply={edits => void adopt(edits)} /> : draft.result.kind === 'rewrite' ? <div className="rewrite-comparison"><div><h4>原文</h4><pre>{draft.sourceScript}</pre></div><div><h4>改写结果</h4><pre>{draft.result.text}</pre></div></div> : <ol className="generated-scenes">{draft.result.scenes.map((scene, index) => <li key={index}><strong>{scene.text}</strong><p>画面：{scene.description}</p><p>提示词：{scene.prompt}</p><small>{scene.duration}s · {scene.motion === 'zoom' ? '缓慢推进' : '静态'}</small></li>)}</ol>}
        {stale && <p className="ai-error">文案、视频类别或补充要求已改变，此候选不能采用，请重新生成或恢复原要求。</p>}
        <div className="ai-actions">{draft.result.kind !== 'review' && <button className="button primary" disabled={props.disabled || Boolean(stale)} onClick={() => void adopt()}>采用{draft.result.kind === 'rewrite' ? '改写' : '分镜'}</button>}<button className="button" disabled={props.disabled} onClick={() => { setDraft(null); setMessage('候选已丢弃，项目未修改。'); }}>丢弃候选</button></div>
      </section>}
      {history.length > 0 && <details className="rewrite-history"><summary>已采用改写记录（{history.length}，最多保留最近 100 条）</summary>{[...history].reverse().map((item) => <article key={item.id}><h4>{item.source === 'review' && '审核修订 · '}{new Date(item.createdAt).toLocaleString()} · {item.model}</h4><details><summary>原文与结果</summary><h4>原文</h4><pre>{item.original}</pre><h4>采用结果</h4><pre>{item.rewritten}</pre></details></article>)}</details>}
    </div>
  </section>;
}
