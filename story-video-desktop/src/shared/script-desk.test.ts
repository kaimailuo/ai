import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyManuscript, manuscriptDifference, newManuscript, recordManuscriptPlan, restoreManuscript, saveManuscriptVersion, scriptDeskSchema } from './script-desk';
import { createProject, projectSchema } from './project';
import { productionOutputSnapshot } from './production';
import { narrationBody } from './script-desk';
import { changeFolder, foldersFor } from './manuscript-folders';

test('重命名文件夹与子目录保留稿件身份、正文和版本，拒绝目录环和删除非空目录', () => {
  const item = { ...saveManuscriptVersion(newManuscript('海风', '旧稿')), text: '正文', folder: '系列/第一季' };
  const moved = changeFolder([item], ['系列/第二季'], '系列', '归档/晨港');
  const saved = projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), ...moved })));
  assert.deepEqual(saved.scriptDesk, [{ ...item, folder: '归档/晨港/第一季' }]);
  assert.deepEqual(foldersFor(saved.scriptDesk!, saved.manuscriptFolders).sort(), ['归档', '归档/晨港', '归档/晨港/第一季', '归档/晨港/第二季']);
  assert.throws(() => changeFolder([item], [], '系列', '系列/第一季/循环'), /自身/);
  assert.throws(() => changeFolder([item], [], '系列/第一季', ''), /移出/);
  for (const path of ['../上层', 'skills/一', '引用来源/稿', '_目录', 'a//b']) assert.throws(() => changeFolder([], [], '', path));
});

test('口播正文按首个标题分离附属区块，保护短引言与标题开篇稿件', () => {
  const body = '长'.repeat(100);
  const full = body + '\r\n---\r\n\r\n## 置顶评论\r\n请留言\r\n### 标签\r\n天气';
  assert.deepEqual(narrationBody(full), { body, sections: ['置顶评论', '标签'] });
  for (const text of [full.slice(1), full + '附'.repeat(300), '## 开篇\n' + full, body + '\n#话题', body + '\n    ## 缩进']) {
    assert.equal(narrationBody(text).body, text);
  }
  const saved = applyManuscript(newManuscript('初稿', full), '旧文案');
  assert.equal(saved.lastApplied, body); assert.equal(saved.source, full); assert.equal(saved.text, full);
  assert.equal(saved.versions[0].text, '旧文案');
});

test('稿件回退保护未存版本的编辑，写回保留冲突原文，项目回读不影响输出快照', () => {
  const project = createProject(); project.script = '原稿';
  const snapshot = productionOutputSnapshot(project);
  const saved = saveManuscriptVersion({ ...newManuscript('第一集', project.script), text: '版本一' });
  const restored = restoreManuscript({ ...saved, text: '改动' }, saved.versions[0].id);
  assert.equal(restored.text, '版本一');
  const item = applyManuscript(restored, '外部编辑');
  assert.equal(item.source, '原稿');
  assert.deepEqual(item.versions.map(row => row.text), ['版本一', '改动', '外部编辑']);
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify({ ...project, scriptDesk: [item] })));
  assert.deepEqual(reopened.scriptDesk, [item]);
  assert.equal(productionOutputSnapshot(reopened), snapshot);
  assert.throws(() => restoreManuscript(item, '已删除'));
  assert.throws(() => applyManuscript({ ...restored, text: '  ' }, '外部编辑'));
});

test('制作计划只记录实际确认的文案，保留旧文案和稿件，拒绝已变化的稿件', () => {
  const item = newManuscript('稿件', '正文');
  const [saved] = recordManuscriptPlan([item], item, '旧视频文案', '制作设置中的新稿');
  assert.equal(saved.lastApplied, '制作设置中的新稿');
  assert.equal(saved.versions[0].text, '旧视频文案');
  assert.equal(saved.text, '正文');
  assert.equal(item.versions.length, 0);
  assert.throws(() => recordManuscriptPlan([{ ...item, text: '已改变' }], item, '原文', '新文'), /重新选择/);
});

test('历史容量用尽时拒绝覆盖，新建旧项目兼容，差异保留星号与表情', () => {
  let item = newManuscript('原稿', '正文');
  assert.equal(projectSchema.parse(createProject()).scriptDesk, undefined);
  for (let i = 1; i <= 30; i++) item = saveManuscriptVersion(item, String(i));
  assert.throws(() => applyManuscript(item, '冲突稿'), /30 个版本/);
  assert.throws(() => scriptDeskSchema.parse([item, item]), /编号重复/);
  assert.deepEqual(manuscriptDifference('**🌅**', '**🌄**'), { start: 2, before: '🌅', after: '🌄' });
  assert.deepEqual(manuscriptDifference('早安', '早安呀'), { start: 2, before: '', after: '呀' });
});
