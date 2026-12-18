import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject, projectSchema } from '../shared/project';
import { newManuscript, switchConversation } from '../shared/script-desk';
import { manuscriptHash } from '../shared/manuscript-chat';
import { projectVisualFiles } from './media-files';
import { savePastedImage } from './album-paste';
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
test('稿件附件保留像素副本，项目包迁移后仍能定位，原路径受输出保护', async () => {
  await fixture(async directory => {
    const jpeg = await sharp({ create: { width: 17, height: 11, channels: 3, background: 'orange' } }).jpeg().toBuffer();
    const original = (await savePastedImage(directory, jpeg)).path;
    const item = newManuscript('稿件', '正文');
    item.turns = [{ id: crypto.randomUUID(), question: '说明', answer: '橙色', model: '本机', at: new Date().toISOString(),
      withDraft: true, withSource: false, draftHash: await manuscriptHash(item.text), imagePaths: [original] }];
    const project = { ...createProject(), scriptDesk: [item] };
    assert.ok(projectVisualFiles(project).includes(original));
    const file = await packageProject(project, directory, { signal: new AbortController().signal });
    const opened = await readProjectFile(file);
    const copy = opened.scriptDesk![0].turns![0].imagePaths![0];
    assert.equal(path.dirname(copy), path.join(path.dirname(file), 'assets'));
    assert.deepEqual(await readFile(copy), await readFile(original));
    assert.equal((await sharp(copy).metadata()).width, 17);
  });
});
test('稿件切换会话后旧图随素材包保存并可独立恢复，摘要和提问不串入新对话', async () => {
  await fixture(async directory => {
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).jpeg().toBuffer();
    const original = (await savePastedImage(directory, image)).path;
    const item = newManuscript('港口', '来源');
    item.turns = [{ id: crypto.randomUUID(), question: '旧问题', answer: '蓝色', model: '本机', at: new Date().toISOString(),
      summary: '旧摘要', withDraft: true, withSource: false, draftHash: await manuscriptHash(item.text), imagePaths: [original] }];
    const current = switchConversation(item);
    assert.deepEqual(current.turns, []);
    const project = { ...createProject(), scriptDesk: [current] };
    assert.ok(projectVisualFiles(project).includes(original));
    const opened = await readProjectFile(await packageProject(project, directory, { signal: new AbortController().signal }));
    const active = opened.scriptDesk![0];
    const restored = switchConversation(active, active.otherSessions![0].id);
    const turn = restored.turns![0];
    assert.equal(turn.summary, '旧摘要'); assert.equal(turn.question, '旧问题');
    assert.notEqual(turn.imagePaths![0], original);
    assert.deepEqual(await readFile(turn.imagePaths![0]), await readFile(original));
    assert.equal(restored.text, item.text);
    assert.throws(() => switchConversation(active, 'missing'), /不存在/);
  });
});
test('工作台图片、视频和音色样本随包迁移，旧包仍可读取', async () => {
  await fixture(async directory => {
    const image = path.join(directory, '图书.png');
    const video = path.join(directory, '预览.mp4');
    const sound = path.join(directory, '样本.wav');
    for (const file of [image, video, sound]) await writeFile(file, path.basename(file));
    const createdAt = new Date().toISOString();
    const project = projectSchema.parse({ ...createProject(),
      bookSelection: [{ id: crypto.randomUUID(), createdAt, title: '书', author: '', category: '', sourceUrl: '',
        commission: 0, notes: '', favorite: false, coverPath: image, detailPaths: [image] }],
      playgroundJobs: [{ id: crypto.randomUUID(), createdAt, mode: 'reference', aspect: 'portrait', prompt: '画面',
        sourceSceneId: null, referencePaths: [image], assets: [{ kind: 'video', path: video, createdAt }] }],
      voiceLab: {
        profiles: [{ id: crypto.randomUUID(), createdAt, voice: 'local', name: '样本', samplePath: sound }],
        history: [{ id: crypto.randomUUID(), createdAt, name: '试听', path: sound }],
      },
    });
    const file = await packageProject(project, directory, { signal: new AbortController().signal });
    const bundle = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(bundle.files.length, 3);
    const target = path.join(directory, '新位置');
    await rename(path.dirname(file), target);
    const opened = await readProjectFile(path.join(target, path.basename(file)));
    const book = opened.bookSelection![0];
    const job = opened.playgroundJobs![0];
    assert.equal(book.coverPath, job.referencePaths[0]);
    assert.equal(book.detailPaths[0], book.coverPath);
    assert.equal(opened.voiceLab!.profiles[0].samplePath, opened.voiceLab!.history[0].path);
    for (const migrated of [book.coverPath!, job.assets[0].path, opened.voiceLab!.history[0].path]) {
      assert.equal(path.dirname(migrated), path.join(target, 'assets'));
    }
    const legacy = path.join(directory, '旧包.json');
    await writeFile(legacy, JSON.stringify({ format: bundle.format, version: 1, files: [], project }));
    assert.equal((await readProjectFile(legacy)).bookSelection![0].coverPath, image);
  });
});

test('真实项目目录复制、去重和迁移后重开，当前／历史图片及角色引用完整，原文件保持', async () => {
  await fixture(async (directory) => {
    const source = path.join(directory, '原始'); const output = path.join(directory, '目标'); await mkdir(source); await mkdir(output);
    const image = path.join(source, '原图.png'); await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toFile(image);
    const audio = path.join(source, '音轨.wav'); await writeFile(audio, '这里只验证复制完整性，不证明音频解码');
    const project = createProject(); project.script = '迁移测试'; project.narrationPath = audio; project.bgmPath = audio; project.scenes[0].imagePath = image;
    project.visualLibrary = libraryFixture(); project.visualLibrary.characters[0].referencePaths = [image];
    project.assetAlbums = [{ id: crypto.randomUUID(), name: '素材相册', items: [{ id: crypto.randomUUID(), path: image, name: '原图.png', importedAt: new Date().toISOString() }] }];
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
    assert.equal(reopened.assetAlbums![0].items[0].path, reopened.scenes[0].imagePath);
    assert.equal(reopened.bgmPath, reopened.narrationPath); assert.equal(productionPlanState(reopened), 'stale');
    assert.equal(JSON.stringify(planned), original); assert.deepEqual(await readFile(image), sourceBytes);
    const legacy = path.join(directory, '普通项目.json'); await writeFile(legacy, original); assert.deepEqual(await readProjectFile(legacy), planned);
  });
});

test('项目包迁移视频当前片段与三份历史版本路径', async () => {
  await fixture(async (directory) => {
    const source = path.join(directory, '视频源'); const output = path.join(directory, '视频包'); await mkdir(source); await mkdir(output);
    const first = path.join(source, '第一版.mp4'); const current = path.join(source, '当前版.mp4'); await writeFile(first, 'first-video'); await writeFile(current, 'current-video');
    const project = createProject(); project.scenes[0].video = { path: current, start: 0, volume: 0, speed: 1 };
    project.scenes[0].videoVersions = [{ id: crypto.randomUUID(), path: first, start: 0.2, volume: 0.4, speed: 2, fadeIn: 0, fadeOut: 0, createdAt: '2026-12-14T00:00:00.000Z' }];
    const file = await packageProject(project, output, { signal: new AbortController().signal });
    const raw = JSON.parse(await readFile(file, 'utf8')); assert.equal(raw.files.length, 2);
    assert.match(raw.project.scenes[0].video.path, /^assets\//); assert.match(raw.project.scenes[0].videoVersions[0].path, /^assets\//);
    const reopened = await readProjectFile(file);
    assert.match(reopened.scenes[0].video!.path, /assets/); assert.match(reopened.scenes[0].videoVersions![0].path, /assets/);
    assert.equal(reopened.scenes[0].videoVersions![0].speed, 2);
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
