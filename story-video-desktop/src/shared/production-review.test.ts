import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createProject, projectSchema, type Project } from './project';
import { applyProductionPlan, applyProductionReview, productionInput, productionReviewProblems, productionReviewSnapshot, productionReviewState, type ProductionReviewStage } from './production';
import { speechClipMatches } from './speech';

const date = '2026-11-16T00:00:00.000Z';
export function reviewFixture(): Project {
  const project = createProject();
  project.script = '审核测试文案。'; project.narrationMode = 'scenes'; project.speechOptions = { voice: 'test', speed: 1 };
  project.scenes[0].prompt = '一扇窗'; project.scenes[0].imagePath = '/local/image.png';
  project.scenes[0].speech = { id: randomUUID(), path: '/local/speech.wav', text: project.scenes[0].text, voice: 'test', speed: 1, duration: 1.101, model: 'fixture', createdAt: date };
  return applyProductionPlan(project, productionInput(project), randomUUID(), date);
}
export function approve(project: Project, stage: ProductionReviewStage): Project {
  return applyProductionReview(project, stage, { id: randomUUID(), approvedAt: date, snapshot: productionReviewSnapshot(project, stage) });
}
function approved(): Project { return approve(approve(approve(reviewFixture(), 'storyboard'), 'images'), 'speech'); }

test('旧制作计划没有审核字段仍可打开；素材与导航不伪造审核', () => {
  const project = reviewFixture(); project.production!.activeStep = 'export';
  for (const stage of ['storyboard', 'images', 'speech'] as const) assert.equal(productionReviewState(projectSchema.parse(project), stage), 'pending');
});

test('审核按顺序推进，只更新审核与导航，不修改项目内容或素材', () => {
  const project = reviewFixture(); const before = structuredClone(project);
  assert.throws(() => approve(project, 'images'), /分镜审核/);
  const storyboard = approve(project, 'storyboard'); assert.equal(storyboard.production!.activeStep, 'images');
  assert.throws(() => approve(storyboard, 'speech'), /图片审核/);
  const images = approve(storyboard, 'images'); assert.equal(images.production!.activeStep, 'speech');
  const speech = approve(images, 'speech'); assert.equal(speech.production!.activeStep, 'captions');
  assert.equal(speech.scenes, project.scenes); assert.deepEqual(project, before);
  assert.equal('state' in speech.production!, false);
});

test('分镜文字／提示词／描述／顺序／原文变化使全部下游审核过期，不删素材', () => {
  for (const field of ['text', 'prompt', 'description'] as const) {
    const project = approved(); project.scenes[0][field] += '改变';
    for (const stage of ['storyboard', 'images', 'speech'] as const) assert.equal(productionReviewState(project, stage), 'stale', field);
    assert.ok(project.scenes[0].imagePath && project.scenes[0].speech);
  }
  const project = approved(); project.script += '改变';
  assert.equal(productionReviewState(project, 'storyboard'), 'stale');
  const reordered = approved(); reordered.scenes.unshift({ ...reordered.scenes[0], id: randomUUID() });
  assert.equal(productionReviewState(reordered, 'storyboard'), 'stale');
});

test('换图只使图片及后续过期；音色／语速／时长变化不反向影响分镜与图片审核', () => {
  const project = approved(); project.scenes[0].imagePath = '/changed.png';
  assert.equal(productionReviewState(project, 'storyboard'), 'approved');
  assert.equal(productionReviewState(project, 'images'), 'stale'); assert.equal(productionReviewState(project, 'speech'), 'stale');
  for (const change of ['voice', 'speed', 'duration'] as const) {
    const next = approved();
    if (change === 'duration') next.scenes[0].duration = 3;
    else next.speechOptions = { voice: change === 'voice' ? 'other' : 'test', speed: change === 'speed' ? 1.5 : 1 };
    assert.equal(productionReviewState(next, 'storyboard'), 'approved'); assert.equal(productionReviewState(next, 'images'), 'approved');
    assert.equal(productionReviewState(next, 'speech'), 'stale');
  }
});

test('重新审核上游产生新记录，下游必须明确重审，不复活旧批准', () => {
  const project = approved(); const next = approve(project, 'storyboard');
  assert.notEqual(next.production!.reviews!.storyboard!.id, project.production!.reviews!.storyboard!.id);
  assert.equal(productionReviewState(next, 'images'), 'stale'); assert.equal(productionReviewState(next, 'speech'), 'stale');
});

test('调整无关输出设置再确认计划保留有效审核；画布与生图尺寸只影响图片以后', () => {
  const project = approved(); const input = productionInput(project); input.title = '新标题'; input.resolution = '1080p';
  const next = applyProductionPlan(project, input, randomUUID(), date);
  assert.equal(productionReviewState(next, 'speech'), 'approved');
  for (const change of ['aspect', 'imageSize'] as const) {
    const settings = productionInput(project);
    if (change === 'aspect') settings.aspect = 'landscape'; else settings.setup = { ...settings.setup, imageSize: '1536x1024' };
    const changed = applyProductionPlan(project, settings, randomUUID(), date);
    assert.equal(productionReviewState(changed, 'storyboard'), 'approved'); assert.equal(productionReviewState(changed, 'images'), 'stale');
  }
});

test('过期计划不能审核；旧响应与无效记录不能覆盖新内容', () => {
  const project = reviewFixture(); const record = { id: randomUUID(), approvedAt: date, snapshot: productionReviewSnapshot(project, 'storyboard') };
  project.scenes[0].text += '改变';
  assert.throws(() => applyProductionReview(project, 'storyboard', record), /内容已改变/);
  project.script += '改变'; assert.match(productionReviewProblems(project, 'storyboard').join(), /更新制作计划/);
  assert.throws(() => applyProductionReview(project, 'storyboard', { ...record, id: 'invalid' }));
});

test('缺图、空分镜、生成图提示词过期、缺配音及音色／语速不符不通过', () => {
  const empty = reviewFixture(); empty.scenes[0].text = ''; assert.throws(() => approve(empty, 'storyboard'), /为空/);
  const noImage = approve(reviewFixture(), 'storyboard'); noImage.scenes[0].imagePath = null;
  assert.throws(() => approve(noImage, 'images'), /尚未采用图片/);
  const staleImage = approve(reviewFixture(), 'storyboard');
  staleImage.scenes[0].imageVersions = [{ id: randomUUID(), path: staleImage.scenes[0].imagePath!, prompt: '旧提示词', model: 'fixture', createdAt: date, source: 'generated' }];
  assert.throws(() => approve(staleImage, 'images'), /提示词过期/);
  for (const change of ['missing', 'voice', 'speed', 'short'] as const) {
    const project = approve(approve(reviewFixture(), 'storyboard'), 'images');
    if (change === 'missing') project.scenes[0].speech = null;
    if (change === 'voice') project.scenes[0].speech!.voice = 'other';
    if (change === 'speed') project.scenes[0].speech!.speed = 2;
    if (change === 'short') project.scenes[0].duration = 1;
    assert.throws(() => approve(project, 'speech'), /尚未采用配音|过期|短于配音/);
  }
});

test('全片模式不能把无音轨当完成；旧按镜引用保留但不参与全片审核', () => {
  let project = reviewFixture(); project.narrationMode = 'global'; project = applyProductionPlan(project, productionInput(project), randomUUID(), date);
  project = approve(approve(project, 'storyboard'), 'images');
  assert.throws(() => approve(project, 'speech'), /尚未导入全片配音/);
  project.narrationPath = '/global.wav'; project = applyProductionPlan(project, productionInput(project), randomUUID(), date);
  assert.equal(productionReviewState(approve(project, 'speech'), 'speech'), 'approved'); assert.ok(project.scenes[0].speech);
});

test('配音匹配比较规范化文字、音色及语速；生成尺寸为可选兼容字段', () => {
  const project = reviewFixture(); const clip = project.scenes[0].speech!;
  assert.equal(speechClipMatches(clip, ` ${clip.text} `, { voice: ' test ', speed: 1 }), true);
  assert.equal(speechClipMatches(clip, clip.text, { voice: 'other', speed: 1 }), false);
  assert.equal(speechClipMatches(clip, clip.text, { voice: 'test', speed: 1.5 }), false);
  project.scenes[0].imageVersions = [{ id: randomUUID(), path: '/old.png', prompt: '', model: '', source: 'imported', createdAt: date }];
  assert.equal(projectSchema.parse(project).scenes[0].imageVersions![0].size, undefined);
});

test('JSON 往返保留审核及依赖，不保存模型地址、Key 或运行状态', () => {
  const project = approved(); const text = JSON.stringify(project); const reopened = projectSchema.parse(JSON.parse(text));
  assert.deepEqual(reopened.production, project.production); assert.equal(productionReviewState(reopened, 'speech'), 'approved');
  assert.ok(!text.includes('baseUrl') && !text.includes('apiKey'));
});
