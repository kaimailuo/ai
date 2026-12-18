import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryExamples, categoryKeys, categoryLabels, categorySchema } from './categories';
import { createProject, projectSchema } from './project';

test('源应用八个赛道和旧三类均可作为项目类别保存', () => {
  assert.equal(categoryKeys.length, 11);
  for (const category of categoryKeys) {
    assert.equal(categorySchema.parse(category), category);
    assert.ok(categoryLabels[category]);
    assert.ok(categoryExamples[category].trim());
    assert.equal(projectSchema.parse({ ...createProject(), category }).category, category);
  }
});
