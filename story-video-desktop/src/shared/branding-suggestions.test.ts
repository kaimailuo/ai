import assert from 'node:assert/strict';
import test from 'node:test';
import { brandingSuggestionSetSchema, createLocalBrandingSuggestions } from './branding-suggestions';

test('本地标题建议只依据当前标题和文案生成候选', () => {
  const result = createLocalBrandingSuggestions({ title: '夜港来信', script: '第一行故事文案\n第二行。' });
  assert.equal(result.source, 'local-fixed');
  assert.deepEqual(result.basedOn, { title: '夜港来信', script: '第一行故事文案\n第二行。' });
  assert.equal(result.suggestions.length, 3);
  assert.equal(result.suggestions[0]?.subtitle, '第一行故事文案');
  assert.equal(brandingSuggestionSetSchema.safeParse(result).success, true);
});

test('本地标题建议拒绝空标题并保持同一输入的结构稳定', () => {
  assert.throws(() => createLocalBrandingSuggestions({ title: '  ' }), /String must contain at least 1 character/u);
  const first = createLocalBrandingSuggestions({ title: '固定标题' });
  const second = createLocalBrandingSuggestions({ title: '固定标题' });
  assert.deepEqual({ ...first, generatedAt: '' }, { ...second, generatedAt: '' });
});
