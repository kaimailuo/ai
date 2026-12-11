import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ProjectCatalog } from './project-catalog';

async function fixture(run: (directory: string, catalog: ProjectCatalog) => Promise<void>) {
  const directory = await mkdtemp(path.resolve('artifacts/catalog-unit-'));
  try { await run(directory, new ProjectCatalog(directory)); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('最近项目规范路径去重、更新名称、归档重开保持、串行登记和独立实例持久化', async () => {
  await fixture(async (directory, catalog) => {
    assert.deepEqual((await catalog.overview()).entries, []);
    const file = path.join(directory, '原项目.json'); await writeFile(file, '原文件内容');
    const alias = path.join(directory, '别名.json'); await symlink(file, alias);
    await catalog.remember(file, { title: '第一版', category: 'story' });
    const original = (await catalog.overview()).entries[0];
    await catalog.archive(original.id, true);
    await catalog.remember(alias, { title: '第二版', category: 'knowledge' });
    const overview = await new ProjectCatalog(directory).overview();
    assert.equal(overview.entries.length, 1); assert.equal(overview.entries[0].title, '第二版');
    assert.equal(overview.entries[0].id, original.id); assert.equal(overview.entries[0].archived, true);
    assert.equal((await catalog.find(original.id)).path, file);
    await catalog.archive(original.id, false); assert.equal((await catalog.find(original.id)).archived, false);
    await Promise.all(Array.from({ length: 8 }, async (_, index) => {
      const next = path.join(directory, `${index}.json`); await writeFile(next, '无正文被登记');
      await catalog.remember(next, { title: `作品${index}`, category: 'novel' });
    }));
    assert.equal((await catalog.overview()).entries.length, 9);
    assert.equal(await readFile(file, 'utf8'), '原文件内容');
    await rename(file, path.join(directory, '移动后.json')); // 目录不扫描磁盘，也不猜测新位置。
    assert.equal((await catalog.find(original.id)).path, file);
    await assert.rejects(catalog.find(randomUUID()), /不在/);
  });
});

test('目录损坏或容量满时保留原文件，登记失败警告不影响已完成的项目操作', async () => {
  await fixture(async (directory, catalog) => {
    const file = path.join(directory, '项目.json'); await writeFile(file, '项目正文仅在原文件');
    const catalogFile = path.join(directory, 'project-catalog-v1.json'); await writeFile(catalogFile, '损坏原记录');
    await catalog.remember(file, { title: '作品', category: 'story' });
    assert.equal(await readFile(catalogFile, 'utf8'), '损坏原记录'); await assert.rejects(catalog.overview());
    const entries = Array.from({ length: 500 }, (_, index) => ({ id: randomUUID(), path: path.join(directory, `登记${index}.json`), title: '旧作品', category: 'story', lastUsedAt: new Date().toISOString(), archived: false }));
    const before = JSON.stringify({ version: 1, entries }); await writeFile(catalogFile, before);
    await catalog.remember(file, { title: '作品', category: 'story' });
    assert.equal(await readFile(catalogFile, 'utf8'), before); assert.ok((await catalog.overview()).warnings.length > 0);
    await assert.rejects(catalog.archive(randomUUID(), true), /不存在/);
    assert.equal(await readFile(file, 'utf8'), '项目正文仅在原文件');
    assert.ok(!(await readdir(directory)).some((name) => name.endsWith('.tmp')));
  });
});

test('其他实例写锁存在时拒绝改写，仍可读旧目录且不删除他人的锁', async () => {
  await fixture(async (directory, catalog) => {
    const file = path.join(directory, '项目.json'); await writeFile(file, '{}');
    await catalog.remember(file, { title: '作品', category: 'story' });
    const entry = (await catalog.overview()).entries[0]; const lock = path.join(directory, 'project-catalog-v1.json.lock');
    await writeFile(lock, '其他实例占用');
    await assert.rejects(catalog.archive(entry.id, true), /其他实例/);
    await catalog.remember(file, { title: '不应覆盖', category: 'novel' });
    assert.equal((await catalog.overview()).entries[0].title, '作品');
    assert.equal(await readFile(lock, 'utf8'), '其他实例占用');
  });
});
