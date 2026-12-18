import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProject } from './project';
import { applyDraftTemplate, cloneDraftTemplate, createDraftTemplate, defaultDraftTemplate, draftTemplateSettingsFromProject, removeDraftTemplate, updateDraftTemplate } from './draft-templates';

test('草稿模板保存制作参数但不带入文案或素材', () => {
  const project = createProject();
  project.script = '保留当前文案';
  project.scenes[0].motion = 'still';
  const template = createDraftTemplate('晨港模板', project);
  const next = applyDraftTemplate({ ...project, category: 'knowledge', aspect: 'landscape', scenes: project.scenes.map((scene) => ({ ...scene, motion: 'zoom' as const })) }, template);
  assert.equal(template.settings.category, 'story');
  assert.equal(next.script, '保留当前文案');
  assert.equal(next.scenes[0].motion, 'still');
  assert.equal(next.title, project.title);
});

test('草稿模板可复制、更新版本并拒绝移除内置模板', () => {
  const project = createProject();
  const custom = createDraftTemplate('自定义', project);
  const copied = cloneDraftTemplate([defaultDraftTemplate, custom], custom.id);
  assert.equal(copied.length, 3);
  assert.notEqual(copied[2].id, custom.id);
  assert.equal(copied[2].builtin, false);
  const updated = updateDraftTemplate(copied, { ...custom, settings: { ...custom.settings, aspect: 'landscape' } });
  assert.equal(updated.find((item) => item.id === custom.id)?.revision, 2);
  assert.throws(() => removeDraftTemplate(updated, defaultDraftTemplate.id), /内置草稿模板不能移除/);
});

test('草稿模板设置从旧项目兼容推导', () => {
  const project = createProject();
  project.narrationPath = '/tmp/full.wav';
  project.narrationMode = undefined;
  const settings = draftTemplateSettingsFromProject(project);
  assert.equal(settings.narrationMode, 'global');
  assert.equal(settings.setup.motion, 'zoom');
});
