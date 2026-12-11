import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { generationParameters, assertCachedGeneration } from './generation-parameters';
import { RecoveryStore } from './recovery-store';
import { createProject } from '../shared/project';
import type { AISettings } from '../shared/ai';
import { sceneImageInput } from '../shared/visual-library';

const settings: AISettings = { baseUrl: 'http://127.0.0.1:1/v1/', model: 'local-test-only', timeoutSeconds: 60 };
const size = '1024x1024';
test('实际请求参数指纹不含身份／凭据／正文，变更正文、配置或分段导致失配', () => {
  const request = { id: randomUUID(), workspaceId: randomUUID(), kind: 'rewrite' as const, script: '测试正文', category: 'story' as const, instructions: '测试要求' };
  const context = generationParameters('rewrite', request, { ...settings, apiKey: 'test-not-a-real-key' } as AISettings);
  assert.deepEqual(generationParameters('rewrite', { ...request, id: randomUUID(), workspaceId: randomUUID() }, settings), context);
  for (const forbidden of ['test-not-a-real-key', '测试正文', '测试要求', settings.baseUrl, settings.model, request.id, request.workspaceId]) assert.equal(JSON.stringify(context).includes(forbidden), false);
  assert.notEqual(generationParameters('rewrite', { ...request, script: '变化' }, settings).requestSha256, context.requestSha256);
  assert.notEqual(generationParameters('rewrite', { ...request, segment: { index: 1, total: 2 } }, settings).requestSha256, context.requestSha256);
  assert.equal(generationParameters('rewrite', request, { ...settings, baseUrl: 'http://127.0.0.1:1/v1' }).settingsSha256, context.settingsSha256);
  assert.throws(() => generationParameters('review', request, settings), /类型/);
});

test('图片缓存按逐镜实际组合提示／角色版本、尺寸与配置匹配，明确跨目标不靠同名', () => {
  const project = createProject(); const scene = project.scenes[0]; scene.prompt = '人物在窗边';
  const card = { id: randomUUID(), revision: 1, name: '角色', description: '蓝衣', tags: [], referencePaths: [] };
  project.visualLibrary = { characters: [card], templates: [] }; scene.characterIds = [card.id];
  const request = { id: randomUUID(), size, scenes: [{ sceneId: scene.id, ...sceneImageInput(project, scene) }] };
  const context = generationParameters('image', request, settings);
  assertCachedGeneration(context, 'image', scene.id, project, scene.id, size, settings);
  const newTarget = structuredClone(project); newTarget.scenes[0].id = 'new-target';
  assertCachedGeneration(context, 'image', scene.id, newTarget, 'new-target', size, settings);
  assert.throws(() => assertCachedGeneration(context, 'image', 'different-original', project, scene.id, size, settings), /改变/);
  for (const altered of [{ ...settings, model: 'other' }, { ...settings, timeoutSeconds: 61 }, { ...settings, baseUrl: 'http://127.0.0.1:2/v1' }]) assert.throws(() => assertCachedGeneration(context, 'image', scene.id, project, scene.id, size, altered), /改变/);
  assert.throws(() => assertCachedGeneration(context, 'image', scene.id, project, scene.id, '1536x1024', settings), /改变/);
  card.revision++; assert.throws(() => assertCachedGeneration(context, 'image', scene.id, project, scene.id, size, settings), /改变/);
  assert.throws(() => assertCachedGeneration(undefined, 'image', scene.id, project, scene.id, size, settings), /旧任务/);
});

test('配音缓存严格核对稿件／音色／语速，不改项目，不把文件存在当作匹配', () => {
  const project = createProject(); project.speechOptions = { voice: 'test-tone', speed: 1 }; const scene = project.scenes[0];
  const context = generationParameters('speech', { id: randomUUID(), voice: 'test-tone', speed: 1, scenes: [{ sceneId: scene.id, text: scene.text }] }, settings);
  const original = structuredClone(project);
  assertCachedGeneration(context, 'speech', scene.id, project, scene.id, size, settings); assert.deepEqual(project, original);
  for (const change of [(p: typeof project) => { p.scenes[0].text += '变化'; }, (p: typeof project) => { p.speechOptions!.speed = 1.1; }, (p: typeof project) => { p.speechOptions!.voice = 'other'; }]) {
    const altered = structuredClone(project); change(altered); assert.throws(() => assertCachedGeneration(context, 'speech', scene.id, altered, scene.id, size, settings), /改变/);
  }
});

test('跨存储实例保存参数与产物，匹配后仍核验真实图片及哈希，禁止覆盖已登记参数', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/generation-parameters-'));
  try {
    const project = createProject(); const scene = project.scenes[0]; scene.prompt = '测试';
    const store = new RecoveryStore(directory); const id = await store.begin('image', 1, randomUUID(), undefined, randomUUID());
    const context = generationParameters('image', { id: randomUUID(), size, scenes: [{ sceneId: scene.id, prompt: scene.prompt }] }, settings);
    await store.setParameters(id, context); await assert.rejects(store.setParameters(id, context), /一次/);
    const file = path.join(directory, 'image.png'); await sharp({ create: { width: 16, height: 16, channels: 3, background: '#336699' } }).png().toFile(file);
    await store.item(id, { kind: 'image', path: file, sceneId: scene.id }); await store.finish(id, 'done');
    const reopened = new RecoveryStore(directory); const saved = await reopened.parameters(id); assert.deepEqual(saved.parameters, context);
    assertCachedGeneration(saved.parameters, 'image', scene.id, project, scene.id, size, settings);
    const artifact = saved.artifacts[0]; assert.equal((await reopened.prepareArtifact(id, artifact.id, scene)).kind, 'image');
    const bytes = await readFile(file); bytes[bytes.length - 1] ^= 1; await writeFile(file, bytes);
    assert.equal((await reopened.checkArtifact(id, artifact.id)).valid, false); await assert.rejects(reopened.prepareArtifact(id, artifact.id, scene));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
