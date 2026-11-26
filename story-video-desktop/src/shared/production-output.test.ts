import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProject, projectSchema, type Project } from './project';
import { applyProductionPlan, applyProductionReview, productionExportProblems, productionInput, productionOutputSnapshot, productionRepairStep, productionReviewSnapshot, productionReviewStages, productionReviewState, type ProductionReviewStage } from './production';
import { estimateSubtitleTimeline, projectSrt } from './captions';
import { exportRecoveryMessage, taskSchema } from './recovery';

const date = '2026-11-16T00:00:00.000Z';
function approve(project: Project, stage: ProductionReviewStage): Project {
  return applyProductionReview(project, stage, { id: randomUUID(), approvedAt: date, snapshot: productionReviewSnapshot(project, stage) });
}
function fixture(until: ProductionReviewStage = 'export'): Project {
  let project = createProject(); project.script = '字幕输出测试。'; project.narrationMode = 'scenes';
  project.speechOptions = { voice: 'test', speed: 1 }; project.scenes[0].imagePath = '/local/image.png';
  project.scenes[0].speech = { id: randomUUID(), path: '/local/speech.wav', text: project.scenes[0].text, voice: 'test', speed: 1, duration: 2, model: 'fixture', createdAt: date };
  project = applyProductionPlan(project, productionInput(project), randomUUID(), date);
  for (const stage of productionReviewStages) { project = approve(project, stage); if (stage === until) break; }
  return project;
}

test('旧整镜／估算字幕经人工确认才推进预检，不修改正文或时间轴', () => {
  for (const estimated of [false, true]) {
    let project = fixture('speech');
    if (estimated) project.scenes[0].subtitleTimeline = estimateSubtitleTimeline(project.scenes[0], project.narrationMode);
    const before = structuredClone(project.scenes);
    assert.match(productionExportProblems(project).join(), /字幕审核/);
    project = approve(project, 'captions'); assert.equal(project.production!.activeStep, 'export');
    assert.equal(productionReviewState(project, 'export'), 'pending'); assert.deepEqual(project.scenes, before);
    assert.equal(productionReviewState(approve(project, 'export'), 'export'), 'approved');
  }
});

test('烧录字幕拒绝错误／过期／重叠时间轴；空 cues 明确允许', () => {
  for (const error of ['source', 'overlap', 'boundary'] as const) {
    const project = fixture('speech'); const timeline = estimateSubtitleTimeline(project.scenes[0], project.narrationMode);
    if (error === 'source') timeline.sourceText = '旧正文';
    if (error === 'overlap') timeline.cues.push({ ...timeline.cues[0], id: randomUUID() });
    if (error === 'boundary') timeline.cues[0].end = 30;
    project.scenes[0].subtitleTimeline = timeline;
    assert.throws(() => approve(project, 'captions'), /改变|重叠|越界/);
  }
  const empty = fixture('speech'); empty.scenes[0].subtitleTimeline = { ...estimateSubtitleTimeline(empty.scenes[0], empty.narrationMode), cues: [] };
  assert.equal(productionReviewState(approve(empty, 'captions'), 'captions'), 'approved');
  assert.throws(() => projectSrt(empty), /没有可导出的字幕/);
});

test('关闭烧录需确认，错误字幕不阻止 MP4 字幕审核但独立 SRT 仍拒绝', () => {
  let project = fixture('speech'); project.captions = false;
  project.scenes[0].subtitleTimeline = { ...estimateSubtitleTimeline(project.scenes[0], project.narrationMode), sourceText: '错误依据' };
  project = applyProductionPlan(project, productionInput(project), randomUUID(), date);
  project = approve(project, 'captions'); assert.equal(productionReviewState(project, 'captions'), 'approved');
  assert.throws(() => projectSrt(project), /改变/);
  project.captions = true; assert.equal(productionReviewState(project, 'captions'), 'stale');
});

test('字幕编辑只作废字幕及预检；运镜／背景音乐／输出配置只作废预检', () => {
  const subtitles = fixture(); subtitles.scenes[0].subtitleTimeline = estimateSubtitleTimeline(subtitles.scenes[0], subtitles.narrationMode);
  assert.equal(productionReviewState(subtitles, 'speech'), 'approved');
  assert.equal(productionReviewState(subtitles, 'captions'), 'stale'); assert.equal(productionRepairStep(subtitles), 'captions');
  for (const field of ['motion', 'bgm', 'volume', 'transition', 'resolution'] as const) {
    let project = fixture();
    if (field === 'motion') project.scenes[0].motion = 'still';
    if (field === 'bgm') project.bgmPath = '/new.wav';
    if (field === 'volume') project.bgmVolume = 0.3;
    if (field === 'transition') project.transition = 'cut';
    if (field === 'resolution') project.resolution = '1080p';
    project = applyProductionPlan(project, productionInput(project), randomUUID(), date);
    assert.equal(productionReviewState(project, 'captions'), 'approved', field);
    assert.equal(productionReviewState(project, 'export'), 'stale', field);
  }
});

test('重新审核字幕使原预检过期；返回原输出参数不能绕过新上游审核 ID', () => {
  const project = fixture(); const next = approve(project, 'captions');
  assert.equal(productionReviewState(next, 'export'), 'stale'); assert.match(productionExportProblems(next).join(), /预检/);
});

test('五审核 JSON 往返与字段顺序稳定；旧项目无需新增字段仍可读取', () => {
  const project = fixture(); const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.production, project.production); assert.deepEqual(productionExportProblems(reopened), []);
  assert.equal(productionOutputSnapshot(reopened), productionOutputSnapshot(project));
  const old = createProject(); assert.equal(projectSchema.parse(old).production, undefined);
  const legacy = fixture('speech'); assert.equal(productionReviewState(legacy, 'captions'), 'pending');
  assert.equal(productionReviewState(legacy, 'export'), 'pending');
});

test('恢复提示区分手动／流程、内容改变、其他工作区和无快照旧记录', () => {
  const project = fixture(); const workspaceId = randomUUID();
  const task = taskSchema.parse({ id: randomUUID(), sessionId: randomUUID(), ownerPid: 1, workspaceId, kind: 'mp4', state: 'done', phase: 'finished', createdAt: date, updatedAt: date, total: 1, processed: 1, succeeded: 1, failed: 0, artifacts: [], exportContext: { mode: 'manual', snapshot: productionOutputSnapshot(project) } });
  assert.match(exportRecoveryMessage(task, project, workspaceId), /手动导出.*依赖与当前编辑一致/);
  project.scenes[0].motion = 'still'; assert.match(exportRecoveryMessage(task, project, workspaceId), /当前输出依赖已改变/);
  assert.match(exportRecoveryMessage(task, project, randomUUID()), /其他工作区/);
  task.state = 'interrupted'; assert.match(exportRecoveryMessage(task, project, workspaceId), /不会自动重发或续渲染/);
  delete task.exportContext; assert.match(exportRecoveryMessage(task, project, workspaceId), /旧任务未记录/);
});
