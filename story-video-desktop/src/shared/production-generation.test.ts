import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProject, type Project } from './project';
import { applyProductionPlan, applyProductionReview, needsScriptCheck, planProduction, productionInput, productionReviewSnapshot, recordScriptCheck } from './production';
import { setProductionRun } from './production-run';
import { ProductionGenerationController, type ProductionWorkflowHandlers } from './production-generation';
import { PreparedTask, TaskCancellationScope } from './task-control';
import { estimateProductionUsage } from './usage-estimate';
import { modelQueueStage } from '../renderer/model-queue';

const now = '2026-12-03T00:00:00Z';
function planned(script = '本地文案'): Project {
  const project = createProject(); project.script = script; project.scenes[0].text = script.slice(0, 10); project.narrationMode = 'scenes'; project.speechOptions = { voice: 'local-fixture', speed: 1 };
  return setProductionRun(applyProductionPlan(project, productionInput(project), randomUUID(), now), 'resume', randomUUID(), now);
}
function approve(project: Project, stage: 'storyboard' | 'images' | 'speech' | 'captions'): Project {
  return applyProductionReview(project, stage, { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage) });
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done; }); return { promise, resolve }; }

test('自动编排预审排在改写和分镜前，改稿或变更要求后需重新核对，旧自动计划兼容', async () => {
  const source = planned(); const input = productionInput(source);
  input.setup = { ...input.setup, executionMode: 'auto', textMode: 'rewrite' };
  assert.equal(needsScriptCheck(applyProductionPlan(source, input, randomUUID(), now)), false);
  input.setup.previewScript = true;
  assert.equal(planProduction(input)[0].requests, 2);
  const project = setProductionRun(applyProductionPlan(source, input, randomUUID(), now), 'resume', randomUUID(), now);
  const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
  assert.equal(controller.workflow(project).target, 'edit');
  assert.equal(modelQueueStage(project), null);
  await assert.rejects(controller.generate(project), /预审/);
  assert.throws(() => approve(project, 'storyboard'), /预审/);
  assert.equal(recordScriptCheck(project, 'rewrite', '改写稿', now)?.scriptCheck, undefined);
  const kept = { ...project, production: recordScriptCheck(project, 'manual', project.script, now) };
  assert.equal(modelQueueStage(kept), 'rewrite');
  assert.throws(() => approve(kept, 'storyboard'), /先采用改写/);
  const rewritten = { ...kept, script: '已改写', production: recordScriptCheck(kept, 'rewrite', '已改写', now) };
  const confirmed = applyProductionPlan(rewritten, productionInput(rewritten), randomUUID(), now);
  assert.equal(controller.workflow(confirmed).step, 'storyboard');
  assert.doesNotThrow(() => approve(confirmed, 'storyboard'));
  assert.equal(needsScriptCheck({ ...kept, script: '换稿' }), true);
  const edited = { ...project, production: recordScriptCheck(project, 'review', '校订稿', now), script: '校订稿' };
  const updated = applyProductionPlan(edited, productionInput(edited), randomUUID(), now);
  assert.equal(needsScriptCheck(updated), false);
  const next = productionInput(updated); next.setup = { ...next.setup, instructions: '核对人名', textMode: 'original' };
  assert.equal(needsScriptCheck(applyProductionPlan(updated, next, randomUUID(), now)), true);
  assert.deepEqual(estimateProductionUsage(next).textRequests, { minimum: 1, maximum: 2 });
});

test('注册／持久化active／新控制器不授权生成；明确继续一次调用后仍不自动推进或补审', async () => {
  const project = planned(); const before = structuredClone(project); let calls = 0;
  const controller = new ProductionGenerationController(); controller.register('storyboard', () => ({ project, blocked: '', run: async () => { calls++; } }));
  assert.equal(calls, 0); await assert.rejects(controller.generate(project), /本次会话尚未继续/);
  controller.resume(project.production!.plan.id); await controller.generate(project); assert.equal(calls, 1); assert.deepEqual(project, before);
  const reopened = new ProductionGenerationController(); reopened.register('storyboard', () => ({ project, blocked: '', run: async () => { calls++; } }));
  await assert.rejects(reopened.generate(project), /本次会话尚未继续/); assert.equal(calls, 1);
});

test('旧项目闭包、过期计划、paused和更换计划均阻止提交，停用旧登记不移除新工具', async () => {
  const project = planned(); let calls = 0; const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
  const old = controller.register('storyboard', () => ({ project: structuredClone(project), blocked: '', run: async () => { calls++; } }));
  await assert.rejects(controller.generate(project), /项目已改变/);
  controller.register('storyboard', () => ({ project, blocked: '', run: async () => { calls++; } })); old(); await controller.generate(project); assert.equal(calls, 1);
  await assert.rejects(controller.generate({ ...project, script: '改文' }), /确认当前制作计划/);
  await assert.rejects(controller.generate(setProductionRun(project, 'pause', randomUUID(), now)), /本次会话尚未继续/);
  const changed = applyProductionPlan(project, productionInput(project), randomUUID(), now); await assert.rejects(controller.generate(changed), /本次会话尚未继续/); assert.equal(calls, 1);
});

test('本地、实拍和外部图片缺失时只定位素材工具，计划和模型队列均无生图请求', async () => {
  for (const materialSource of ['local', 'footage', 'external'] as const) {
    const source = planned(); const input = productionInput(source);
    input.setup = { ...input.setup, materialSource };
    const project = approve(setProductionRun(applyProductionPlan(source, input, randomUUID(), now), 'resume', randomUUID(), now), 'storyboard');
    const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
    assert.deepEqual(estimateProductionUsage(input).imageRequests, { minimum: 0, maximum: 0 });
    assert.equal(modelQueueStage(project), null);
    assert.equal(controller.workflow(project).target, 'edit');
    await assert.rejects(controller.generate(project), /手动导入/);
    project.scenes[0].imagePath = '/local.png';
    assert.equal(controller.workflow(project).target, 'review');
  }
});

test('直接分句的空镜仅定位本地编辑，统一生成入口拒绝发送文本请求', async () => {
  const source = planned(); const input = productionInput(source);
  input.setup.executionMode = 'direct';
  const project = setProductionRun(applyProductionPlan(source, input, randomUUID(), now), 'resume', randomUUID(), now);
  project.scenes[0].text = '';
  const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
  const calls: string[] = [];
  controller.register('storyboard', () => ({ project, blocked: '', run: async () => { calls.push('文本请求'); } }));
  await controller.advance(project, { plan: assert.fail, review: assert.fail, enqueue: assert.fail, queue: assert.fail, edit: step => calls.push(step) });
  await assert.rejects(controller.generate(project), /直接分句/);
  assert.deepEqual(calls, ['storyboard']);
});

test('按最早待办选择图片／配音，导航位置不能跳过审核；人工字幕／预检不调用模型', async () => {
  let project = planned(); const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id); const calls: string[] = [];
  for (const kind of ['storyboard', 'images', 'speech'] as const) controller.register(kind, () => ({ project, blocked: '', run: async () => { calls.push(kind); } }));
  project.production!.activeStep = 'speech'; await controller.generate(project); assert.deepEqual(calls, ['storyboard']);
  project = approve(project, 'storyboard'); await controller.generate(project); assert.equal(calls.at(-1), 'images');
  project.scenes[0].imagePath = '/local.png'; project = approve(project, 'images'); await controller.generate(project); assert.equal(calls.at(-1), 'speech');
  project.narrationPath = '/local.wav'; project.narrationMode = 'global'; project = applyProductionPlan(project, productionInput(project), randomUUID(), now); project = setProductionRun(project, 'resume', randomUUID(), now); controller.resume(project.production!.plan.id);
  await assert.rejects(controller.generate(project), /全片配音/);
  project = approve(project, 'speech'); await assert.rejects(controller.generate(project), /人工核对或本地预检/); assert.deepEqual(calls, ['storyboard', 'images', 'speech']);
});

test('改写优先，长文分镜和改写路由到分段控制器，单击不会串接下一步', async () => {
  let project = planned('本地段落。'.repeat(300)); const controller = new ProductionGenerationController(); const calls: string[] = [];
  for (const kind of ['storyboard-segmented', 'rewrite-segmented'] as const) controller.register(kind, () => ({ project, blocked: '', run: async () => { calls.push(kind); } }));
  controller.resume(project.production!.plan.id); await controller.generate(project); assert.deepEqual(calls, ['storyboard-segmented']);
  const input = productionInput(project); input.setup = { ...input.setup, textMode: 'rewrite' }; project = setProductionRun(applyProductionPlan(project, input, randomUUID(), now), 'resume', randomUUID(), now); controller.resume(project.production!.plan.id);
  await controller.generate(project); assert.deepEqual(calls, ['storyboard-segmented', 'rewrite-segmented']);
});

test('已有候选／配置不符／工具不可用均零提交；错误不自动重试，修复后只显式再提交', async () => {
  const project = planned(); const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id); let blocked = '已有候选，请先采用'; let calls = 0;
  const release = controller.register('storyboard', () => ({ project, blocked, run: async () => { calls++; throw new Error('本地错误'); } }));
  await assert.rejects(controller.generate(project), /已有候选/); assert.equal(calls, 0);
  blocked = ''; await assert.rejects(controller.generate(project), /本地错误/); assert.equal(calls, 1);
  release(); await assert.rejects(controller.generate(project), /工具尚未就绪/); assert.equal(calls, 1);
});

test('快速重复点击不重复调度；集中停止覆盖准备任务，重新继续不自动重发', async () => {
  const project = planned(); const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
  const scope = new TaskCancellationScope(); const checkpoint = deferred<string>(); const entered = deferred<void>(); let calls = 0; let submissions = 0;
  controller.register('storyboard', () => ({ project, blocked: '', run: async () => {
    calls++; const task = new PreparedTask(randomUUID()); const release = scope.track(() => task.cancel(async () => assert.fail('准备阶段不转发'))); entered.resolve();
    try { await task.run(() => checkpoint.promise, async () => { submissions++; }); } finally { release(); }
  } }));
  const first = controller.generate(project); await entered.promise;
  await assert.rejects(controller.generate(project), /尚未结束/); controller.pause(); await scope.stop(); checkpoint.resolve('workspace'); await first;
  assert.equal(calls, 1); assert.equal(submissions, 0); await assert.rejects(controller.generate(project), /本次会话尚未继续/);
  controller.resume(project.production!.plan.id); assert.equal(calls, 1);
});

test('统一待办逐次进入生成或审核定位；人工采用／审核后才选下一步，入队后只查看队列', async () => {
  let project = planned(); const controller = new ProductionGenerationController(); const actions: string[] = [];
  const handlers: ProductionWorkflowHandlers = {
    plan: () => { actions.push('plan'); }, edit: step => { actions.push(`edit:${step}`); },
    review: step => { actions.push(`review:${step}`); }, enqueue: async () => { actions.push('enqueue'); }, queue: () => { actions.push('queue'); },
  };
  for (const kind of ['storyboard', 'images', 'speech'] as const) controller.register(kind, () => ({ project, blocked: '', run: async () => { actions.push(`generate:${kind}`); } }));
  await assert.rejects(controller.advance(project, handlers), /本次会话尚未继续/); assert.equal(actions.length, 0);
  controller.resume(project.production!.plan.id);
  const before = structuredClone(project); await controller.advance(project, handlers); assert.deepEqual(actions, ['review:storyboard']); assert.deepEqual(project, before);
  project = approve(project, 'storyboard');
  await controller.advance(project, handlers); assert.equal(actions.at(-1), 'generate:images'); assert.equal(project.scenes[0].imagePath, null); assert.equal(project.production!.reviews!.images, undefined);
  project.scenes[0].imagePath = '/local.png'; await controller.advance(project, handlers); assert.equal(actions.at(-1), 'review:images');
  project = approve(project, 'images'); await controller.advance(project, handlers); assert.equal(actions.at(-1), 'generate:speech'); assert.equal(project.scenes[0].speech, undefined);
  // 全片音频采用是独立的人工操作；更新计划后原会话授权不能继承。
  project.narrationMode = 'global'; project.narrationPath = '/local.wav';
  project = setProductionRun(applyProductionPlan(project, productionInput(project), randomUUID(), now), 'resume', randomUUID(), now);
  await assert.rejects(controller.advance(project, handlers), /本次会话尚未继续/);
  controller.resume(project.production!.plan.id);
  for (const stage of ['speech', 'captions'] as const) {
    await controller.advance(project, handlers); assert.equal(actions.at(-1), `review:${stage}`);
    project = approve(project, stage);
  }
  await controller.advance(project, handlers); assert.equal(actions.at(-1), 'review:export');
  project = applyProductionReview(project, 'export', { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, 'export') });
  await controller.advance(project, handlers); assert.equal(actions.at(-1), 'enqueue');
  project.production!.execution!.queueId = randomUUID(); await controller.advance(project, handlers); assert.equal(actions.at(-1), 'queue');
  assert.deepEqual(actions.filter(action => action.startsWith('generate:')), ['generate:images', 'generate:speech']);
  assert.equal(actions.filter(action => action === 'enqueue').length, 1);
});

test('统一待办的暂停／重开／并行保护适用于人工入口与入队，失败不重试且解锁', async () => {
  let project = planned(); project.narrationMode = 'global';
  project = setProductionRun(applyProductionPlan(project, productionInput(project), randomUUID(), now), 'resume', randomUUID(), now);
  project = approve(project, 'storyboard'); project.scenes[0].imagePath = '/local.png'; project = approve(project, 'images');
  const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id); const calls: string[] = [];
  const handlers: ProductionWorkflowHandlers = { plan: () => { calls.push('plan'); }, edit: step => { calls.push(step); }, review: () => { calls.push('review'); }, queue: () => { calls.push('queue'); }, enqueue: async () => { throw new Error('入队失败'); } };
  await controller.advance(project, handlers); assert.deepEqual(calls, ['speech']);
  controller.pause(); await assert.rejects(controller.advance(project, handlers), /本次会话尚未继续/); assert.deepEqual(calls, ['speech']);
  project.narrationPath = '/local.wav'; project = setProductionRun(applyProductionPlan(project, productionInput(project), randomUUID(), now), 'resume', randomUUID(), now);
  for (const stage of ['speech', 'captions', 'export'] as const) project = applyProductionReview(project, stage, { id: randomUUID(), approvedAt: now, snapshot: productionReviewSnapshot(project, stage) });
  controller.resume(project.production!.plan.id);
  await assert.rejects(controller.advance(project, handlers), /入队失败/);
  const waiting = deferred<void>(); let count = 0;
  handlers.enqueue = async () => { count++; await waiting.promise; };
  const first = controller.advance(project, handlers);
  await assert.rejects(controller.advance(project, handlers), /尚未结束/);
  await assert.rejects(controller.generate(project), /尚未结束/);
  controller.pause(); waiting.resolve(); await first; assert.equal(count, 1);
  await assert.rejects(controller.advance(project, handlers), /本次会话尚未继续/);
  await assert.rejects(new ProductionGenerationController().advance(project, handlers), /本次会话尚未继续/);
  const stale = { ...project, script: '过期计划' }; await controller.advance(stale, handlers); assert.equal(calls.at(-1), 'plan');
});

test('部分成功批次先定位有效候选，采用后显式补缺，全部采用才进入审核', async () => {
  let project = approve(planned(), 'storyboard');
  const controller = new ProductionGenerationController(); controller.resume(project.production!.plan.id);
  let pending = false; let generations = 0; const edited: string[] = [];
  const handlers: ProductionWorkflowHandlers = { plan() {}, edit(step) { edited.push(step); }, review() {}, enqueue: async () => {}, queue() {} };
  controller.register('images', () => ({ project, pendingCandidates: pending, blocked: '', run: async () => { generations++; pending = true; } }));
  assert.equal(controller.workflow(project).target, 'generate');
  await controller.advance(project, handlers); assert.equal(generations, 1);
  const before = structuredClone(project);
  assert.equal(controller.workflow(project).target, 'candidates');
  await controller.advance(project, handlers); await controller.advance(project, handlers);
  assert.deepEqual(edited, ['images', 'images']); assert.equal(generations, 1); assert.deepEqual(project, before);
  await assert.rejects(controller.generate(project), /已有候选/);
  controller.pause(); await assert.rejects(controller.advance(project, handlers), /本次会话尚未继续/);
  controller.resume(project.production!.plan.id); pending = false;
  await controller.advance(project, handlers); assert.equal(generations, 2);
  pending = false; project = { ...project, scenes: project.scenes.map(scene => ({ ...scene, imagePath: '/local.png' })) };
  assert.equal(controller.workflow(project).target, 'review');
  assert.equal(project.production!.reviews?.images, undefined);
});

test('候选定位不复用旧项目登记，完整长文候选零提交，登记变化通知工作台', async () => {
  const project = planned('本地长文。'.repeat(300)); const controller = new ProductionGenerationController();
  project.scenes[0].text = '';
  let updates = 0; const unsubscribe = controller.subscribe(() => { updates++; });
  const old = controller.register('storyboard-segmented', () => ({ project: structuredClone(project), pendingCandidates: true, blocked: '', run: async () => assert.fail('旧登记不应提交') }));
  assert.equal(controller.workflow(project).target, 'generate');
  const release = controller.register('storyboard-segmented', () => ({ project, pendingCandidates: true, blocked: '', run: async () => assert.fail('完整候选不应重发') }));
  old(); assert.equal(controller.workflow(project).target, 'candidates');
  controller.resume(project.production!.plan.id); let located = '';
  await controller.advance(project, { plan() {}, edit(step) { located = step; }, review() {}, enqueue: async () => {}, queue() {} });
  assert.equal(located, 'storyboard'); assert.ok(updates > 0);
  release(); assert.equal(controller.workflow(project).target, 'generate'); unsubscribe();
});
