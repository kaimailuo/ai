import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject } from '../shared/project';
import { libraryFixture } from '../../scripts/helpers/visual-library-fixture';
import { packageProject, readProjectFile, saveProjectFile } from './project-package';
import { applyProductionPlan, productionInput, productionPlanState } from '../shared/production';
import { createDemo } from './demo';
import { exportVideo, resolveFfmpeg } from './exporter';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

async function fixture(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.resolve('artifacts/package-unit-'));
  try { await run(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}
test('真实项目目录复制、去重和迁移后重开，当前／历史图片及角色引用完整，原文件保持', async () => {
  await fixture(async (directory) => {
    const source = path.join(directory, '原始'); const output = path.join(directory, '目标'); await mkdir(source); await mkdir(output);
    const image = path.join(source, '原图.png'); await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toFile(image);
    const audio = path.join(source, '音轨.wav'); await writeFile(audio, '这里只验证复制完整性，不证明音频解码');
    const project = createProject(); project.script = '迁移测试'; project.narrationPath = audio; project.bgmPath = audio; project.scenes[0].imagePath = image;
    project.visualLibrary = libraryFixture(); project.visualLibrary.characters[0].referencePaths = [image];
    project.scenes[0].imageVersions = [{ id: crypto.randomUUID(), path: image, source: 'imported', model: '', prompt: '', createdAt: new Date().toISOString() }];
    const planned = applyProductionPlan(project, productionInput(project), crypto.randomUUID(), new Date().toISOString());
    const original = JSON.stringify(planned); const sourceBytes = await readFile(image);
    const file = await packageProject(planned, output, { signal: new AbortController().signal });
    const raw = JSON.parse(await readFile(file, 'utf8')); assert.equal(raw.files.length, 2);
    assert.ok(raw.project.scenes[0].imagePath.startsWith('assets/'));
    const moved = path.join(directory, '换位置'); await rename(path.dirname(file), moved);
    const reopened = await readProjectFile(path.join(moved, path.basename(file)));
    assert.deepEqual(await readFile(reopened.scenes[0].imagePath!), sourceBytes);
    assert.equal(reopened.scenes[0].imageVersions![0].path, reopened.scenes[0].imagePath);
    assert.equal(reopened.visualLibrary!.characters[0].referencePaths[0], reopened.scenes[0].imagePath);
    assert.equal(reopened.bgmPath, reopened.narrationPath); assert.equal(productionPlanState(reopened), 'stale');
    assert.equal(JSON.stringify(planned), original); assert.deepEqual(await readFile(image), sourceBytes);
    const legacy = path.join(directory, '普通项目.json'); await writeFile(legacy, original); assert.deepEqual(await readProjectFile(legacy), planned);
  });
});
test('项目包改写、清单越界和外部符号链接拒绝打开，错误／取消清理本任务目录并保留已有项目包', async () => {
  await fixture(async (directory) => {
    const image = path.join(directory, 'image.png'); await writeFile(image, '复制校验数据');
    const parent = path.join(directory, '输出'); await mkdir(parent);
    const project = createProject(); project.scenes[0].imagePath = image;
    const file = await packageProject(project, parent, { signal: new AbortController().signal });
    const original = await readFile(file, 'utf8'); const raw = JSON.parse(original);
    const copied = path.join(path.dirname(file), raw.files[0].file);
    await writeFile(copied, '已经改变'); await assert.rejects(readProjectFile(file), /SHA-256/);
    await rm(copied); await symlink(image, copied); await assert.rejects(readProjectFile(file), /外部/);
    raw.project.scenes[0].imagePath = '../image.png'; await writeFile(file, JSON.stringify(raw)); await assert.rejects(readProjectFile(file), /越界/);
    await writeFile(file, original);
    const before = await readdir(parent); const controller = new AbortController();
    await assert.rejects(packageProject(project, parent, { signal: controller.signal, onProgress() { controller.abort(); } }), (error: unknown) => error instanceof Error && error.name === 'AbortError');
    assert.deepEqual(await readdir(parent), before); assert.equal(await readFile(file, 'utf8'), original);
    const bad = structuredClone(project); bad.scenes[0].imagePath = path.join(directory, 'missing.png');
    await assert.rejects(packageProject(bad, parent, { signal: new AbortController().signal })); assert.deepEqual(await readdir(parent), before);
  });
});

test('真实媒体项目包移到新目录且原路径不可用后仍可出片，MP4 完整解码通过', { timeout: 30000 }, async () => {
  await fixture(async (directory) => {
    const source = path.join(directory, '原始媒体'); const parent = path.join(directory, '打包'); await mkdir(parent);
    const project = await createDemo(source); project.scenes = project.scenes.map((scene) => ({ ...scene, duration: 1 }));
    const file = await packageProject(project, parent, { signal: new AbortController().signal });
    const moved = path.join(directory, '迁移后'); await rename(path.dirname(file), moved); await rename(source, path.join(directory, '原始媒体备份'));
    const reopened = await readProjectFile(path.join(moved, path.basename(file))); const output = path.join(directory, '迁移后成片.mp4');
    await exportVideo({ project: reopened, outputPath: output, signal: new AbortController().signal, size: { width: 320, height: 568 }, onProgress() {} });
    const result = await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', output, '-f', 'null', '-']);
    assert.equal(result.stderr, '');
  });
});

test('打开素材包后普通另存拒绝覆盖原清单及其别名，另存独立项目和重新打包保持原包', async () => {
  await fixture(async (directory) => {
    const image = path.join(directory, '原图.png'); await writeFile(image, '只验证文件保护');
    const project = createProject(); project.scenes[0].imagePath = image;
    const file = await packageProject(project, directory, { signal: new AbortController().signal });
    const original = await readFile(file); const reopened = await readProjectFile(file); reopened.title = '编辑后的副本';
    await assert.rejects(saveProjectFile(file, reopened), /素材包清单/);
    const alias = path.join(directory, '清单别名.json'); await symlink(file, alias);
    await assert.rejects(saveProjectFile(alias, reopened), /素材包清单/);
    assert.deepEqual(await readFile(file), original);
    const plain = path.join(directory, '独立项目.json'); await saveProjectFile(plain, reopened);
    assert.deepEqual(await readProjectFile(plain), reopened);
    const newPackage = await packageProject(reopened, directory, { signal: new AbortController().signal });
    assert.equal((await readProjectFile(newPackage)).title, reopened.title);
    assert.deepEqual(await readFile(file), original); assert.equal((await readProjectFile(file)).title, project.title);
    assert.ok(!(await readdir(path.dirname(file))).some((name) => name.endsWith('.tmp')));
  });
});
