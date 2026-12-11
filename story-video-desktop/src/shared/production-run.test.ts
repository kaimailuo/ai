import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProject, projectSchema } from './project';
import { applyProductionPlan, applyProductionReview, productionInput, productionReviewSnapshot, productionReviewStages } from './production';
import { productionRunNext, productionWorkflowNext, setProductionRun } from './production-run';

const now = '2026-12-03T00:00:00.000Z';
function planned() {
  const project = createProject(); project.script = '原文'; project.scenes[0].text = '原文'; project.scenes[0].imagePath = '/sample.png'; project.narrationMode = 'global'; project.narrationPath = '/sample.wav';
  return applyProductionPlan(project, productionInput(project), randomUUID(), now);
}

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
  project.rewriteHistory.push({ id: randomUUID(), createdAt: now, original: '改写前', rewritten: project.script, instructions: '', model: 'test' });
  assert.equal(productionRunNext(project).step, 'storyboard');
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
