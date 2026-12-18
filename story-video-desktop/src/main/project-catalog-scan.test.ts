import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createProject } from '../shared/project';
import { scanProjectDirectory } from './project-catalog-scan';

test('只读递归发现未登记项目、标记已登记并跳过无效 JSON 与符号链接目录', async () => {
  const root = await mkdtemp(path.resolve('artifacts/catalog-scan-unit-'));
  try {
    const nested = path.join(root, '历史', '批次一'); await mkdir(nested, { recursive: true });
    const valid = path.join(root, '旧项目.json'); const registered = path.join(nested, '已登记.json');
    await writeFile(valid, JSON.stringify(createProject())); await writeFile(registered, JSON.stringify({ ...createProject(), title: '已登记项目' }));
    await writeFile(path.join(root, '损坏.json'), '{'); await writeFile(path.join(root, '说明.txt'), '忽略');
    const external = await mkdtemp(path.resolve('artifacts/catalog-scan-external-')); await writeFile(path.join(external, '外部.json'), JSON.stringify(createProject()));
    await symlink(external, path.join(root, '链接目录'));
    const registeredPath = await realpath(registered);
    const result = await scanProjectDirectory(root, [{ id: '00000000-0000-4000-8000-000000000001', path: registeredPath, title: '已登记项目', category: 'story', lastUsedAt: new Date().toISOString(), archived: false }]);
    assert.equal(result.entries.find((entry) => entry.path === valid)?.status, 'unregistered');
    assert.equal(result.entries.find((entry) => entry.path === registeredPath)?.status, 'registered');
    assert.equal(result.entries.some((entry) => entry.path.includes('外部.json')), false);
    assert.equal(result.entries.find((entry) => entry.path.endsWith('损坏.json'))?.status, 'invalid');
    await rm(external, { recursive: true, force: true });
  } finally { await rm(root, { recursive: true, force: true }); }
});
