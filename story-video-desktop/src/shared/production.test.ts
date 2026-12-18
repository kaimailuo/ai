import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createProject, projectSchema, type Project } from './project';
import { applyProductionPlan, planProduction, productionInput, productionInputSchema, productionInstructions, productionPlanState } from './production';
import { RecoveryStore } from '../main/recovery-store';
import { planText } from './text-plan';

function fixture(): Project {
  return { ...createProject(), title: '制作计划测试', script: '第一镜看窗外。第二镜看水杯。', narrationMode: 'scenes', speechOptions: { voice: 'test-voice', speed: 1 } };
}
function planned(project = fixture()): Project {
  return applyProductionPlan(project, productionInput(project), randomUUID(), '2026-11-16T00:00:00.000Z');
}

test('旧项目无制作字段仍能解析，默认项目不伪造已有计划', () => {
  assert.equal(projectSchema.parse(createProject()).production, undefined);
  assert.equal(productionPlanState(createProject()), 'unplanned');
  assert.equal(productionInput(createProject()).narrationMode, 'scenes');
  assert.equal(productionInput(createProject()).setup.executionMode, 'semi_auto');
  assert.equal(productionInput({ ...createProject(), narrationPath: '/本地配音.wav' }).narrationMode, 'global');
  assert.equal(productionInput({ ...createProject(), narrationPath: '/本地配音.wav', narrationMode: 'scenes' }).narrationMode, 'scenes');
  assert.equal(productionInput({ ...createProject(), narrationMode: 'global' }).narrationMode, 'global');
});

test('源应用执行模式可落成本地计划；直接分句不调用文本模型且从分镜开始', () => {
  const input = productionInput(fixture());
  input.setup = { ...input.setup, executionMode: 'direct', textMode: 'rewrite' };
  assert.deepEqual(planProduction(input).map((row) => row.requests), [0, 0, null, null, 0, 0]);
  assert.match(planProduction(input)[1].detail, /本地规则分句/);
  const project = applyProductionPlan(fixture(), input, randomUUID(), '2026-11-16T00:00:00.000Z');
  assert.equal(project.production?.activeStep, 'storyboard');
  assert.equal(project.production?.plan.input.setup.executionMode, 'direct');
  assert.equal(productionPlanState(project), 'planned');
});

test('本地计划按分段计算已知上限，未知镜数不得按零次或现有占位镜计算', () => {
  const input = productionInput(fixture());
  const rows = planProduction(input);
  assert.deepEqual(rows.map((row) => row.requests), [0, 1, null, null, 0, 0]);
  input.script = '窗外阳光。'.repeat(150);
  assert.ok(planProduction(input)[1].requests! > 1);
  assert.equal(planProduction(input)[2].requests, null);
});

test('先改写时不提前承诺改写后的分镜次数，全片配音不调用 TTS', () => {
  const input = productionInput(fixture());
  input.setup.textMode = 'rewrite'; input.narrationMode = 'global';
  assert.deepEqual(planProduction(input).map((row) => row.requests), [1, null, null, 0, 0, 0]);
  input.script = '字'.repeat(1500);
  assert.equal(planProduction(input)[0].requests, 2);
});

test('统一要求不超过文本接口预算；空风格不生成无意义前缀', () => {
  const input = productionInput(fixture());
  assert.equal(productionInstructions(input.setup), '');
  input.setup.style = '暖色'; input.setup.instructions = '  三镜  ';
  assert.equal(productionInstructions(input.setup), '统一画风：暖色\n三镜');
  input.setup.style = '风'.repeat(700); input.setup.instructions = '要'.repeat(1000);
  assert.ok(productionInstructions(input.setup).length <= 2000);
  assert.equal(productionInstructions(undefined), '');
});

test('确认计划只更新明确配置，保留分镜、素材、字幕、长文候选及全片音频', () => {
  const project = fixture(); project.narrationPath = '/保留的全片配音.wav';
  project.scenes[0].imagePath = '/图片.png';
  project.scenes[0].subtitleTimeline = { sourceText: project.scenes[0].text, sourceSpeechId: null, sourceMode: 'global', timing: 'manual', cues: [] };
  project.textWork = {
    sourceScript: project.script, category: project.category, instructions: '旧要求', kind: 'rewrite',
    parts: planText(project.script, 'rewrite').map((part) => ({ ...part, result: { kind: 'rewrite', text: '保留的改写候选。', model: 'test-model', coverage: { sourceCount: 2, groups: [[1, 2]] } } })),
  };
  const before = structuredClone(project);
  const input = productionInput(project); input.title = '新标题'; input.setup.motion = 'still'; input.voice = 'new-voice';
  const next = applyProductionPlan(project, input, randomUUID(), '2026-11-16T00:00:00.000Z');
  assert.deepEqual(project, before, '不原地修改输入项目');
  assert.equal(next.scenes, project.scenes, '不替换分镜数组');
  assert.equal(next.scenes[0].motion, project.scenes[0].motion, '新分镜默认运镜不改旧镜头');
  assert.equal(next.narrationPath, project.narrationPath);
  assert.equal(next.textWork, project.textWork, '保留既有长文计划及候选，不静默丢弃');
  assert.deepEqual(projectSchema.parse(next).textWork, before.textWork);
  assert.equal(next.title, '新标题'); assert.equal(next.speechOptions?.voice, 'new-voice');
  assert.equal(productionPlanState(next), 'planned');
});

test('原文／音色／语速／画风／输出变化使计划过期，步骤导航不使计划过期', () => {
  const project = planned();
  const changes: Partial<Project>[] = [
    { script: '新文案' }, { category: 'novel' }, { aspect: 'landscape' }, { resolution: '1080p' },
    { transition: 'cut' }, { captions: false }, { bgmVolume: 0.3 }, { bgmPath: '/音乐.wav' },
    { narrationPath: '/全片.wav' }, { narrationMode: 'global' },
    { speechOptions: { voice: 'changed', speed: 1 } }, { speechOptions: { voice: 'test-voice', speed: 1.5 } },
    { production: { ...project.production!, setup: { ...project.production!.setup, style: '另一画风' } } },
  ];
  for (const change of changes) assert.equal(productionPlanState({ ...project, ...change }), 'stale');
  assert.equal(productionPlanState({ ...project, production: { ...project.production!, activeStep: 'images' } }), 'planned');
});

test('分镜和素材编辑不伪称任务完成，也不使输入计划无故失效', () => {
  const project = planned();
  project.scenes[0].text = '单镜编辑'; project.scenes[0].imagePath = '/新图.png';
  assert.equal(productionPlanState(project), 'planned');
  assert.equal(project.production?.activeStep, 'storyboard');
  assert.equal('state' in project.production!, false, '计划不是运行记录');
});

test('空白正文、无效尺寸、语速和计划身份被拒绝', () => {
  const input = productionInput(fixture());
  for (const patch of [{ script: ' \n' }, { title: ' ' }, { speed: NaN }, { speed: 0 }, { setup: { ...input.setup, imageSize: 'bad' } }]) {
    assert.equal(productionInputSchema.safeParse({ ...input, ...patch }).success, false);
  }
  assert.throws(() => applyProductionPlan(fixture(), input, 'bad-id', 'bad-date'));
  const project = planned(); project.production!.version = 2 as 1;
  assert.equal(projectSchema.safeParse(project).success, false);
});

test('不允许把模型地址、Key 或伪造运行状态写入制作计划', () => {
  const project = planned();
  for (const patch of [{ apiKey: 'not-a-real-key' }, { baseUrl: 'https://example.invalid' }, { state: 'running' }]) {
    assert.equal(projectSchema.safeParse({ ...project, production: { ...project.production, ...patch } }).success, false);
  }
  assert.equal(JSON.stringify(project).includes('not-a-real-key'), false);
});

test('JSON 保存重开保留计划及步骤，恢复不产生运行状态', () => {
  const project = planned(); project.production!.activeStep = 'captions';
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.production, project.production);
  assert.equal(productionPlanState(reopened), 'planned');
  assert.equal(reopened.production?.activeStep, 'captions');
});

test('制作设置不能悄悄替换已改变的全片音频引用', () => {
  const project = fixture(); const input = productionInput(project);
  project.narrationPath = '/新音频.wav';
  assert.throws(() => applyProductionPlan(project, input, randomUUID(), '2026-11-16T00:00:00.000Z'), /引用已改变/);
});

test('实际草稿存储往返保留制作计划，不生成任务，不含模型配置', async () => {
  const base = process.env.TMPDIR ?? os.tmpdir();
  const directory = await mkdtemp(path.join(base, 'yingxu-production-'));
  try {
    const project = planned(); const id = randomUUID();
    const store = new RecoveryStore(directory);
    await store.saveDraft({ id, revision: 1, sourceFilePath: null, project });
    const reopened = await new RecoveryStore(directory).loadDraft(id);
    assert.deepEqual(reopened.project.production, project.production);
    assert.equal(productionPlanState(reopened.project), 'planned');
    assert.equal((await store.overview()).tasks.length, 0);
    const text = await readFile(path.join(store.directory, 'drafts', `${id}.json`), 'utf8');
    assert.ok(!text.includes('apiKey') && !text.includes('baseUrl'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
