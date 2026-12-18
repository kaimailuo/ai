import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from './project';
import { projectSrt, compileProjectCaptions } from './captions';
import { importSubtitleText, projectAss } from './subtitle-files';
import { captionSvg, defaultCaptionStyle, layoutCaption } from './caption-style';
import { applyProductionPlan, productionInput, productionOutputSnapshot, productionReviewSnapshot } from './production';

function fixture() {
  const project = createProject(); project.script = '测试字幕与样式。'; project.scenes = [0, 1].map((i) => ({ id: `scene-${i}`, text: `第${i + 1}镜<&`, prompt: '', description: '', imagePath: null, motion: 'still' as const, duration: 1 }));
  return project;
}
test('SRT／普通 ASS 往返保留帧、中文和实体文字，跨镜条目拆分但不改配音稿', () => {
  const project = fixture(); const original = JSON.stringify(project);
  for (const format of ['srt', 'ass'] as const) {
    const content = format === 'srt' ? projectSrt(project) : projectAss(project);
    const imported = importSubtitleText(project, content, format);
    assert.deepEqual(compileProjectCaptions(imported), compileProjectCaptions(project));
  }
  const imported = importSubtitleText(project, '1\n00:00:00,067 --> 00:00:01,100\n跨镜字幕', 'srt');
  assert.deepEqual(compileProjectCaptions(imported), [{ text: '跨镜字幕', startFrame: 2, endFrame: 30 }, { text: '跨镜字幕', startFrame: 30, endFrame: 33 }]);
  assert.equal(JSON.stringify(project), original);
  assert.deepEqual(imported.scenes.map((scene) => scene.text), project.scenes.map((scene) => scene.text));
});
test('字幕文件错误、越界、重叠、条目上限和 ASS 覆盖指令拒绝，不丢弃原编辑', () => {
  const project = fixture();
  for (const value of ['无效字幕', '1\n00:00:00,000 --> 00:00:03,000\n越界', '1\n00:00:00,000 --> 00:00:01,000\n一\n\n2\n00:00:00,500 --> 00:00:01,500\n重叠']) assert.throws(() => importSubtitleText(project, value, 'srt'));
  const ass = projectAss(project);
  assert.throws(() => importSubtitleText(project, ass.replace('第1镜', '{\\pos(0,0)}第1镜'), 'ass'));
  const many = Array.from({ length: 21 }, (_, i) => `${i + 1}\n00:00:00,${String(i * 40).padStart(3, '0')} --> 00:00:00,${String((i + 1) * 40).padStart(3, '0')}\n字`).join('\n\n');
  assert.throws(() => importSubtitleText(project, many, 'srt'));
});
test('字幕样式只输出安全 SVG，超区域拒绝，样式改变使字幕审核和输出依赖失效', () => {
  const style = { ...defaultCaptionStyle, position: 'top' as const, color: '#ff0000', scale: 1.2 };
  const svg = captionSvg('<script>你好', 720, 1280, style);
  assert.ok(svg.includes('fill="#ff0000"')); assert.ok(!svg.includes('<script>')); assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(layoutCaption('字幕', 720, 1280, style).baseline < 250);
  assert.throws(() => captionSvg('长'.repeat(180), 1920, 1080, { ...style, scale: 2, safePercent: 25 }), /安全区域/);
  assert.match(captionSvg('这是秘密', 720, 1280, { ...style, blockedWords: ['秘密'] }), />这是\*\*<\/text>/);
  const project = fixture(); const planned = applyProductionPlan(project, productionInput(project), crypto.randomUUID(), new Date().toISOString());
  const changed = { ...planned, captionStyle: style };
  assert.notEqual(productionReviewSnapshot(planned, 'captions'), productionReviewSnapshot(changed, 'captions'));
  assert.notEqual(productionOutputSnapshot(planned), productionOutputSnapshot(changed));
  assert.equal(productionReviewSnapshot(planned, 'storyboard'), productionReviewSnapshot(changed, 'storyboard'));
});
