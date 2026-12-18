import type { Project } from './project';
import { needsScriptCheck, productionPlanState, productionStepLabels, type ProductionStep } from './production';
import { productionRunNext, productionWorkflowNext, type ProductionWorkflowAction } from './production-run';
import { planText } from './text-plan';

export type ProductionGenerator = 'rewrite' | 'storyboard' | 'rewrite-segmented' | 'storyboard-segmented' | 'images' | 'speech';
export interface ProductionGenerationHandler {
  project: Project;
  blocked: string;
  pendingCandidates?: boolean;
  run(): Promise<void>;
}

export interface ProductionWorkflowHandlers {
  plan(): void;
  edit(step: ProductionStep): void;
  review(step: ProductionStep): void;
  enqueue(): Promise<void>;
  queue(): void;
}

/** 仅响应本次会话明确点击；复用原工具的确认／检查点／取消／候选，不自动推进调用。 */
export class ProductionGenerationController {
  private planId: string | null = null;
  private busy = false;
  private readonly handlers = new Map<ProductionGenerator, () => ProductionGenerationHandler>();
  private revision = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getRevision = (): number => this.revision;
  refresh(): void { this.revision++; for (const listener of this.listeners) listener(); }

  resume(planId: string): void { this.planId = planId; }
  pause(): void { this.planId = null; }

  register(kind: ProductionGenerator, read: () => ProductionGenerationHandler): () => void {
    this.handlers.set(kind, read);
    this.refresh();
    return () => { if (this.handlers.get(kind) === read) { this.handlers.delete(kind); this.refresh(); } };
  }

  private generator(project: Project, step: ProductionStep): ProductionGenerationHandler | undefined {
    if (!['rewrite', 'storyboard', 'images', 'speech'].includes(step)) return undefined;
    const kind = (step === 'rewrite' || step === 'storyboard') && planText(project.script, step).length > 1 ? `${step}-segmented` : step;
    return this.handlers.get(kind as ProductionGenerator)?.();
  }

  workflow(project: Project): ProductionWorkflowAction {
    const action = productionWorkflowNext(project);
    if (action.target !== 'generate') return action;
    const handler = this.generator(project, action.step);
    return handler?.project === project && handler.pendingCandidates
      ? { ...action, target: 'candidates', label: `预览并明确采用${productionStepLabels[action.step]}候选` }
      : action;
  }

  private assertSession(project: Project): void {
    const production = project.production;
    if (!production || productionPlanState(project) !== 'planned') throw new Error('请先确认当前制作计划。');
    if (this.planId !== production.plan.id || production.execution?.planId !== production.plan.id || production.execution.state !== 'active') throw new Error('本次会话尚未继续或已经停止，请核对后明确继续。');
    if (this.busy) throw new Error('当前生成操作尚未结束，请先核对结果或停止。');
  }

  async advance(project: Project, handlers: ProductionWorkflowHandlers): Promise<ProductionWorkflowAction> {
    const action = this.workflow(project);
    if (action.target === 'plan') {
      if (this.busy) throw new Error('当前生成操作尚未结束，请先核对结果或停止。');
      handlers.plan(); return action;
    }
    this.assertSession(project);
    if (action.target === 'generate') { await this.generate(project); return action; }
    this.busy = true;
    try {
      if (action.target === 'edit' || action.target === 'candidates') handlers.edit(action.step);
      else if (action.target === 'review') handlers.review(action.step);
      else if (action.target === 'enqueue') await handlers.enqueue();
      else handlers.queue();
      return action;
    } finally { this.busy = false; }
  }

  async generate(project: Project): Promise<void> {
    this.assertSession(project);
    const decision = productionRunNext(project);
    if (needsScriptCheck(project)) throw new Error('请先完成文案预审。');
    const step = decision.step;
    if (step === 'images' && (project.production?.setup.materialSource ?? 'ai') !== 'ai') throw new Error('当前计划使用手动导入的画面，请在对应工作台选择素材。');
    if (step === 'storyboard' && project.production?.setup.executionMode === 'direct') throw new Error('直接分句模式请在本地编辑分镜，无需生成文本候选。');
    if (step !== 'rewrite' && step !== 'storyboard' && step !== 'images' && step !== 'speech') throw new Error('当前阶段需要人工核对或本地预检，不发起模型调用。');
    if (step === 'speech' && project.narrationMode !== 'scenes') throw new Error('当前使用全片配音，请明确导入音频并核对，不调用按镜配音模型。');
    const handler = this.generator(project, step);
    if (!handler || handler.project !== project) throw new Error('当前工具尚未就绪或项目已改变，请重新定位后操作。');
    if (handler.blocked) throw new Error(handler.blocked);
    if (handler.pendingCandidates) throw new Error('已有候选，请先预览并明确采用或丢弃，未重复生成。');
    this.busy = true;
    try { await handler.run(); }
    finally { this.busy = false; }
  }
}
