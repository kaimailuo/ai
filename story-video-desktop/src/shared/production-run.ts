import type { Project } from './project';
import { needsCheckedRewrite, needsScriptCheck, productionExportProblems, productionSchema, productionPlanState, productionRepairStep, productionReviewProblems, productionReviewState, productionStepLabels, reviewOrder, returnProductionReview, type ProductionStep, type ProductionReviewStage } from './production';

export interface ProductionRunDecision { step: ProductionStep; action: 'plan' | 'repair' | 'review' | 'queue'; message: string }

export interface ProductionWorkflowAction {
  step: ProductionStep;
  target: 'plan' | 'generate' | 'candidates' | 'edit' | 'review' | 'enqueue' | 'queue';
  label: string;
}

/** 统一入口只选择下一次显式操作；审核仍在原勾选卡片中完成，队列仍须单独开始。 */
export function productionWorkflowNext(project: Project): ProductionWorkflowAction {
  const decision = productionRunNext(project);
  const step = decision.step;
  if (decision.action === 'plan') return { step, target: 'plan', label: '确认或更新制作计划' };
  if (needsScriptCheck(project)) return { step: 'rewrite', target: 'edit', label: '核对文案预审' };
  const execution = project.production?.execution;
  if (decision.action === 'queue') return execution?.planId === project.production?.plan.id && execution?.queueId
    ? { step, target: 'queue', label: '查看已关联的制作队列' }
    : { step, target: 'enqueue', label: '将本次运行加入制作队列' };
  if (decision.action === 'review') return { step, target: 'review', label: `核对${productionStepLabels[step]}审核` };
  if (step === 'storyboard' && project.production?.setup.executionMode === 'direct') return { step, target: 'edit', label: '补齐本地分镜文案' };
  const source = project.production?.setup.materialSource ?? 'ai';
  if (step === 'images' && source !== 'ai') return { step, target: 'edit', label: {
    local: '从素材相册铺图', footage: '选择实拍视频', external: '导入外部图片',
  }[source] };
  if (step === 'speech' && project.narrationMode !== 'scenes') return { step, target: 'edit', label: '导入并核对全片配音' };
  return step === 'captions' || step === 'export'
    ? { step, target: 'edit', label: `定位${productionStepLabels[step]}并修复` }
    : { step, target: 'generate', label: `准备／生成${productionStepLabels[step]}候选` };
}

/** 运行只协调显式操作；没有隐含模型授权、候选采用、审核批准或成功状态。 */
export function productionRunNext(project: Project): ProductionRunDecision {
  if (productionPlanState(project) !== 'planned') return { step: 'rewrite', action: 'plan', message: '先确认当前制作计划，旧计划与运行记录保留。' };
  if (needsScriptCheck(project)) return { step: 'rewrite', action: 'repair', message: '请在文案工作台预审原稿，确认保留或采用修订后继续。' };
  const setup = project.production?.setup;
  const legacyRewrite = setup?.executionMode !== 'direct' && setup?.textMode === 'rewrite' && !(setup.executionMode === 'auto' && setup.previewScript)
    && !project.rewriteHistory.some((entry) => entry.source !== 'review' && entry.rewritten === project.script);
  if (needsCheckedRewrite(project) || legacyRewrite) return { step: 'rewrite', action: 'repair', message: '计划要求先改写：请在文案工具生成并明确采用，再更新计划；保留原文时请调整计划。' };
  const step = productionRepairStep(project);
  const problems = productionReviewProblems(project, step as Exclude<ProductionStep, 'rewrite'>);
  if (problems.length) return { step, action: 'repair', message: problems[0] };
  if (productionExportProblems(project).length === 0) return { step, action: 'queue', message: '五审核有效；可明确加入制作队列，再明确开始本地渲染。' };
  return { step, action: 'review', message: `等待核对并确认${productionStepLabels[step]}审核；新候选需先在原工具明确采用。` };
}

/** 以现有内容另开运行。旧队列持有独立快照，新运行从指定环节重新核对。 */
export function restartProductionReview(project: Project, stage: ProductionReviewStage, id: string, now: string): Project {
  const production = project.production;
  if (!production || productionPlanState(project) !== 'planned') throw new Error('请先确认当前制作计划。');
  const order = reviewOrder(production.setup);
  const previous = order[order.indexOf(stage) - 1];
  if (previous && productionReviewState(project, previous) !== 'approved') throw new Error('请先完成' + productionStepLabels[previous] + '审核。');
  if (id === production.execution?.id) throw new Error('新运行不能沿用原运行编号。');
  const note = production.returnNotes?.find(item => item.stage === stage);
  const next = note || !production.reviews?.[stage] ? project : returnProductionReview(project, stage, '已从本步骤重新开始，请再次核对。', now);
  const execution = productionSchema.shape.execution.unwrap().parse({ id, planId: production.plan.id, state: 'paused', updatedAt: now });
  return { ...next, production: { ...next.production!, activeStep: stage, execution } };
}

export function setProductionRun(project: Project, action: 'resume' | 'pause', id: string, now: string): Project {
  const production = project.production;
  if (!production) throw new Error('请先创建制作计划。');
  if (action === 'resume' && productionPlanState(project) !== 'planned') throw new Error('制作计划已过期，请更新后明确继续。');
  return { ...project, production: { ...production, execution: productionSchema.shape.execution.unwrap().parse({
    ...(production.execution?.planId === production.plan.id ? production.execution : {}),
    id: production.execution?.planId === production.plan.id ? production.execution.id : id,
    planId: production.plan.id, state: action === 'resume' ? 'active' : 'paused', updatedAt: now,
  }) } };
}
