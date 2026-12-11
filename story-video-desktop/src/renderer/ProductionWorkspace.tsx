import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Project } from '../shared/project';
import { planProduction, productionPlanState, productionReviewNext, productionReviewProblems, productionReviewSnapshot, productionReviewStages, productionReviewState, productionStepLabels, productionSteps, type ProductionStep, type ProductionReviewStage } from '../shared/production';
import { productionRunNext, productionWorkflowNext } from '../shared/production-run';
import { ProductionGenerationContext } from './ProductionGenerationContext';

const noSubscription = () => () => {};
const noRevision = () => 0;

interface Props {
  project: Project;
  disabled: boolean;
  onSetup(): void;
  onNavigate(step: ProductionStep): void;
  onReview(stage: ProductionReviewStage): void;
  onExport(): void;
  reviewing: ProductionReviewStage | null;
  onRun(action: 'resume' | 'pause'): void;
  onQueue(): Promise<void>;
}

function ReviewCard({ project, stage, disabled, reviewing, onReview, onNavigate }: Pick<Props, 'project' | 'disabled' | 'reviewing' | 'onReview' | 'onNavigate'> & { stage: ProductionReviewStage }) {
  const [confirmed, setConfirmed] = useState(false);
  const snapshot = productionReviewSnapshot(project, stage);
  const record = project.production?.reviews?.[stage];
  const state = productionReviewState(project, stage);
  const problems = productionReviewProblems(project, stage);
  const locked = state === 'approved' && stage !== 'export';
  useEffect(() => { setConfirmed(false); }, [snapshot, record?.id, state, problems.length]);
  const checklist = {
    storyboard: '我已逐镜核对配音稿、画面描述、提示词与顺序，并确认当前分镜可用。',
    images: '我已逐镜预览并采用所需图片，确认画风、构图与裁切可用（含手动导入或旧尺寸素材）。',
    speech: '我已试听并采用配音，核对音色、语速与镜头时长；全片配音已核对截断／补静音。',
    captions: project.captions ? '我已逐镜核对字幕正文、显示时间及空字幕镜头；接受旧整镜字幕／估算时间轴，理解这不是 ASR 语音对齐。' : '我确认本次 MP4 不烧录字幕；独立 SRT 仍需单独校验，关闭烧录不等于字幕时间轴正确。',
    export: '我已核对输出比例、分辨率、转场、运镜、背景音乐和字幕开关；同意执行本地预检，不会立即渲染。',
  };
  return <section className={`production-review ${state}`} aria-label={`${productionStepLabels[stage]}审核`}>
    <h3>{productionStepLabels[stage]}审核 <small>{state === 'approved' ? '已审核' : state === 'stale' ? '需重新审核' : '待审核'}</small></h3>
    {record && <p className="field-help">上次确认：{new Date(record.approvedAt).toLocaleString()}。{state === 'stale' ? '依赖已改变，原素材仍保留。' : '记录只对应当时的已采用内容，不保证文件之后未被外部修改。'}</p>}
    {problems.length > 0 && <ul className="production-review-problems">{problems.slice(0, 5).map((problem) => <li key={problem}>{problem}</li>)}{problems.length > 5 && <li>另有 {problems.length - 5} 项待处理。</li>}</ul>}
    <label className="production-review-check"><input type="checkbox" checked={confirmed} disabled={disabled || locked || problems.length > 0} onChange={(event) => setConfirmed(event.target.checked)} />{checklist[stage]}</label>
    <div className="ai-actions"><button className="button small" disabled={disabled || !window.desktop?.reviewProduction || !confirmed || locked || problems.length > 0} onClick={() => onReview(stage)}>{reviewing === stage ? '只读核验中……' : stage === 'export' ? '确认并执行导出预检' : `确认${productionStepLabels[stage]}审核并进入${productionStepLabels[productionReviewNext[stage]]}`}</button><button className="text-button" disabled={disabled} onClick={() => onNavigate(stage)}>定位编辑／局部修复</button></div>
  </section>;
}

export default function ProductionWorkspace({ project, disabled, reviewing, onSetup, onNavigate, onReview, onExport, onRun, onQueue }: Props) {
  const state = productionPlanState(project);
  const production = project.production;
  const [resumedPlan, setResumedPlan] = useState<string | null>(null);
  const generation = useContext(ProductionGenerationContext);
  useSyncExternalStore(generation?.subscribe ?? noSubscription, generation?.getRevision ?? noRevision);
  const [generating, setGenerating] = useState(false);
  const [generationMessage, setGenerationMessage] = useState('');
  const mounted = useRef(true);
  const workspace = useRef<HTMLElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function generateCurrent() {
    if (!generation || disabled || generating || !running) return;
    setGenerating(true); setGenerationMessage('请核对原工具显示的范围和调用确认；长文首次只建立分段预览。');
    try { await generation.generate(project); if (mounted.current) setGenerationMessage('本次操作已结束，请在原工具查看候选或错误；采用和审核仍需明确确认，未自动提交下一阶段。'); }
    catch (error) { if (mounted.current) setGenerationMessage(error instanceof Error ? error.message : '本次生成未完成，请核对原工具状态。'); }
    finally { if (mounted.current) setGenerating(false); }
  }
  async function advanceCurrent() {
    if (!generation || disabled || generating || (!running && workflow.target !== 'plan')) return;
    setGenerating(true); setGenerationMessage('');
    try {
      const action = await generation.advance(project, {
        plan: onSetup,
        edit: onNavigate,
        review: (step) => {
          const card = workspace.current?.querySelector<HTMLElement>(`[aria-label="${productionStepLabels[step]}审核"]`);
          if (card) {
            card.tabIndex = -1; card.scrollIntoView({ block: 'center', behavior: 'smooth' });
            (card.querySelector<HTMLInputElement>('input:not(:disabled)') ?? card).focus({ preventScroll: true });
          }
        },
        enqueue: onQueue,
        queue: () => {
          const queue = document.querySelector<HTMLElement>('[aria-label="本地渲染队列"]');
          if (queue) { queue.tabIndex = -1; queue.focus({ preventScroll: true }); queue.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
        },
      });
      if (mounted.current) setGenerationMessage(action.target === 'generate' ? '本次操作已结束，请核对原工具候选或错误；采用后再处理下一待办。' : action.target === 'review' ? '请在当前审核卡片核对内容并勾选确认，再点击审核按钮。' : action.target === 'enqueue' || action.target === 'queue' ? '请在制作队列核对快照和状态；渲染仍须明确开始。' : '请在已定位的工作区完成当前操作，再处理下一待办。');
    } catch (error) { if (mounted.current) setGenerationMessage(error instanceof Error ? error.message : '当前待办未完成，请核对后再继续。'); }
    finally { if (mounted.current) setGenerating(false); }
  }
  const decision = productionRunNext(project);
  const workflow = generation?.workflow(project) ?? productionWorkflowNext(project);
  const running = resumedPlan === production?.plan.id && production?.execution?.state === 'active' && production.execution.planId === production.plan.id && state === 'planned';
  return <section ref={workspace} className="panel production-workspace" aria-label="制作任务导航">
    <div className="panel-heading"><h2>制作任务</h2><button className="button small" disabled={disabled} onClick={onSetup}>{production ? '调整制作计划' : '创建制作任务'}</button></div>
    <div className="production-workspace-body">
      <p className="production-plan-status" role="status">{state === 'unplanned' ? '尚未创建制作计划，仍可使用下方手动工作台。' : state === 'stale' ? '设置或文案已改变，制作计划需更新；旧计划不作为新调用依据。' : '本地计划已确认；尚未授权生成，也未自动启动任务。'}</p>
      {production && <>
        <section aria-label="制作运行协调" className="production-review">
          <h3>制作运行协调</h3><p role="status">{running ? '本次会话已明确继续；等待当前阶段的人工操作。' : production.execution ? '运行记录已保留；请核对后明确继续，本次会话不会自动执行。' : '尚未开始运行协调。'}</p>
          <p>{decision.message}</p>
          <div className="ai-actions">
            <button className="button small" disabled={disabled || state !== 'planned' || running} onClick={() => { onRun('resume'); setResumedPlan(production.plan.id); }}>继续制作运行</button>
            <button className="button small" disabled={!window.desktop?.stopProduction || resumedPlan !== production.plan.id || production.execution?.state !== 'active'} onClick={() => { setResumedPlan(null); onRun('pause'); }}>停止制作运行与当前任务</button>
            <button className="button small primary" disabled={disabled || generating || !generation || (!running && workflow.target !== 'plan')} onClick={() => void advanceCurrent()}>当前待办：{workflow.label}</button>
            <button className="button small" disabled={disabled || !running} onClick={() => decision.action === 'plan' ? onSetup() : onNavigate(decision.step)}>定位当前待办</button>
            <button className="button small" disabled={disabled || generating || !generation || !running || !['rewrite', 'storyboard', 'images', 'speech'].includes(decision.step) || decision.action === 'plan' || decision.action === 'queue'} onClick={() => void generateCurrent()}>准备／生成当前阶段候选</button>
            <button className="button small" disabled={disabled || generating || !generation || !running || workflow.target !== 'enqueue'} onClick={() => void advanceCurrent()}>将本次运行加入制作队列</button>
          </div>
          {generationMessage && <p role="status">{generationMessage}</p>}
          {production.execution?.planId === production.plan.id && production.execution.queueId && <p>本次已关联队列快照；请在下方队列核对状态、明确开始或取消。后续编辑不会更新该快照。</p>}
          <p className="field-help">「当前待办」随已采用内容和审核更新：缺素材时进入原工具的调用确认，待审核时定位勾选卡片，五审核有效后可明确加入队列；队列仍须单独开始。继续不发起模型调用；「准备／生成」也可用于当前阶段的局部重做。长文先预览分段，再次点击才确认处理未完成段；图片／配音只补缺失或过期引用，有有效候选时先采用或丢弃。候选采用与五审核仍逐项确认，不自动生成下一阶段。停止覆盖准备检查点及在途任务，保留已完成产物；原生对话框需在原窗口处理，取消不保证远端停止计费。重开或更新计划后需再次明确继续。</p>
        </section>
        <nav className="production-steps" aria-label="制作步骤">{productionSteps.map((step, index) => <button key={step} type="button" data-production-repair={step} disabled={disabled} aria-current={production.activeStep === step ? 'step' : undefined} onClick={() => onNavigate(step)}><b>{index + 1}</b><span>{productionStepLabels[step]}</span><small>{productionReviewStages.includes(step as ProductionReviewStage) ? { pending: '待审核', approved: '已审核', stale: '需重新审核' }[productionReviewState(project, step as ProductionReviewStage)] : step === 'rewrite' && production.setup.textMode === 'original' ? '保留原文' : '手动处理'}</small></button>)}</nav>
        <p className="field-help">当前步骤：{productionStepLabels[production.activeStep]}。{disabled ? reviewing ? '正在主进程只读核验素材，等待完成；关闭窗口可取消检查。' : '工作台正在处理任务，请等待完成或在原工具中取消。' : '等待人工操作，不会自动发起下一次调用。'}导航不代表完成；生成成功、候选采用和人工审核是三个独立状态。下方手动工具仍可用于局部修复。</p>
        <div className="production-reviews">{productionReviewStages.map((stage) => <ReviewCard key={stage} project={project} stage={stage} disabled={disabled} reviewing={reviewing} onReview={onReview} onNavigate={onNavigate} />)}</div>
        <div className="ai-actions"><button className="button small primary" disabled={disabled || !window.desktop || state !== 'planned' || productionReviewState(project, 'export') !== 'approved'} onClick={onExport}>按制作流程导出 MP4</button></div>
        <p className="field-help">审核仅推进导航，不调用模型；导出预检核验全部启用素材，开始导出时再次检查。预检通过不代表成片完成，也不保证文件之后未被修改。手动导出需明确跳过制作审核，不能补齐这里的状态。浏览器不模拟审核通过。</p>
        <details><summary>查看已确认的本地计划</summary><ol>{planProduction(production.plan.input).map((row) => <li key={row.step}>{productionStepLabels[row.step]}：{row.requests === null ? '调用上限待确认' : `最多 ${row.requests} 次模型请求`}。{row.detail}</li>)}</ol></details>
      </>}
    </div>
  </section>;
}
