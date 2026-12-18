import assert from 'node:assert/strict';
import test from 'node:test';
import { createProject, splitDirectScript } from './project';
import { productionInput } from './production';
import { estimateProductionUsage } from './usage-estimate';

test('直接分句给出确定分镜、图片和按镜配音数量，文本请求为零', () => {
  const project = createProject();
  const input = productionInput({ ...project, script: '第一镜。\n还是第一镜！\r\n \t\r\n第二镜。', narrationMode: 'scenes' });
  input.setup.executionMode = 'direct';
  assert.deepEqual(splitDirectScript(input.script).map(scene => scene.text), ['第一镜。\n还是第一镜！', '第二镜。']);
  const estimate = estimateProductionUsage(input);
  assert.deepEqual(estimate.textRequests, { minimum: 0, maximum: 0 });
  assert.deepEqual(estimate.sceneCount, { minimum: 2, maximum: 2 });
  assert.deepEqual(estimate.imageRequests, { minimum: 2, maximum: 2 });
  assert.deepEqual(estimate.speechRequests, { minimum: 2, maximum: 2 });
});

test('直接分句长段不拆开代理对，超过一百镜阻止应用', () => {
  const text = '文'.repeat(179) + '🌅最后一段';
  const scenes = splitDirectScript(text);
  assert.deepEqual(scenes.map(scene => scene.text), ['文'.repeat(179), '🌅最后一段']);
  assert.throws(() => splitDirectScript('画面\n\n'.repeat(101)), /100/);
});

test('原文半自动计划给出文本分段和有界镜头范围', () => {
  const project = createProject();
  const input = productionInput({ ...project, script: '第一镜。第二镜。', narrationMode: 'global' });
  input.setup.executionMode = 'semi_auto'; input.setup.textMode = 'original';
  const estimate = estimateProductionUsage(input);
  assert.equal(estimate.textRequests.minimum, 1);
  assert.equal(estimate.textRequests.maximum, 1);
  assert.equal(estimate.sceneCount.minimum, 1);
  assert.equal(estimate.sceneCount.maximum, 100);
  assert.deepEqual(estimate.speechRequests, { minimum: 0, maximum: 0 });
});

test('改写计划保留已知改写请求，分镜和媒体数量待采用结果确定', () => {
  const project = createProject();
  const input = productionInput({ ...project, script: '第一段。第二段。', narrationMode: 'scenes' });
  input.setup.executionMode = 'auto'; input.setup.textMode = 'rewrite';
  const estimate = estimateProductionUsage(input);
  assert.equal(estimate.textRequests.minimum, 1);
  assert.equal(estimate.textRequests.maximum, null);
  assert.deepEqual(estimate.sceneCount, { minimum: 1, maximum: 100 });
  assert.deepEqual(estimate.imageRequests, { minimum: 1, maximum: 100 });
  assert.deepEqual(estimate.speechRequests, { minimum: 1, maximum: 100 });
});

