import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generatePromptTemplateAssistantCandidate, validatePromptTemplateAssistantCandidate } from './prompt-template-assistant';

test('提示词模板助手生成可校验的本机固定候选', () => {
  const candidate = generatePromptTemplateAssistantCandidate('晨港夜景，蓝绿色电影光，保留主角围巾');
  assert.equal(candidate.source, 'local-fixed');
  assert.equal(candidate.attempt, 0);
  assert.match(candidate.name, /晨港夜景/);
  assert.match(candidate.prompt, /主角围巾/);
  assert.deepEqual(validatePromptTemplateAssistantCandidate(candidate), { name: candidate.name, prompt: candidate.prompt });
});

test('提示词模板助手最多支持一次明确重试且不保存项目', () => {
  const first = generatePromptTemplateAssistantCandidate({ instruction: '复古纸张质感', attempt: 0 });
  const retry = generatePromptTemplateAssistantCandidate({ instruction: '复古纸张质感', attempt: 1 });
  assert.equal(retry.attempt, 1);
  assert.notEqual(retry.name, first.name);
  assert.match(retry.prompt, /本地重试补充/);
  assert.throws(() => generatePromptTemplateAssistantCandidate({ instruction: '再次尝试', attempt: 2 }), /Too big|Number must be less than or equal to 1/);
});

test('提示词模板助手拒绝空输入和超长候选', () => {
  assert.throws(() => generatePromptTemplateAssistantCandidate('   '), /请先描述想要的模板/);
  assert.throws(() => generatePromptTemplateAssistantCandidate('a'.repeat(1201)), /Too big|1200/);
});
