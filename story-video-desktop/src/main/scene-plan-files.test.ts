import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createProject } from '../shared/project';
import { overwriteScenePrompts, previewScenePrompts, scenePlanFromProject } from '../shared/scene-plan';
import { readScenePlan, writeScenePlan } from './scene-plan-files';

test('分句数组允许导出待填写模板，回读须完整，禁止覆盖源文件及跨格式覆盖', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-sentences-'));
  try {
    const file = path.join(directory, '提示词.json');
    const item = { id: 1, cap: '分句', desc_prompt: '' };
    await writeScenePlan(file, [item]);
    await assert.rejects(readScenePlan(file), /补齐/);
    item.desc_prompt = '海岸';
    const original = JSON.stringify([{ ...item, use_reference: true }]);
    await writeFile(file, original);
    assert.deepEqual(await readScenePlan(file), [item]);
    await assert.rejects(writeScenePlan(file, [item]), /另选/);
    await assert.rejects(writeScenePlan(file, scenePlanFromProject(createProject())), /另选/);
    assert.equal(await readFile(file, 'utf8'), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('分镜协作 JSON 文件原子写入并安全回读', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-scene-plan-'));
  try {
    const file = path.join(directory, '协作.json');
    const plan = scenePlanFromProject(createProject());
    assert.equal(await writeScenePlan(file, plan), file);
    await writeScenePlan(file, plan);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).format, 'yingxu-scene-plan');
    assert.deepEqual(await readScenePlan(file), JSON.parse(JSON.stringify(plan)));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('协作文件重排后区分缺省与清空，预览和实际覆盖逐镜一致', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-scene-prompts-'));
  try {
    const file = path.join(directory, '部分提示词.json');
    const project = createProject();
    project.scenes = ['甲', '乙', '丙'].map(id => ({ ...project.scenes[0], id, text: id, prompt: '原' + id }));
    const plan = scenePlanFromProject(project);
    delete plan.scenes[0].prompt;
    plan.scenes[1].prompt = '';
    plan.scenes[2].prompt = '新丙';
    plan.scenes.reverse();
    await writeScenePlan(file, plan);
    const imported = await readScenePlan(file);
    const preview = previewScenePrompts(project.scenes, imported);
    assert.equal(preview.mode, 'id');
    assert.deepEqual(preview.rows.map(row => row.changed), [false, true, true]);
    const result = overwriteScenePrompts(project.scenes, imported);
    assert.deepEqual(result.map(scene => scene.prompt), ['原甲', '', '新丙']);
    assert.deepEqual(preview.rows.map(row => row.prompt), result.map(scene => scene.prompt));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('分镜协作 JSON 文件拒绝篡改中的文件和错误扩展名', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-scene-plan-'));
  try {
    const file = path.join(directory, '协作.json');
    const plan = scenePlanFromProject(createProject());
    await writeScenePlan(file, plan);
    await writeFile(file, '{"format":"yingxu-scene-plan",', 'utf8');
    await assert.rejects(() => readScenePlan(file), /有效的 UTF-8 JSON/);
    await assert.rejects(() => writeScenePlan(path.join(directory, '协作.txt'), plan), /JSON 文件/);
    const original = JSON.stringify(createProject());
    await writeFile(file, original);
    await assert.rejects(writeScenePlan(file, plan), /避免覆盖项目/);
    assert.equal(await readFile(file, 'utf8'), original);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
