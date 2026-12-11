import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, projectSchema, selectSceneImage } from './project';
import { appendVisualLibrary, sceneImageInput, sceneImageMatches, visualLibrarySchema } from './visual-library';
import { libraryFixture } from '../../scripts/helpers/visual-library-fixture';
import { applyProductionPlan, applyProductionReview, productionInput, productionReviewProblems, productionReviewSnapshot, productionReviewState } from './production';

test('旧项目提示词保持，角色与模板显式组合且版本变化使候选过期，参考图路径不进入提示词', () => {
  const project = createProject(); const scene = project.scenes[0]; scene.prompt = '  窗前读信  ';
  assert.deepEqual(sceneImageInput(project, scene), { prompt: '窗前读信' });
  project.visualLibrary = libraryFixture();
  scene.characterIds = [project.visualLibrary.characters[0].id]; scene.promptTemplateId = project.visualLibrary.templates[0].id;
  const input = sceneImageInput(project, scene);
  assert.equal(input.prompt, '画风要求：柔和水彩，保持简洁\n\n角色「小林」：短发，蓝色外套\n\n窗前读信');
  assert.ok(!JSON.stringify(input).includes('/local/')); assert.ok(sceneImageMatches(project, scene, input));
  project.visualLibrary.characters[0].revision++;
  assert.equal(sceneImageMatches(project, scene, input), false, '文字相同但角色版本变化仍过期');
  scene.characterIds = [crypto.randomUUID()];
  assert.throws(() => sceneImageInput(project, scene), /不存在/);
});
test('超长组合、重复角色、缺模板和库超量拒绝，导入副本不覆盖身份或选择', () => {
  const project = createProject(); const library = libraryFixture(); project.visualLibrary = library;
  const scene = project.scenes[0]; scene.characterIds = [library.characters[0].id]; scene.promptTemplateId = library.templates[0].id;
  scene.prompt = '长'.repeat(2000); assert.throws(() => sceneImageInput(project, scene), /2000/);
  scene.prompt = '窗'; scene.characterIds.push(scene.characterIds[0]); assert.throws(() => sceneImageInput(project, scene), /不同角色/);
  scene.characterIds = []; scene.promptTemplateId = crypto.randomUUID(); assert.throws(() => sceneImageInput(project, scene), /模板不存在/);
  const before = JSON.stringify(library); const merged = appendVisualLibrary(library, library);
  assert.equal(JSON.stringify(library), before); assert.equal(merged.characters.length, 2);
  assert.notEqual(merged.characters[1].id, library.characters[0].id); assert.equal(merged.templates[1].revision, 1);
  assert.throws(() => visualLibrarySchema.parse({ ...library, characters: [library.characters[0], library.characters[0]] }));
  assert.throws(() => appendVisualLibrary({ characters: Array.from({ length: 30 }, () => ({ ...library.characters[0], id: crypto.randomUUID() })), templates: [] }, library));
});
test('组合提示词与版本随项目保存重开，角色编辑使审核过期，重审也不放行旧生成图', () => {
  let project = createProject(); project.script = '测试角色。'; project.visualLibrary = libraryFixture();
  project.scenes[0].prompt = '窗前读信'; project.scenes[0].characterIds = [project.visualLibrary.characters[0].id];
  const input = sceneImageInput(project, project.scenes[0]);
  project.scenes[0] = selectSceneImage(project.scenes[0], { id: crypto.randomUUID(), path: '/local/out.png', source: 'generated', model: 'mock', createdAt: new Date().toISOString(), ...input });
  project = applyProductionPlan(project, productionInput(project), crypto.randomUUID(), new Date().toISOString());
  const approve = () => { project = applyProductionReview(project, 'storyboard', { id: crypto.randomUUID(), approvedAt: new Date().toISOString(), snapshot: productionReviewSnapshot(project, 'storyboard') }); };
  approve(); assert.deepEqual(productionReviewProblems(project, 'images'), []);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.ok(sceneImageMatches(reopened, reopened.scenes[0], reopened.scenes[0].imageVersions![0]));
  project.visualLibrary!.characters[0].description = '长发，红色外套'; project.visualLibrary!.characters[0].revision++;
  assert.equal(productionReviewState(project, 'storyboard'), 'stale'); approve();
  assert.match(productionReviewProblems(project, 'images').join(), /提示词过期/);
});
