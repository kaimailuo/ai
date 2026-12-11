import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { libraryFixture } from '../../scripts/helpers/visual-library-fixture';
import { readVisualLibrary, writeVisualLibrary } from './visual-library-files';

test('角色库真实磁盘往返，非法／超限导入拒绝，错误导出不覆盖原文件', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/visual-library-unit-'));
  try {
    const file = path.join(directory, 'library.json'); const library = libraryFixture();
    await writeVisualLibrary(file, library); assert.deepEqual(await readVisualLibrary(file), library);
    const before = await readFile(file);
    await assert.rejects(writeVisualLibrary(file, { ...library, characters: [...library.characters, ...library.characters] }));
    assert.deepEqual(await readFile(file), before); assert.deepEqual(await readdir(directory), ['library.json']);
    await writeFile(file, JSON.stringify({ format: 'yingxu-visual-library', version: 1, library, key: 'rejected' }));
    await assert.rejects(readVisualLibrary(file));
    await writeFile(file, 'x'.repeat(1024 * 1024 + 1)); await assert.rejects(readVisualLibrary(file), /1 MiB/);
    await assert.rejects(readVisualLibrary(directory));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
