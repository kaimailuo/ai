import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createDemo } from '../src/main/demo';
import { RenderQueue } from '../src/main/render-queue';
import { queueRenderer, queueOutput } from '../src/main/queue-render';
import { queueAdmission, resourceSummary } from '../src/main/resources';
import { resolveFfmpeg } from '../src/main/exporter';
import { fileDigest } from '../src/main/render-cache';
import { RecoveryStore } from '../src/main/recovery-store';

async function main() {
  const directory = path.resolve(`artifacts/full-queue-v93-${randomUUID()}`); await mkdir(directory, { recursive: true }); console.log(JSON.stringify({ directory }));
  try {
    const project = await createDemo(path.join(directory, '独立素材')); project.scenes = [{ ...project.scenes[0], duration: 1, motion: 'still' }]; project.title = 'V93满队列';
    const sources = await Promise.all([project.scenes[0].imagePath!, project.bgmPath!].map(async (file) => ({ file, sha256: await fileDigest(file, new AbortController().signal) })));
    await writeFile(path.join(directory, '输入基线.json'), JSON.stringify({ sources, source: '本地几何图与音调，20个1秒MP4；只验证产品20项队列上限，不耗尽主机资源' }, null, 2), { flag: 'wx' });
    const queueDirectory = path.join(directory, 'queue'); const store = new RecoveryStore(path.join(directory, 'profile')); const order: string[] = []; let maximumRunning = 0;
    const render = queueRenderer(queueDirectory, store);
    const queue = new RenderQueue(queueDirectory, async (item) => { order.push(item.id); return render(item); }, (value) => { maximumRunning = Math.max(maximumRunning, value.items.filter((item) => item.state === 'running').length); }, (projects) => queueAdmission(directory, projects));
    const ids: string[] = []; for (let index = 0; index < 20; index++) { project.title = `V93第${String(index + 1).padStart(2, '0')}项`; ids.push(await queue.add(project)); }
    await queue.setPriority(ids[17], 2); await queue.setPriority(ids[19], 2); await queue.setPriority(ids[0], 0);
    const queueFile = path.join(queueDirectory, 'queue-v1.json'); const beforeBytes = await readFile(queueFile); await assert.rejects(queue.add(project), /最多保留 20 项/); assert.deepEqual(await readFile(queueFile), beforeBytes);
    const before = await resourceSummary(directory); const started = Date.now(); await queue.run(undefined, 2); const elapsedMs = Date.now() - started;
    const overview = await queue.overview(); assert.equal(overview.items.length, 20); assert.ok(overview.items.every((item) => item.state === 'done' && item.admission?.maximum === 2)); assert.ok(maximumRunning <= 2); assert.equal(overview.lock, 'free');
    assert.deepEqual(order, [ids[17], ids[19], ...ids.filter((id, index) => ![0, 17, 19].includes(index)), ids[0]]);
    const ffmpeg = await resolveFfmpeg(); const outputs = [];
    for (const id of ids) { const file = queueOutput(queueDirectory, id); await promisify(execFile)(ffmpeg, ['-nostdin', '-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'], { timeout: 30000 }); outputs.push({ id, file, sha256: await fileDigest(file, new AbortController().signal) }); }
    for (const input of sources) assert.equal(await fileDigest(input.file, new AbortController().signal), input.sha256);
    const overviewBeforeReopen = await readFile(queueFile); const reopened = new RenderQueue(queueDirectory, async () => assert.fail('读取不会自动执行')); await reopened.overview(); assert.deepEqual(await readFile(queueFile), overviewBeforeReopen);
    const tasks = (await store.overview()).tasks; assert.equal(tasks.length, 20); assert.ok(tasks.every((task) => task.kind === 'mp4' && task.state === 'done' && task.artifacts.length === 1));
    assert.ok(!(await readdir(queueDirectory)).some((name) => name.endsWith('.lock')));
    await writeFile(path.join(directory, '满队列媒体验收.json'), JSON.stringify({ ids, order, elapsedMs, maximumRunning, before, after: await resourceSummary(directory), admissions: overview.items.map(({ id, admission }) => ({ id, admission })), twentyFirstRejectedWithoutMutation: true, fullDecodeCount: outputs.length, outputs, sourceBytesPreserved: true, reopenDoesNotRunOrChangeBytes: true, taskCount: tasks.length, allTasksComplete: true, lockReleased: true, coverage: '真实主进程队列20项／每项1秒编码与全解码，使用当时真实资源探测降级；不是桌面同时双任务、系统耗尽、长片并发或多实例完整压力验收' }, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ result: 'passed', directory, elapsedMs, maximumRunning }));
  } catch (error) { await writeFile(path.join(directory, '失败记录.txt'), String(error), { flag: 'wx' }); throw error; }
}
void main();
