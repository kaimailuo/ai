import assert from 'node:assert/strict';
import test from 'node:test';
import { imageBatchScope } from './images';
import { createProject, selectSceneImage, type ImportedImage, type Scene } from './project';
import { arrangeSceneImages, assignImportedImagesToScenes, fillNumberedImages, matchNumberedImages } from './image-import';

const image = (path: string): ImportedImage => ({ path, preview: `data:${path}` });
const scene = (id: string, imagePath: string | null = null): Scene => ({
  id, text: id, prompt: '', description: '', imagePath, duration: 5, motion: 'zoom',
});

test('交换仅转移图片和构图，原镜保留配音和画面历史，复制不改变生成图来源', () => {
  const createdAt = new Date().toISOString();
  const a = selectSceneImage(scene('甲'), { id: crypto.randomUUID(), path: '/a.png', prompt: '天空', source: 'generated', model: '本机', createdAt });
  a.imageCrop = { zoom: 2, x: 0.25, y: 1 };
  a.speech = { id: crypto.randomUUID(), path: '/a.wav', text: '甲', model: '本机', voice: '甲', speed: 1, duration: 3, createdAt };
  const b = { ...scene('乙', '/b.png'), duration: 2, prompt: '山川' };
  const [left, right] = arrangeSceneImages([a, b], '甲', '乙', 'swap');
  assert.deepEqual([left.imagePath, right.imagePath], [b.imagePath, a.imagePath]);
  assert.deepEqual(left.speech, a.speech);
  assert.deepEqual([right.text, right.prompt, right.duration, right.speech], ['乙', '山川', 2, undefined]);
  assert.deepEqual(right.imageCrop, a.imageCrop);
  assert.equal(left.imageCrop, undefined);
  assert.deepEqual(selectSceneImage(left, left.imageVersions![0]).imageCrop, a.imageCrop);
  const [original, copied] = arrangeSceneImages([a, b], '甲', '乙', 'copy');
  assert.equal(original, a);
  assert.deepEqual(copied.imageVersions?.at(-1), a.imageVersions?.at(-1));
  assert.throws(() => arrangeSceneImages([a, scene('空')], '甲', '空', 'swap'));
  assert.throws(() => arrangeSceneImages([a, { ...b, video: { path: '视频.mp4', start: 0, volume: 0, speed: 1 } }], '甲', '乙', 'copy'));
});

test('外部出图按全片编号分批补缺，错序、歧义和已有画面不串镜', () => {
  const scenes = [scene('甲'), scene('乙', '/原图.png'), scene('丙'), scene('丁'), scene('戊')];
  scenes[3].video = { path: '/丁.mov', start: 0, volume: 0, speed: 1 };
  const images = ['/甲/scene-005.webp', '/乙/3.jpg', '/甲/分镜3.png', '/1.png', '/2.png', '/04.png', '/6.png', '/版本2.png'].map(image);
  const result = matchNumberedImages(scenes, images);
  assert.deepEqual(result.matches.map(row => row.number), [1, 5]);
  assert.equal(result.skipped.length, 6);
  const next = fillNumberedImages(scenes, images);
  assert.deepEqual(next.map(row => row.imagePath), ['/1.png', '/原图.png', null, null, '/甲/scene-005.webp']);
  assert.equal(next[3], scenes[3]);
  assert.equal(next[0].imageVersions?.[0].source, 'imported');
  const final = fillNumberedImages(next, [image('分镜003.PNG'), image('001.jpeg')]);
  assert.equal(final[0], next[0]);
  assert.equal(final[2].imagePath, '分镜003.PNG');
  assert.equal(scenes[0].imagePath, null);
});

test('一图一镜按顺序覆盖并在列表末尾追加分镜', () => {
  const result = assignImportedImagesToScenes(
    [scene('a', '/old-a.png'), scene('b')],
    [image('/one.png'), image('/two.png'), image('/three.png')],
    0,
    'one-to-one',
    'still',
  );
  assert.equal(result.assignedCount, 3);
  assert.equal(result.createdCount, 1);
  assert.deepEqual(result.scenes.map((item) => item.imagePath), ['/one.png', '/two.png', '/three.png']);
  assert.equal(result.scenes[2].motion, 'still');
  assert.equal(result.scenes[0].text, 'a');
  assert.equal(result.scenes[0].video, undefined);
});

test('循环铺图填满现有分镜且不追加', () => {
  const result = assignImportedImagesToScenes(
    [scene('a'), scene('b'), scene('c'), scene('d')],
    [image('/one.png'), image('/two.png')],
    1,
    'loop',
    'zoom',
  );
  assert.equal(result.assignedCount, 3);
  assert.equal(result.createdCount, 0);
  assert.deepEqual(result.scenes.map((item) => item.imagePath), [null, '/one.png', '/two.png', '/one.png']);
});

test('达到一百个分镜时一图一镜停止追加并保留已有内容', () => {
  const project = createProject();
  const scenes = Array.from({ length: 100 }, (_, index) => scene(String(index)));
  const result = assignImportedImagesToScenes(scenes, [image('/one.png'), image('/two.png')], 99, 'one-to-one', project.scenes[0].motion);
  assert.equal(result.assignedCount, 1);
  assert.equal(result.createdCount, 0);
  assert.equal(result.scenes.length, 100);
  assert.equal(result.scenes[99].imagePath, '/one.png');
});

test('缺图、全部和勾选生图一致跳过视频，停用视频后按现有静图判断', () => {
  const video = { path: '/本地.mp4', start: 0, volume: 0, speed: 1 };
  const scenes = [scene('静图', '/图片.png'), { ...scene('视频'), video }, scene('缺图'), { ...scene('有备用图', '/之前.png'), video }];
  const batch = imageBatchScope(scenes, ['视频', '有备用图', '静图']);
  assert.deepEqual(batch.stills.map(item => item.id), ['静图', '缺图']);
  assert.deepEqual(batch.missing.map(item => item.id), ['缺图']);
  assert.deepEqual(batch.selected.map(item => item.id), ['静图']);
  const resumed = imageBatchScope(scenes.map(item => ({ ...item, video: undefined })), []);
  assert.deepEqual(resumed.missing.map(item => item.id), ['视频', '缺图']);
});
