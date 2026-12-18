import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, projectSchema } from './project';
import { defaultPublishMeta, parsePublishTopics, publishMetaSchema, publishTopicsText } from './publish-meta';

test('发布辅助元数据按本地字段保存并可重开', () => {
  const project = createProject();
  project.publishMeta = publishMetaSchema.parse({ description: '用于发布平台的简介', topics: parsePublishTopics('故事、成长,故事'), seedComment: '你会如何选择？' });
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.publishMeta, { description: '用于发布平台的简介', topics: ['故事', '成长'], seedComment: '你会如何选择？' });
  assert.equal(publishTopicsText(reopened.publishMeta!.topics), '故事、成长');
});

test('旧项目没有发布辅助元数据时保持兼容', () => {
  const legacy = { ...createProject() };
  delete (legacy as Partial<typeof legacy>).publishMeta;
  const parsed = projectSchema.parse(legacy);
  assert.equal(parsed.publishMeta, undefined);
  assert.deepEqual(defaultPublishMeta, { description: '', topics: [], seedComment: '' });
});
