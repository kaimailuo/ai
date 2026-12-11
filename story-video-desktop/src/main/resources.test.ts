import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../shared/project';
import { assertDiskBudget, DISK_RESERVE, exportBudget, resourceSummary, queueCapacity, queueAdmission } from './resources';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDemo } from './demo';
import { exportVideo } from './exporter';
import { diagnosticReport } from './diagnostics';

test('导出预算随片长／尺寸增长，低空间和无效探测拒绝；资源摘要只包含有界数值', async () => {
  const project = createProject(); const small = exportBudget(project, 320, 568); assert.ok(small > DISK_RESERVE);
  project.scenes[0].duration = 60; assert.ok(exportBudget(project, 320, 568) > small);
  assert.ok(exportBudget(project, 1080, 1920) > exportBudget(project, 320, 568));
  await assert.rejects(assertDiskBudget('.', small, async () => small - 1), /磁盘空间不足/);
  await assert.rejects(assertDiskBudget('.', small, async () => Number.NaN), /磁盘空间不足/);
  await assertDiskBudget('.', small, async () => small);
  const summary = await resourceSummary('.'); assert.deepEqual(Object.keys(summary).sort(), ['cpuCount', 'freeDiskMiB', 'freeMemoryMiB', 'processMemoryMiB']);
  assert.ok(Object.values(summary).every((value) => Number.isFinite(value) && value >= 0));
  const report = diagnosticReport({ drafts: [], tasks: [], warnings: [] }, { version: 'test', platform: 'darwin', arch: 'x64' }, summary);
  assert.deepEqual(report.resources, summary);
  assert.throws(() => diagnosticReport({ drafts: [], tasks: [], warnings: [] }, { version: 'test', platform: 'darwin', arch: 'x64' }, { ...summary, path: 'PRIVATE' } as typeof summary));
});

test('双任务仅在CPU／内存／合计磁盘预算均足够时准入，探测错误降为串行', async () => {
  const projects = [createProject(), createProject()];
  const ample = { cpus: 4, memory: 2 * 1024 ** 3, disk: 10 * 1024 ** 3 };
  assert.equal(await queueCapacity('.', projects, async () => ample), 2);
  for (const resource of [{ ...ample, cpus: 2 }, { ...ample, memory: 1024 ** 3 }, { ...ample, disk: DISK_RESERVE }, { ...ample, disk: Number.NaN }]) assert.equal(await queueCapacity('.', projects, async () => resource), 1);
  assert.equal(await queueCapacity('.', projects, async () => { throw new Error('unavailable'); }), 1);
  assert.equal(await queueCapacity('.', [projects[0]], async () => ample), 1);
});

test('低空间导出在准备及逐镜阶段停止，保留旧输出、源媒体并清理本次临时目录', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/resources-unit-'));
  try {
    const project = await createDemo(path.join(directory, '源素材')); project.scenes.forEach((scene) => { scene.duration = 1; });
    const outputPath = path.join(directory, '旧成片.mp4'); await writeFile(outputPath, 'keep-existing-output');
    const source = await readFile(project.scenes[0].imagePath!);
    for (const failAt of [1, 3]) {
      let probes = 0;
      await assert.rejects(exportVideo({ project, outputPath, size: { width: 320, height: 568 }, signal: new AbortController().signal, onProgress() {}, diskAvailable: async () => ++probes >= failAt ? 0 : Number.MAX_SAFE_INTEGER }), /磁盘空间不足/);
      assert.equal(probes, failAt); assert.equal(await readFile(outputPath, 'utf8'), 'keep-existing-output');
      assert.deepEqual(await readFile(project.scenes[0].imagePath!), source);
      assert.deepEqual((await readdir(directory)).filter((name) => name.startsWith('.yingxu-export-')), []);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('资源准入记录CPU／内存／磁盘全部八种组合和精确阈值，无效探测只记录不可用', async () => {
  const projects = [createProject(), createProject()];
  const budget = projects.reduce((total, project) => total + exportBudget(project, 720, 1280), 0);
  for (let flags = 0; flags < 8; flags++) {
    const cpus = flags & 1 ? 3 : 4; const memory = 2 * 1024 ** 3 - (flags & 2 ? 1 : 0); const disk = budget - (flags & 4 ? 1 : 0);
    const decision = await queueAdmission('.', projects, async () => ({ cpus, memory, disk }));
    assert.equal(decision.effective, flags ? 1 : 2);
    assert.deepEqual(decision.reasons, flags ? [...(flags & 1 ? ['cpu'] : []), ...(flags & 2 ? ['memory'] : []), ...(flags & 4 ? ['disk'] : [])] : ['sufficient']);
    assert.deepEqual(decision.resources, { cpuCount: cpus, freeMemoryMiB: Math.floor(memory / 1024 ** 2), freeDiskMiB: Math.floor(disk / 1024 ** 2), requiredDiskMiB: Math.ceil(budget / 1024 ** 2) });
  }
  for (const invalid of [Number.NaN, Infinity, -1]) for (const field of ['cpus', 'memory', 'disk']) {
    const decision = await queueAdmission('.', projects, async () => ({ cpus: 4, memory: 2 * 1024 ** 3, disk: budget, [field]: invalid }));
    assert.equal(decision.effective, 1); assert.deepEqual(decision.reasons, ['probe-failed']); assert.equal(decision.resources, undefined);
  }
  assert.deepEqual((await queueAdmission('.', projects, async () => { throw new Error('PRIVATE_PATH'); })).reasons, ['probe-failed']);
  assert.deepEqual((await queueAdmission('.', [projects[0]], async () => { throw new Error('不应探测'); })).reasons, ['single-item']);
});
