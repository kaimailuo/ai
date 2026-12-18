import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProject, projectSchema } from './project';
import { applyProductionPlan, applyProductionReview, productionExportProblems, productionInput, productionReviewSnapshot, productionReviewStages, productionReviewState, returnProductionReview } from './production';
import { productionRunNext, productionWorkflowNext, restartProductionReview, setProductionRun } from './production-run';

const now = '2026-12-03T00:00:00.000Z';
function planned() {
  const project = createProject(); project.script = '原文'; project.scenes[0].text = '原文'; project.scenes[0].imagePath = '/sample.png'; project.narrationMode = 'global'; project.narrationPath = '/sample.wav';
  return applyProductionPlan(project, productionInput(project), randomUUID(), now);
}

test('指定阶段另开运行保留原队列，旧审核不能自动入队，新运行明确继续并重审后可入队', () => {
  let queued = setProductionRun(planned(), 'resume', randomUUID(), now);
  assert.throws(() => restartProductionReview(queued, 'images', randomUUID(), now), /分镜审核/);
  const approve = (project: typeof queued, stage: typeof productionReviewStages[number]) => applyProductionReview(project, stage, {
    id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage),
  });
  for (const stage of productionReviewStages) queued = approve(queued, stage);
  queued.production!.execution!.queueId = randomUUID();
  const original = structuredClone(queued);
  const returned = returnProductionReview(queued, 'captions', '调整断行', now);
  const id = randomUUID();
  const restarted = restartProductionReview(returned, 'captions', id, now);
  assert.equal(restarted.production?.returnNotes?.[0].reason, '调整断行');
  assert.equal(restarted.production?.execution?.state, 'paused');
  assert.equal(restarted.production?.execution?.queueId, undefined);
  assert.deepEqual(restarted.scenes, original.scenes);
  assert.equal(productionWorkflowNext(restarted).step, 'captions');
  let resumed = setProductionRun(projectSchema.parse(JSON.parse(JSON.stringify(restarted))), 'resume', randomUUID(), now);
  assert.equal(resumed.production?.execution?.id, id);
  resumed = approve(approve(resumed, 'captions'), 'export');
  assert.equal(productionWorkflowNext(resumed).target, 'enqueue');
  assert.equal(productionWorkflowNext(queued).target, 'queue');
  assert.deepEqual(queued, original);
  const reset = restartProductionReview(queued, 'images', randomUUID(), now);
  assert.deepEqual(productionReviewStages.map(stage => productionReviewState(reset, stage)), ['approved', 'stale', 'stale', 'stale', 'stale']);
  assert.throws(() => restartProductionReview({ ...queued, script: '变更' }, 'storyboard', randomUUID(), now), /计划/);
});

test('退回图片保留旧记录和素材，重新开计划仍需审核，复核后下游不能继承旧确认', () => {
  let project = planned();
  for (const stage of productionReviewStages) {
    project = applyProductionReview(project, stage, { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage) });
  }
  const queued = structuredClone(project);
  assert.throws(() => returnProductionReview(project, 'images', ' ', now));
  const returned = returnProductionReview(project, 'images', '调整首镜构图', now);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(returned)));
  const next = applyProductionPlan(reopened, productionInput(reopened), randomUUID(), now);
  assert.deepEqual(next.production?.reviews, queued.production?.reviews);
  assert.deepEqual(next.scenes, queued.scenes);
  assert.equal(next.production?.returnNotes?.[0].reason, '调整首镜构图');
  assert.equal(productionWorkflowNext(next).step, 'images');
  assert.ok(productionExportProblems(next).length);
  assert.deepEqual(productionExportProblems(queued), []);
  assert.deepEqual(productionReviewStages.map(stage => productionReviewState(next, stage)), ['approved', 'stale', 'stale', 'stale', 'stale']);
  const fixed = applyProductionReview(next, 'images', { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(next, 'images') });
  assert.equal(fixed.production?.returnNotes?.length, 0);
  assert.equal(productionWorkflowNext(fixed).step, 'speech');
});

test('运行协调不补审核或采用，缺素材定位修复、五审核有效后才能排队，编辑后回到首个失效阶段', () => {
  assert.equal(productionRunNext(createProject()).action, 'plan');
  let project = planned(); const original = structuredClone(project);
  assert.deepEqual(productionRunNext(project), { step: 'storyboard', action: 'review', message: '等待核对并确认分镜审核；新候选需先在原工具明确采用。' });
  project = setProductionRun(project, 'resume', randomUUID(), now); assert.deepEqual(project.production?.reviews, original.production?.reviews); assert.deepEqual(project.scenes, original.scenes);
  for (const stage of productionReviewStages) {
    assert.equal(productionRunNext(project).step, stage);
    project = applyProductionReview(project, stage, { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage) });
  }
  assert.equal(productionRunNext(project).action, 'queue');
  project.scenes[0].text = '编辑后'; assert.equal(productionRunNext(project).step, 'storyboard');
  project.scenes[0].text = original.scenes[0].text; project.scenes[0].imagePath = null;
  assert.equal(productionRunNext(project).action, 'repair'); assert.equal(productionRunNext(project).step, 'images');
  project.script = '新原文'; assert.equal(productionRunNext(project).action, 'plan'); assert.throws(() => setProductionRun(project, 'resume', randomUUID(), now), /过期/);
});

test('暂停与JSON重开保留运行身份及队列引用，换计划后明确继续创建新运行且不继承队列', () => {
  let project = setProductionRun(planned(), 'resume', randomUUID(), now);
  const id = project.production!.execution!.id; const queueId = randomUUID(); project.production!.execution!.queueId = queueId;
  project = setProductionRun(project, 'pause', randomUUID(), now); assert.equal(project.production!.execution!.state, 'paused');
  project = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  project = setProductionRun(project, 'resume', randomUUID(), now); assert.equal(project.production!.execution!.id, id); assert.equal(project.production!.execution!.queueId, queueId);
  project = applyProductionPlan(project, productionInput(project), randomUUID(), now); assert.equal(project.production!.execution!.id, id);
  project = setProductionRun(project, 'resume', randomUUID(), now); assert.notEqual(project.production!.execution!.id, id); assert.equal(project.production!.execution!.queueId, undefined);
  assert.throws(() => setProductionRun(project, 'resume', 'invalid', 'invalid')); assert.throws(() => setProductionRun(createProject(), 'pause', randomUUID(), now), /计划/);
});

test('计划要求改写时先等待明确采用；候选或仅切换导航不能跳过改写', () => {
  let project = planned(); const input = productionInput(project); input.setup = { ...input.setup, textMode: 'rewrite' };
  project = applyProductionPlan(project, input, randomUUID(), now);
  assert.equal(productionRunNext(project).step, 'rewrite');
  project.production!.activeStep = 'images'; assert.equal(productionRunNext(project).step, 'rewrite');
  project.rewriteHistory.push({ id: randomUUID(), source: 'review', createdAt: now, original: '修订前', rewritten: project.script, instructions: '', model: 'test' });
  assert.equal(productionRunNext(projectSchema.parse(project)).step, 'rewrite');
  project.rewriteHistory.push({ id: randomUUID(), createdAt: now, original: '改写前', rewritten: project.script, instructions: '', model: 'test' });
  assert.equal(productionRunNext(project).step, 'storyboard');
});

test('直接分句模式不要求改写采用，继续从分镜审核门槛开始', () => {
  const project = planned();
  const input = productionInput(project); input.setup = { ...input.setup, executionMode: 'direct', textMode: 'rewrite' };
  const direct = applyProductionPlan(project, input, randomUUID(), now);
  assert.equal(productionRunNext(direct).step, 'storyboard');
  assert.equal(productionRunNext(direct).action, 'review');
});

test('统一待办区分生成、人工审核、全片音频修复和已有队列，失效内容回到最早门槛', () => {
  assert.equal(productionWorkflowNext(createProject()).target, 'plan');
  let project = planned();
  assert.deepEqual(productionWorkflowNext(project), { step: 'storyboard', target: 'review', label: '核对分镜审核' });
  project = applyProductionReview(project, 'storyboard', { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, 'storyboard') });
  project.scenes[0].imagePath = null;
  assert.equal(productionWorkflowNext(project).target, 'generate');
  project.scenes[0].imagePath = '/sample.png';
  project = applyProductionReview(project, 'images', { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, 'images') });
  project.narrationPath = null;
  project = applyProductionPlan(project, productionInput(project), randomUUID(), now);
  assert.deepEqual(productionWorkflowNext(project), { step: 'speech', target: 'edit', label: '导入并核对全片配音' });
  project.narrationPath = '/sample.wav';
  project = applyProductionPlan(project, productionInput(project), randomUUID(), now);
  for (const stage of ['speech', 'captions', 'export'] as const) project = applyProductionReview(project, stage, { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage) });
  assert.equal(productionWorkflowNext(project).target, 'enqueue');
  project = setProductionRun(project, 'resume', randomUUID(), now); project.production!.execution!.queueId = randomUUID();
  assert.equal(productionWorkflowNext(project).target, 'queue');
  const changedPlan = applyProductionPlan(project, productionInput(project), randomUUID(), now);
  assert.equal(productionWorkflowNext(changedPlan).target, 'enqueue', '不能把旧运行的队列当作新计划已关联');
  project.scenes[0].text = '已编辑';
  assert.equal(productionWorkflowNext(project).step, 'storyboard');
  assert.equal(productionWorkflowNext(project).target, 'review');
});
