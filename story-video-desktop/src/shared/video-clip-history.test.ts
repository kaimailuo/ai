import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, projectSchema, selectSceneVideo, videoPreviewKey } from './project';
import { assignImportedImagesToScenes } from './image-import';

function clip(path: string, speed = 1) {
  return { path, start: 0.25, volume: 0.5, speed, fadeIn: 0.1, fadeOut: 0.2 };
}

test('导入新视频时保留最近三份历史并可恢复', () => {
  const project = createProject();
  let scene = project.scenes[0];
  scene = selectSceneVideo(scene, clip('/media/one.mp4'), '2026-12-14T00:00:00.000Z');
  scene = selectSceneVideo(scene, clip('/media/two.mp4', 2), '2026-12-14T00:01:00.000Z');
  scene = selectSceneVideo(scene, clip('/media/three.mp4', 0.5), '2026-12-14T00:02:00.000Z');
  scene = selectSceneVideo(scene, clip('/media/four.mp4', 1.5), '2026-12-14T00:03:00.000Z');
  assert.equal(scene.video?.path, '/media/four.mp4');
  assert.deepEqual(scene.videoVersions?.map((entry) => entry.path), ['/media/one.mp4', '/media/two.mp4', '/media/three.mp4']);
  assert.equal(scene.videoVersions?.length, 3);
  const restored = selectSceneVideo(scene, scene.videoVersions![0], '2026-12-14T00:04:00.000Z');
  assert.equal(restored.video?.path, '/media/one.mp4');
  assert.deepEqual(restored.videoVersions?.map((entry) => entry.path), ['/media/two.mp4', '/media/three.mp4', '/media/four.mp4']);
  assert.deepEqual(projectSchema.parse({ ...project, scenes: [restored] }).scenes[0].videoVersions?.map((entry) => entry.path), ['/media/two.mp4', '/media/three.mp4', '/media/four.mp4']);
});

test('旧项目没有视频历史时保持兼容', () => {
  const project = createProject();
  const parsed = projectSchema.parse(project);
  assert.equal(parsed.scenes[0].videoVersions, undefined);
});

test('同一文件恢复不同裁切起点时，旧缩略图仍可按原片段取回', () => {
  const first = { ...clip('/media/source.mp4'), start: 0 };
  const second = { ...first, start: 2 };
  const scene = selectSceneVideo(selectSceneVideo(createProject().scenes[0], first), second);
  const previews = { [first.path]: '首帧', [videoPreviewKey(second)]: '两秒' };
  const restored = selectSceneVideo(scene, scene.videoVersions![0]);
  assert.equal(previews[videoPreviewKey(scene.video!)], '两秒');
  assert.equal(previews[videoPreviewKey(restored.video!)], '首帧');
});

test('循环铺图后保存重开，逐镜恢复原视频的裁切、变速及源音设置', () => {
  const project = createProject();
  const original = [clip('/media/a.mp4', 0.5), clip('/media/b.mp4', 2)];
  const scenes = original.map((video) => ({ ...project.scenes[0], id: crypto.randomUUID(), video }));
  const image = { path: '/media/still.png', preview: '缩略图' };
  project.scenes = assignImportedImagesToScenes(scenes, [image], 0, 'loop', 'zoom').scenes;
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  for (const [index, scene] of reopened.scenes.entries()) {
    assert.equal(scene.video, undefined);
    assert.equal(scene.videoVersions?.length, 1);
    const restored = selectSceneVideo(scene, scene.videoVersions![0]);
    assert.deepEqual(restored.video, original[index]);
    assert.equal(restored.imagePath, image.path);
    assert.equal(restored.videoVersions, undefined);
  }
});

test('移除视频后保留最近三份不同配置，当前配置与旧历史相同时只保留最新一份', () => {
  let scene = createProject().scenes[0];
  for (const speed of [0.5, 1, 1.5, 2]) scene = selectSceneVideo(scene, clip('/media/a.mp4', speed));
  const removed = selectSceneVideo(scene, undefined);
  assert.deepEqual(removed.videoVersions?.map((entry) => entry.speed), [1, 1.5, 2]);
  const edited = { ...scene, video: clip('/media/a.mp4', 1) };
  const deduplicated = selectSceneVideo(edited, undefined);
  assert.deepEqual(deduplicated.videoVersions?.map((entry) => entry.speed), [0.5, 1.5, 1]);
});
