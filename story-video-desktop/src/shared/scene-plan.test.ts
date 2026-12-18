import assert from 'node:assert/strict';
import test from 'node:test';
import { createProject, projectSchema } from './project';
import { deleteNumberedScene, insertNumberedScene, mergeSentences, sentenceFile } from './scene-plan';
import { overwriteScenePrompts, parseScenePlanText, previewScenePrompts, scenePlanFromProject, scenePlanPromptMatchMode, scenePlanPromptMismatches, scenePlanScript, scenesFromPlan } from './scene-plan';

test('删除最后一镜后保存重开，补回同样文案也不接收已删除镜头的旧提示词', () => {
  const project = createProject();
  const old = [1, 2, 3].map(id => ({ id, cap: '同一句', desc_prompt: '原画面' + id }));
  project.scenes = scenesFromPlan(old);
  const reopened = projectSchema.parse({ ...project, ...deleteNumberedScene(project, 2) });
  const next = insertNumberedScene(reopened, { ...reopened.scenes[0], id: crypto.randomUUID() }, 1);
  assert.deepEqual(sentenceFile(next).map(item => item.id), [1, 4, 2]);
  assert.throws(() => overwriteScenePrompts(next, old), /编号不同/);
});

test('分句数组按数值编号合并，保留媒体，按镜只改提示词时忽略文案', () => {
  const project = createProject();
  const file = [{ id: 19, cap: '第一镜', desc_prompt: '港口' }, { id: 7, cap: '第二镜', desc_prompt: '船' }];
  const scenes = scenesFromPlan(file);
  scenes[0].imagePath = '/private/原图.jpg';
  const next = [{ ...file[1], desc_prompt: '帆船' }, { ...file[0], cap: '日出', desc_prompt: '晨港' }];
  const merged = mergeSentences(scenes, next);
  assert.deepEqual(merged[0], { ...scenes[0], text: '日出', prompt: '晨港' });
  const saved = projectSchema.parse({ ...project, scenes: merged.reverse() });
  assert.deepEqual(sentenceFile(saved.scenes), next);
  const prompts = overwriteScenePrompts(scenes, next, new Set([scenes[0].id]));
  assert.deepEqual(prompts, [{ ...scenes[0], prompt: '晨港' }, scenes[1]]);
  const mismatch = [{ ...next[0], id: 5 }, next[1]];
  assert.throws(() => overwriteScenePrompts(scenes, mismatch), /编号不同/);
  assert.throws(() => mergeSentences(scenes, mismatch), /编号不同/);
  assert.equal(scenesFromPlan(mismatch)[0].imagePath, null);
});

test('分句数组拒绝空字段、重复编号、过长和非法编号，忽略外部路径', () => {
  const item = { id: 1, cap: '片段', desc_prompt: '画面' };
  for (const patch of [{ cap: ' ' }, { desc_prompt: '' }, { id: '1' }, { cap: '长'.repeat(181) }]) {
    assert.throws(() => parseScenePlanText(JSON.stringify([{ ...item, ...patch }])));
  }
  assert.throws(() => parseScenePlanText(JSON.stringify([item, item])), /不能重复/);
  assert.deepEqual(parseScenePlanText(JSON.stringify([{ ...item, imagePath: '/private/a' }])), [item]);
});

test('分镜协作 JSON 导出只包含协作字段并可往返校验', () => {
  const project = createProject();
  project.script = '第一句\n第二句';
  project.scenes = [
    { ...project.scenes[0], id: 'scene-a', text: '第一句', prompt: '夜港', imagePath: '/private/image.png', speaker: 'host' },
    { ...project.scenes[0], id: 'scene-b', text: '第二句', prompt: '晨桥', imagePath: null, speaker: 'guest' },
  ];
  const plan = scenePlanFromProject(project);
  assert.deepEqual(Object.keys(plan.scenes[0]).sort(), ['description', 'duration', 'id', 'motion', 'prompt', 'speaker', 'text']);
  const reopened = parseScenePlanText(JSON.stringify(plan));
  assert.ok(!Array.isArray(reopened));
  assert.equal(reopened.scenes.length, 2);
  assert.equal(reopened.scenes[0].prompt, '夜港');
  assert.equal('imagePath' in reopened.scenes[0], false);
});

test('分镜协作 JSON 替换生成新身份并覆盖提示词保留当前分镜', () => {
  const project = createProject();
  project.scenes = [
    { ...project.scenes[0], id: 'old-a', text: '旧一', prompt: '旧提示', imagePath: '/tmp/a.png' },
    { ...project.scenes[0], id: 'old-b', text: '旧二', prompt: '旧提示二', imagePath: null },
  ];
  const plan = parseScenePlanText(JSON.stringify({ format: 'yingxu-scene-plan', version: 1, title: '协作', script: '', scenes: [
    { id: 'incoming-a', text: '新一', prompt: '新提示', description: '', duration: 3, motion: 'still' },
    { id: 'incoming-b', text: '新二', prompt: '新提示二', description: '', duration: 4, motion: 'zoom' },
  ] }));
  const replaced = scenesFromPlan(plan);
  assert.equal(replaced.length, 2);
  assert.notEqual(replaced[0].id, 'incoming-a');
  assert.equal(replaced[0].imagePath, null);
  const prompts = overwriteScenePrompts(project.scenes, plan);
  assert.equal(prompts[0].id, 'old-a');
  assert.equal(prompts[0].imagePath, '/tmp/a.png');
  assert.equal(prompts[0].prompt, '新提示');
  assert.deepEqual(scenePlanPromptMismatches(project.scenes, plan), [0, 1]);
  assert.equal(scenePlanScript(plan), '新一\n新二');
});

test('同文字分镜按编号选择部分变更，混合编号的顺序回退提示潜在错配', () => {
  const project = createProject();
  const scenes = ['甲', '乙', '丙'].map(id => ({ ...project.scenes[0], id, prompt: '旧' + id, imagePath: '/' + id + '.png' }));
  const plan = scenePlanFromProject({ ...project, scenes });
  plan.scenes.reverse();
  plan.scenes[0].prompt = '新丙'; plan.scenes[1].prompt = ''; delete plan.scenes[2].prompt;
  const result = overwriteScenePrompts(scenes, plan, new Set(['丙']));
  assert.deepEqual(result.map(item => item.prompt), ['旧甲', '旧乙', '新丙']);
  assert.equal(result[1], scenes[1]); assert.equal(result[2].imagePath, '/丙.png');
  delete plan.scenes[2].id;
  const preview = previewScenePrompts(scenes, plan);
  assert.equal(preview.mode, 'index');
  assert.deepEqual(preview.rows.map(item => item.idMismatch), [true, false, true]);
  assert.deepEqual(overwriteScenePrompts(scenes, plan, new Set()), scenes);
});

test('分镜协作 JSON 拒绝重复编号和不一致提示词覆盖数量', () => {
  assert.throws(() => parseScenePlanText(JSON.stringify({ format: 'yingxu-scene-plan', version: 1, title: '坏文件', scenes: [
    { id: 'same', text: '', prompt: '', description: '', duration: 5, motion: 'zoom' },
    { id: 'same', text: '', prompt: '', description: '', duration: 5, motion: 'zoom' },
  ] })), /不能重复/);
  const project = createProject();
  const plan = scenePlanFromProject(project);
  assert.throws(() => overwriteScenePrompts([...project.scenes, { ...project.scenes[0], id: 'extra' }], plan), /数量一致/);
});

test('分镜协作 JSON 提示词覆盖按共同编号匹配，重排文件不会错配；编号不一致回退当前顺序', () => {
  const project = createProject();
  project.scenes = [
    { ...project.scenes[0], id: 'scene-a', text: '甲', prompt: '旧甲' },
    { ...project.scenes[0], id: 'scene-b', text: '乙', prompt: '旧乙' },
  ];
  const reordered = parseScenePlanText(JSON.stringify({ format: 'yingxu-scene-plan', version: 1, title: '重排', script: '', scenes: [
    { id: 'scene-b', text: '乙', prompt: '新乙', description: '', duration: 5, motion: 'zoom' },
    { id: 'scene-a', text: '甲', prompt: '新甲', description: '', duration: 5, motion: 'zoom' },
  ] }));
  assert.equal(scenePlanPromptMatchMode(project.scenes, reordered), 'id');
  assert.deepEqual(overwriteScenePrompts(project.scenes, reordered).map((scene) => scene.prompt), ['新甲', '新乙']);
  assert.deepEqual(scenePlanPromptMismatches(project.scenes, reordered), []);

  const legacy = parseScenePlanText(JSON.stringify({ format: 'yingxu-scene-plan', version: 1, title: '旧文件', script: '', scenes: [
    { text: '乙', prompt: '按顺序一', description: '', duration: 5, motion: 'zoom' },
    { text: '甲', prompt: '按顺序二', description: '', duration: 5, motion: 'zoom' },
  ] }));
  assert.equal(scenePlanPromptMatchMode(project.scenes, legacy), 'index');
  assert.deepEqual(overwriteScenePrompts(project.scenes, legacy).map((scene) => scene.prompt), ['按顺序一', '按顺序二']);
});
