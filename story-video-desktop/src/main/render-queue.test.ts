import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RenderQueue } from './render-queue';
import { createDemo } from './demo';
import { queueOutput, queueRenderer } from './queue-render';
import { resolveFfmpeg } from './exporter';
import { createProject } from '../shared/project';
import { applyProductionPlan, applyProductionReview, productionInput, productionOutputSnapshot, productionReviewStages } from '../shared/production';
import { reviewProduction } from './production-review';
import { RecoveryStore } from './recovery-store';

test('两项目持久化快照双任务生成真实 MP4，重开不重跑，移除记录不删除成片', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-real-unit-'));
  try {
    const project = await createDemo(path.join(directory, '素材')); project.scenes = [{ ...project.scenes[0], duration: 1 }];
    const queue = new RenderQueue(directory, queueRenderer(directory));
    project.title = '首个项目'; const first = await queue.add(project); project.title = '第二项目'; const second = await queue.add(project);
    project.scenes[0].imagePath = null;
    let maximumRunning = 0;
    const reopened = new RenderQueue(directory, queueRenderer(directory), (value) => { maximumRunning = Math.max(maximumRunning, value.items.filter((item) => item.state === 'running').length); }, async () => 2);
    assert.deepEqual((await reopened.overview()).items.map((item) => item.state), ['queued', 'queued']);
    await reopened.run(undefined, 2);
    const overview = await reopened.overview(); assert.deepEqual(overview.items.map((item) => item.state), ['done', 'done']);
    assert.equal(maximumRunning, 2); assert.equal(overview.lock, 'free');
    for (const id of [first, second]) await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', queueOutput(directory, id), '-f', 'null', '-'], { timeout: 10000 });
    const original = await readFile(queueOutput(directory, first));
    await assert.rejects(queueRenderer(directory)({ id: first, project: createProject(), signal: new AbortController().signal, progress() {} }), /已存在/);
    assert.deepEqual(await readFile(queueOutput(directory, first)), original);
    await reopened.forget(first); assert.deepEqual(await readFile(queueOutput(directory, first)), original);
    assert.ok(!(await readdir(directory)).includes('runner.lock'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('等待任务优先级持久化、同级FIFO，资源降并发后仍依次完成且终态不能改优先级', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-priority-unit-'));
  try {
    const order: string[] = []; let probes = 0;
    const queue = new RenderQueue(directory, async ({ id }) => { order.push(id); }, undefined, async () => { probes++; return 1; });
    const low = await queue.add(createProject()); const high = await queue.add(createProject()); const tied = await queue.add(createProject());
    await queue.setPriority(high, 2); await queue.setPriority(tied, 2);
    assert.equal((await new RenderQueue(directory, async () => undefined).overview()).items[1].priority, 2);
    await assert.rejects(queue.setPriority(low, 3));
    await queue.run(undefined, 2); assert.deepEqual(order, [high, tied, low]); assert.equal(probes, 3);
    await assert.rejects(queue.setPriority(high, 0), /等待/); assert.equal((await queue.overview()).concurrency, 1);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('等待快照可独立更新输出参数，重开使用最新值，旧编辑与已运行任务不能覆盖', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-output-unit-'));
  try {
    const queue = new RenderQueue(directory, async () => assert.fail('保存设置不能执行任务'));
    const project = createProject(), id = await queue.add(project);
    const future = new Date(Date.now() + 60000).toISOString();
    await queue.setSchedule(id, future); await queue.setPriority(id, 2);
    const before = (await queue.overview()).items[0].output;
    const next = { resolution: '1080p', aspect: 'landscape', captions: false, reuseCache: true };
    await queue.setOutput(id, before, next);
    await assert.rejects(queue.setOutput(id, before, before), /刷新/);
    await assert.rejects(queue.setOutput(id, next, { ...next, script: '覆盖' }));
    let ran = false;
    const reopened = new RenderQueue(directory, async item => {
      assert.equal(item.project.resolution, '1080p'); assert.equal(item.project.aspect, 'landscape');
      assert.equal(item.project.captions, false); assert.equal(item.reuseCache, true);
      await assert.rejects(queue.setOutput(id, next, before), /等待/); ran = true;
    });
    const row = (await reopened.overview()).items[0];
    assert.deepEqual(row.output, next); assert.equal(row.priority, 2); assert.equal(row.scheduledAt, future);
    assert.equal(project.resolution, '720p'); assert.equal('project' in row, false);
    await reopened.run(); assert.ok(ran); await assert.rejects(queue.setOutput(id, next, before), /等待/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('队列定时开始持久化，到点前跳过定时项，应用内定时运行只派发到期项', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-schedule-unit-'));
  try {
    const order: string[] = [];
    const queue = new RenderQueue(directory, async ({ id }) => { order.push(id); });
    const scheduled = await queue.add(createProject());
    const manual = await queue.add(createProject());
    const cancelledSchedule = await queue.add(createProject());
    const due = await queue.add(createProject());
    const future = new Date(Date.now() + 60_000).toISOString();
    await queue.setSchedule(scheduled, future);
    await queue.setSchedule(cancelledSchedule, future);
    await queue.setSchedule(cancelledSchedule, null);
    await queue.setPriority(manual, 2);
    assert.equal((await queue.overview()).items.find((item) => item.id === scheduled)?.scheduledAt, future);
    await assert.rejects(queue.setSchedule(scheduled, new Date(Date.now() - 60_000).toISOString()), /当前时间或未来/);
    await queue.setSchedule(due, new Date().toISOString());
    const reopened = new RenderQueue(directory, async ({ id }) => { order.push(id); });
    await reopened.run(undefined, 1, true);
    assert.deepEqual(order, [due]);
    assert.deepEqual((await reopened.overview()).items.map((item) => item.state), ['queued', 'queued', 'queued', 'done']);
    await reopened.run();
    assert.deepEqual(order, [due, manual, scheduled, cancelledSchedule]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('定时渲染失败后重开，同批剩余到期项等待手动确认，未来计划保留', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-schedule-stop-'));
  try {
    const order: string[] = [];
    const queue = new RenderQueue(directory, async ({ id }) => {
      order.push(id);
      throw new Error('模拟渲染失败');
    });
    const first = await queue.add(createProject());
    const next = await queue.add(createProject());
    const later = await queue.add(createProject());
    const future = new Date(Date.now() + 60_000).toISOString();
    await queue.setSchedule(first, new Date().toISOString());
    await queue.setSchedule(next, new Date().toISOString());
    await queue.setSchedule(later, future);
    await queue.run(undefined, 1, true);
    const reopened = new RenderQueue(directory, async ({ id }) => { order.push(id); });
    await reopened.run(undefined, 1, true);
    assert.deepEqual(order, [first]);
    const { items } = await reopened.overview();
    assert.deepEqual(items.map((item) => item.state), ['failed', 'queued', 'queued']);
    assert.equal(items[1].scheduledAt, null);
    assert.equal(items[2].scheduledAt, future);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('在途任务不抢占，运行期间等待项提高优先级在下一批生效', { timeout: 10000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-live-priority-'));
  try {
    let entered!: () => void; let release!: () => void; const started = new Promise<void>((resolve) => { entered = resolve; }); const gate = new Promise<void>((resolve) => { release = resolve; });
    const order: string[] = [];
    const queue = new RenderQueue(directory, async ({ id }) => { order.push(id); if (order.length === 1) { entered(); await gate; } });
    const first = await queue.add(createProject()); const second = await queue.add(createProject()); const third = await queue.add(createProject());
    const running = queue.run(); await started; await queue.setPriority(third, 2); assert.deepEqual(order, [first]); release(); await running;
    assert.deepEqual(order, [first, third, second]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('每项保留当批资源准入与数值，重开可读且不为旧任务补造依据', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-admission-unit-'));
  try {
    let probes = 0; const checkedAt = new Date().toISOString();
    const queue = new RenderQueue(directory, async () => undefined, undefined, async () => {
      probes++; return probes === 1 ? { checkedAt, effective: 1, reasons: ['memory'], resources: { cpuCount: 4, freeMemoryMiB: 1024, freeDiskMiB: 10000, requiredDiskMiB: 2000 } } : { checkedAt, effective: 2, reasons: ['sufficient'] };
    });
    for (let index = 0; index < 3; index++) await queue.add(createProject());
    assert.ok((await queue.overview()).items.every((item) => item.admission === undefined));
    await queue.run(undefined, 2);
    const items = (await new RenderQueue(directory, async () => { throw new Error('重开不执行'); }).overview()).items;
    assert.deepEqual(items.map((item) => item.admission?.effective), [1, 2, 2]);
    assert.equal(items[0].admission?.resources?.freeMemoryMiB, 1024); assert.deepEqual(items[0].admission?.reasons, ['memory']);
    assert.ok(items.every((item) => item.admission?.maximum === 2 && item.state === 'done'));
    const serial = new RenderQueue(directory, async () => undefined, undefined, async () => { throw new Error('串行不探测'); });
    const id = await serial.add(createProject()); await serial.run();
    assert.deepEqual((await serial.overview()).items.find((item) => item.id === id)?.admission?.reasons, ['selected-serial']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('双任务失败取消另一在途项并保留等待项，不把已取消任务或未派发项记成功', { timeout: 10000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-parallel-stop-'));
  try {
    let rejectFirst!: (error: Error) => void; let markBoth!: () => void; let entered = 0;
    const both = new Promise<void>((resolve) => { markBoth = resolve; });
    const queue = new RenderQueue(directory, async ({ signal }) => {
      const position = entered++; if (entered === 2) markBoth();
      await new Promise<void>((_resolve, reject) => { if (position === 0) rejectFirst = reject; signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }); });
    }, undefined, async () => 2);
    for (let n = 0; n < 3; n++) await queue.add(createProject());
    const running = queue.run(undefined, 2); await both; rejectFirst(new Error('render failed')); await running;
    assert.equal(entered, 2); assert.deepEqual((await queue.overview()).items.map((item) => item.state), ['failed', 'cancelled', 'queued']);
    assert.equal((await queue.overview()).lock, 'free');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('固定并发1、跨实例运行锁、取消后停止队列且等待项不重跑，错误消息不透出原始秘密', { timeout: 10000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-control-unit-'));
  try {
    let started!: () => void; const entered = new Promise<void>((resolve) => { started = resolve; });
    const queue = new RenderQueue(directory, async ({ signal }) => { started(); await new Promise<void>((_resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('PRIVATE/PATH/KEY')), { once: true }); }); });
    const first = await queue.add(createProject()); await queue.add(createProject());
    const running = queue.run(); await entered;
    assert.equal((await queue.overview()).lock, 'alive');
    await assert.rejects(queue.run(), /已在执行/);
    await assert.rejects(new RenderQueue(directory, async () => undefined).run(), /运行锁/);
    await assert.rejects(queue.releaseAbandonedLock(), /只有已核实/);
    await queue.cancel(first); await running;
    const overview = await queue.overview(); assert.deepEqual(overview.items.map((item) => item.state), ['cancelled', 'queued']);
    assert.ok(!JSON.stringify(overview).includes('PRIVATE'));
    const failed = new RenderQueue(directory, async () => { throw new Error('PRIVATE-SECRET'); }); await failed.run();
    assert.equal((await failed.overview()).items[1].state, 'failed'); assert.ok(!JSON.stringify(await failed.overview()).includes('PRIVATE'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('旧 running 只识别不自动重跑，遗留运行锁需明确核实释放，损坏队列拒绝且保持', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/queue-recovery-unit-'));
  try {
    const queue = new RenderQueue(directory, async () => { throw new Error('不应自动调用'); });
    await queue.add(createProject()); const file = path.join(directory, 'queue-v1.json'); const saved = JSON.parse(await readFile(file, 'utf8')) as { items: { state: string }[] }; saved.items[0].state = 'running';
    await writeFile(file, JSON.stringify(saved)); await writeFile(path.join(directory, 'runner.lock'), JSON.stringify({ pid: 2147483647 }));
    await queue.recover(); assert.equal((await queue.overview()).items[0].state, 'interrupted');
    assert.equal((await queue.overview()).lock, 'abandoned'); await assert.rejects(queue.run(), /运行锁/);
    await queue.releaseAbandonedLock(); assert.equal((await queue.overview()).lock, 'free');
    await queue.run(); assert.equal((await queue.overview()).items[0].state, 'interrupted');
    await writeFile(file, 'invalid-json-keep'); await assert.rejects(queue.add(createProject()));
    assert.equal(await readFile(file, 'utf8'), 'invalid-json-keep');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('制作队列拒绝未审核快照；真实五审核、阶段任务／输出指纹与镜头缓存落盘，源媒体变化阻止执行', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/production-queue-unit-'));
  try {
    let project = await createDemo(path.join(directory, '素材')); project.scenes = [{ ...project.scenes[0], duration: 1, motion: 'still' }];
    project.narrationPath = project.bgmPath; project.narrationMode = 'global';
    const store = new RecoveryStore(directory); const queue = new RenderQueue(path.join(directory, 'queue'), queueRenderer(path.join(directory, 'queue'), store));
    await assert.rejects(queue.add(project, 'production'), /审核/);
    project = applyProductionPlan(project, productionInput(project), crypto.randomUUID(), new Date().toISOString());
    for (const stage of productionReviewStages) project = applyProductionReview(project, stage, await reviewProduction(project, stage, { signal: new AbortController().signal }));
    const expected = productionOutputSnapshot(project); const id = await queue.add(project, 'production');
    const before = (await queue.overview()).items[0].output;
    await assert.rejects(queue.setOutput(id, before, { ...before, captions: !before.captions }), /重新审核/);
    await queue.setOutput(id, before, { ...before, reuseCache: true }); await queue.run();
    assert.equal((await queue.overview()).items[0].state, 'done');
    const task = (await store.overview()).tasks[0]; assert.equal(task.state, 'done'); assert.equal(task.exportContext?.mode, 'production'); assert.equal(task.exportContext?.snapshot, expected);
    assert.ok(task.events?.some((event) => event.phase === 'validating')); assert.ok(task.events?.some((event) => event.phase === 'assembling'));
    assert.equal((await store.checkArtifact(task.id, task.artifacts[0].id)).valid, true);
    assert.ok((await readdir(path.join(directory, 'queue', 'production-cache-v1'))).some((file) => file.endsWith('.json')));
    await queue.add(project, 'production'); await writeFile(project.scenes[0].imagePath!, '损坏媒体'); await queue.run();
    assert.equal((await queue.overview()).items[1].state, 'failed'); assert.equal((await store.overview()).tasks.length, 1);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
