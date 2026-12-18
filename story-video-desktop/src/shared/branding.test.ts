import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverLayers, coverSchema, defaultCover } from './branding';

test('可视化封面排版字段兼容旧项目并输出标题、副标题、字幕、声明和图框', () => {
  const old = coverSchema.parse({ title: '旧标题', subtitle: '旧副标题', background: '#111827', color: '#ffffff', font: 'PingFang SC', useSceneImage: false });
  assert.equal(old.titleX, 50); assert.equal(old.frame, 'none'); assert.equal(old.captionEnabled, false); assert.equal(old.titleEnabled, true);
  const value = { ...defaultCover({ title: '标题' }), subtitle: '副标题', captionEnabled: true, disclaimer: '声明', frame: 'rounded' as const, frameColor: '#ff0000', frameWidth: 6, imageX: 42, imageY: 58, imageScale: 1.2, titleX: 32, titleY: 26, subtitleX: 68, subtitleY: 50, captionX: 50, captionY: 72, disclaimerX: 50, disclaimerY: 90 };
  const layers = coverLayers(value, 720, 1280).join('\n');
  assert.match(layers, /标题/); assert.match(layers, /副标题/); assert.match(layers, /示例字幕/); assert.match(layers, /声明/); assert.match(layers, /stroke="#ff0000"/); assert.match(layers, /rx="/);
});

test('标题层显隐同步到封面渲染并兼容旧项目默认显示', () => {
  const value = { ...defaultCover({ title: '标题层' }), titleEnabled: false };
  const layers = coverLayers(value, 720, 1280).join('\n');
  assert.doesNotMatch(layers, /标题层/);
  assert.match(coverLayers({ ...value, titleEnabled: true }, 720, 1280).join('\n'), /标题层/);
});

test('可视化排版位置、图框宽度和颜色遵守边界', () => {
  const parsed = coverSchema.parse({ ...defaultCover({ title: '边界' }), titleX: 0, titleY: 100, frameWidth: 20, frameColor: '#ABCDEF' });
  assert.equal(parsed.titleX, 0); assert.equal(parsed.titleY, 100); assert.equal(parsed.frameWidth, 20);
  assert.throws(() => coverSchema.parse({ ...parsed, titleX: 101 }), /Too big|最大值|greater than|less than or equal/iu);
  assert.throws(() => coverSchema.parse({ ...parsed, frameWidth: 21 }), /Too big|最大值|greater than|less than or equal/iu);
});
