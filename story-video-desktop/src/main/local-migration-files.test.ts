import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createLocalMigrationBundle } from '../shared/local-migration';
import { defaultPreferences } from '../shared/preferences';
import { readLocalMigration, writeLocalMigration } from './local-migration-files';

test('配置迁移包原子写入、回读及非法文件拒绝', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-migration-unit-'));
  try {
    const file = path.join(directory, 'migration.json'); const bundle = createLocalMigrationBundle({ preferences: defaultPreferences }, '2026-12-12T00:00:00.000Z');
    await writeLocalMigration(file, bundle); assert.deepEqual(await readLocalMigration(file), bundle);
    const before = await readFile(file); await assert.rejects(writeLocalMigration(path.join(directory, 'bad.txt'), bundle)); assert.deepEqual(await readFile(file), before);
    await writeFile(file, JSON.stringify({ ...bundle, apiKey: 'fixed-secret' })); await assert.rejects(readLocalMigration(file));
    await writeFile(file, 'x'.repeat(4 * 1024 * 1024 + 1)); await assert.rejects(readLocalMigration(file), /4 MiB/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
