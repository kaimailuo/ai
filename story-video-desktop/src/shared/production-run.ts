import type { Project } from './project';
import { productionExportProblems, productionSchema, productionPlanState, productionRepairStep, productionReviewProblems, productionStepLabels, type ProductionStep } from './production';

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
  const execution = project.production?.execution;
  if (decision.action === 'queue') return execution?.planId === project.production?.plan.id && execution?.queueId
    ? { step, target: 'queue', label: '查看已关联的制作队列' }
    : { step, target: 'enqueue', label: '将本次运行加入制作队列' };
  if (decision.action === 'review') return { step, target: 'review', label: `核对${productionStepLabels[step]}审核` };
  if (step === 'speech' && project.narrationMode !== 'scenes') return { step, target: 'edit', label: '导入并核对全片配音' };
  return step === 'captions' || step === 'export'
    ? { step, target: 'edit', label: `定位${productionStepLabels[step]}并修复` }
    : { step, target: 'generate', label: `准备／生成${productionStepLabels[step]}候选` };
}

/** 运行只协调显式操作；没有隐含模型授权、候选采用、审核批准或成功状态。 */
export function productionRunNext(project: Project): ProductionRunDecision {
  if (productionPlanState(project) !== 'planned') return { step: 'rewrite', action: 'plan', message: '先确认当前制作计划，旧计划与运行记录保留。' };
  if (project.production?.setup.textMode === 'rewrite' && !project.rewriteHistory.some((entry) => entry.rewritten === project.script)) return { step: 'rewrite', action: 'repair', message: '计划要求先改写：请在文案工具生成并明确采用，再更新计划；保留原文时请调整计划。' };
  const step = productionRepairStep(project);
  const problems = productionReviewProblems(project, step as Exclude<ProductionStep, 'rewrite'>);
  if (problems.length) return { step, action: 'repair', message: problems[0] };
  if (productionExportProblems(project).length === 0) return { step, action: 'queue', message: '五审核有效；可明确加入制作队列，再明确开始本地渲染。' };
  return { step, action: 'review', message: `等待核对并确认${productionStepLabels[step]}审核；新候选需先在原工具明确采用。` };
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
