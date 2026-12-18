import assert from 'node:assert/strict';
import test from 'node:test';
import { addMarketTemplate, localMarketCatalog, marketItemToPromptTemplate, searchMarketCatalog } from './market';

test('本地创作市场支持关键词和类别筛选，并为空结果提供确定状态', () => {
  assert.equal(localMarketCatalog.length, 5);
  assert.equal(searchMarketCatalog('夜港')[0]?.id, 'local-cinematic-night-port');
  assert.equal(searchMarketCatalog('', '音乐 MV')[0]?.category, '音乐 MV');
  assert.deepEqual(searchMarketCatalog('不存在的条目'), []);
});

test('市场条目可作为独立提示词模板副本加入项目资料', () => {
  const item = localMarketCatalog[0];
  const first = marketItemToPromptTemplate(item);
  const next = addMarketTemplate(undefined, item);
  const second = addMarketTemplate(next, item);
  assert.equal(first.name, item.title);
  assert.equal(next.templates.length, 1);
  assert.equal(second.templates.length, 2);
  assert.notEqual(second.templates[0].id, second.templates[1].id);
  assert.equal(second.characters.length, 0);
});

test('市场添加遵守项目模板数量上限', () => {
  const item = localMarketCatalog[0];
  const templates = Array.from({ length: 30 }, (_, index) => ({ id: crypto.randomUUID(), revision: 1, name: `模板${index}`, prompt: '内容' }));
  assert.throws(() => addMarketTemplate({ characters: [], templates }, item), /最多保存 30 个/);
});
