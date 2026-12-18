import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { projectSchema, type Project } from '../shared/project';
import { queueAdmissionSchema, queueOutputSchema, renderQueueItemSchema, type QueueAdmission, type RenderQueueOverview } from '../shared/render-queue';
import { atomicJson } from './recovery-store';
import { exportModeSchema, productionExportProblems, type ExportMode } from '../shared/production';

const storedItem = renderQueueItemSchema.extend({ project: projectSchema });
const stateSchema = z.object({ version: z.literal(1), items: z.array(storedItem).max(20) }).strict();
type StoredItem = z.infer<typeof storedItem>;

function outputOf(item: StoredItem) {
  const { resolution, aspect, captions } = item.project;
  return { resolution, aspect, captions, reuseCache: item.reuseCache };
}

export function isScheduledRenderDue(item: Pick<StoredItem, 'state' | 'scheduledAt'>, now = Date.now()): boolean {
  return item.state === 'queued' && item.scheduledAt !== null && Date.parse(item.scheduledAt) <= now;
}
interface QueueRenderResult { cache: { reused: number; saved: number; unavailable: number } }
export type QueueRender = (item: { id: string; project: Project; mode?: ExportMode; reuseCache?: boolean; signal: AbortSignal; progress(percent: number): void }) => Promise<void | QueueRenderResult>;

/** 默认串行，明确选择后最多双任务；异常任务仅识别，不自动续跑。 */
export class RenderQueue {
  private serial: Promise<unknown> = Promise.resolve();
  private active = new Map<string, AbortController>();
  private stopped = false;
  private concurrency: 1 | 2 = 1;
  private executing = false;
  private lockState: RenderQueueOverview['lock'] = 'free';
  private readonly file: string;
  constructor(private readonly directory: string, private readonly render: QueueRender, private readonly notify: (overview: RenderQueueOverview) => void = () => undefined,
    private readonly capacity: (projects: Project[]) => Promise<1 | 2 | Omit<QueueAdmission, 'maximum'>> = async () => 1) {
    this.file = path.join(directory, 'queue-v1.json');
  }
  private async read() {
    try {
      const handle = await open(this.file, 'r');
      try { if ((await handle.stat()).size > 24 * 1024 ** 2) throw new Error('队列记录超过大小限制。'); return stateSchema.parse(JSON.parse(await handle.readFile('utf8'))); }
      finally { await handle.close(); }
    } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return stateSchema.parse({ version: 1, items: [] }); throw error; }
  }
  private transact<T>(operation: (state: z.infer<typeof stateSchema>) => Promise<T>): Promise<T> {
    const action = async () => {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const lock = `${this.file}.lock`; let handle;
      try { handle = await open(lock, 'wx', 0o600); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('队列写锁仍存在，请先核实其他实例或异常现场。'); throw error; }
      try { return await operation(await this.read()); }
      finally { await handle.close(); await rm(lock); }
    };
    const result = this.serial.then(action, action); this.serial = result.catch(() => undefined); return result;
  }
  private async save(state: z.infer<typeof stateSchema>) {
    if (Buffer.byteLength(JSON.stringify(state)) > 24 * 1024 ** 2) throw new Error('队列项目快照合计超过 24 MiB。');
    await atomicJson(this.file, stateSchema.parse(state));
    this.publish(this.view(state.items));
  }
  private publish(overview: RenderQueueOverview) { try { this.notify(overview); } catch { /* UI 已关闭不改变磁盘任务状态。 */ } }
  private view(items: StoredItem[]): RenderQueueOverview {
    return { items: items.map(item => ({ ...renderQueueItemSchema.strip().parse(item), output: outputOf(item) })), running: this.executing, concurrency: this.concurrency, lock: this.lockState };
  }
  private async inspectLock(): Promise<RenderQueueOverview['lock']> {
    try {
      const record = z.object({ pid: z.number().int().positive() }).parse(JSON.parse(await readFile(path.join(this.directory, 'runner.lock'), 'utf8')));
      try { process.kill(record.pid, 0); return 'alive'; }
      catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'abandoned' : 'unknown'; }
    } catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'free' : 'unknown'; }
  }
  async overview(): Promise<RenderQueueOverview> { await this.serial; this.lockState = await this.inspectLock(); return this.view((await this.read()).items); }
  async add(raw: Project, rawMode: ExportMode = 'manual', rawReuseCache = false) {
    const project = projectSchema.parse(raw);
    const mode = exportModeSchema.parse(rawMode);
    const reuseCache = z.boolean().parse(rawReuseCache);
    if (mode === 'production' && productionExportProblems(project).length) throw new Error('制作审核或计划尚未有效，不能加入制作队列。');
    if (Buffer.byteLength(JSON.stringify(project)) > 2 * 1024 ** 2) throw new Error('单个排队项目超过 2 MiB，请减少历史版本或文案历史。');
    return this.transact(async (state) => {
      if (state.items.length >= 20) throw new Error('队列最多保留 20 项，请先移除已结束记录；不会自动删除成片。');
      const now = new Date().toISOString(); const id = randomUUID();
      state.items.push({ id, title: project.title, project, mode, reuseCache, priority: 1, scheduledAt: null, state: 'queued', createdAt: now, updatedAt: now, percent: 0, message: '已保存独立快照，等待明确开始。' });
      await this.save(state); return id;
    });
  }
  async cancel(id: string) {
    z.string().uuid().parse(id);
    const controller = this.active.get(id);
    if (controller) { await this.stop(); return; }
    await this.transact(async (state) => {
      const item = state.items.find((entry) => entry.id === id); if (!item || item.state !== 'queued') throw new Error('只能取消等待中的任务。');
      Object.assign(item, { state: 'cancelled', message: '已明确取消等待任务。', updatedAt: new Date().toISOString() }); await this.save(state);
    });
  }
  async stop() { this.stopped = true; for (const controller of this.active.values()) controller.abort(); }
  async setPriority(id: string, rawPriority: number) {
    z.string().uuid().parse(id); const priority = renderQueueItemSchema.shape.priority.parse(rawPriority);
    await this.transact(async (state) => {
      const item = state.items.find((entry) => entry.id === id);
      if (!item || item.state !== 'queued') throw new Error('只能调整等待任务的优先级。');
      item.priority = priority; item.updatedAt = new Date().toISOString(); await this.save(state);
    });
  }
  async setOutput(id: string, previous: unknown, next: unknown) {
    z.string().uuid().parse(id);
    const expected = queueOutputSchema.parse(previous), output = queueOutputSchema.parse(next);
    await this.transact(async state => {
      const item = state.items.find(row => row.id === id);
      if (!item || item.state !== 'queued') throw new Error('只能修改等待中的任务。');
      const current = outputOf(item);
      const keys = ['resolution', 'aspect', 'captions', 'reuseCache'] as const;
      if (keys.some(key => current[key] !== expected[key])) throw new Error('队列参数已经改变，请刷新后重新设置。');
      if (item.mode === 'production' && keys.some(key => key !== 'reuseCache' && current[key] !== output[key])) {
        throw new Error('制作快照仅可修改缓存选项。请在项目中调整输出并重新审核。');
      }
      const { reuseCache, ...changes } = output;
      item.project = projectSchema.parse({ ...item.project, ...changes });
      if (Buffer.byteLength(JSON.stringify(item.project)) > 2 * 1024 ** 2) throw new Error('更新后快照超过 2 MiB。');
      item.reuseCache = reuseCache; item.updatedAt = new Date().toISOString();
      item.message = '已更新此等待任务的输出参数。';
      await this.save(state);
    });
  }
  async setSchedule(id: string, rawScheduledAt: string | null) {
    z.string().uuid().parse(id);
    const scheduledAt = rawScheduledAt === null ? null : z.string().datetime().parse(rawScheduledAt);
    await this.transact(async (state) => {
      const item = state.items.find((entry) => entry.id === id);
      if (!item || item.state !== 'queued') throw new Error('只能调整等待任务的定时开始。');
      if (scheduledAt && Date.parse(scheduledAt) < Date.now() - 1000) throw new Error('定时开始必须是当前时间或未来时间。');
      item.scheduledAt = scheduledAt;
      item.message = scheduledAt ? `已设置定时开始：${new Date(scheduledAt).toLocaleString('zh-CN')}` : '已取消定时开始，等待明确开始。';
      item.updatedAt = new Date().toISOString(); await this.save(state);
    });
  }
  async forget(id: string) {
    z.string().uuid().parse(id);
    await this.transact(async (state) => {
      const item = state.items.find((entry) => entry.id === id); if (!item || item.state === 'running' || item.state === 'queued') throw new Error('只允许移除已结束记录。');
      state.items = state.items.filter((entry) => entry.id !== id); await this.save(state);
    });
  }
  /** 仅在当前实例未运行且无其他持有运行锁时识别旧 running。锁遗留不自动删除。 */
  async recover() {
    if (this.executing) return;
    this.lockState = await this.inspectLock();
    if (this.lockState === 'alive' || this.lockState === 'unknown') return;
    await this.transact(async (state) => {
      this.lockState = await this.inspectLock();
      if (this.lockState === 'alive' || this.lockState === 'unknown') return;
      let changed = false;
      for (const item of state.items) if (item.state === 'running') { item.state = 'interrupted'; item.message = '旧运行记录需要核对；不会自动重跑。'; item.updatedAt = new Date().toISOString(); changed = true; }
      if (changed) await this.save(state);
    });
  }
  async releaseAbandonedLock() {
    await this.transact(async (state) => {
      if (this.executing || await this.inspectLock() !== 'abandoned') throw new Error('只有已核实进程不存在的运行锁才能明确释放。');
      for (const item of state.items) if (item.state === 'running') { item.state = 'interrupted'; item.message = '旧运行记录需要核对；不会自动重跑。'; item.updatedAt = new Date().toISOString(); }
      await this.save(state);
      if (await this.inspectLock() !== 'abandoned') throw new Error('锁状态已变化，请重新检查。');
      await rm(path.join(this.directory, 'runner.lock')); this.lockState = 'free';
    });
  }
  async run(signal?: AbortSignal, rawConcurrency: 1 | 2 = 1, dueOnly = false): Promise<void> {
    if (this.executing) throw new Error('队列已在执行。');
    const maximum = z.union([z.literal(1), z.literal(2)]).parse(rawConcurrency);
    signal?.throwIfAborted(); const abort = () => { void this.stop(); }; signal?.addEventListener('abort', abort);
    this.executing = true;
    this.stopped = false;
    const lock = path.join(this.directory, 'runner.lock'); let handle;
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      try { handle = await open(lock, 'wx', 0o600); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('队列运行锁仍存在；不能并发运行或自动移除异常锁。'); throw error; }
      await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })); this.lockState = 'alive';
      while (!this.stopped && !signal?.aborted) {
        const batch = await this.transact(async (state) => {
          const now = Date.now();
          const waiting = state.items
            .filter((entry) => dueOnly ? isScheduledRenderDue(entry, now) : entry.state === 'queued')
            .sort((a, b) => b.priority - a.priority);
          if (!waiting.length) return [];
          const rawAdmission = maximum === 2 ? await this.capacity(waiting.slice(0, 2).map((entry) => entry.project)) : 1;
          const admission = queueAdmissionSchema.parse(typeof rawAdmission === 'number' ? { maximum, effective: rawAdmission, checkedAt: new Date().toISOString(), reasons: [maximum === 1 ? 'selected-serial' : 'unreported'] } : { ...rawAdmission, maximum });
          this.concurrency = admission.effective;
          if (this.stopped || signal?.aborted) return [];
          const next = waiting.slice(0, this.concurrency);
          for (const item of next) {
            item.admission = admission;
            item.state = 'running'; item.message = maximum === 2 && this.concurrency === 1 ? '资源检查采用串行，正在检查并渲染本地素材。' : '正在检查并渲染本地素材。'; item.updatedAt = new Date().toISOString();
            this.active.set(item.id, new AbortController());
          }
          await this.save(state); return structuredClone(next);
        });
        if (!batch.length) break;
        // 一批全部收束后重新读优先级及资源；失败先停止其他在途项，不再派发。
        const results = await Promise.allSettled(batch.map(async (item) => {
          const controller = this.active.get(item.id)!;
          if (this.stopped || signal?.aborted) controller.abort();
          let percent = 0;
          try {
            const result = await this.render({ id: item.id, project: item.project, mode: item.mode, reuseCache: item.reuseCache, signal: controller.signal, progress: (value) => { percent = Math.max(percent, Math.min(99, Math.floor(value))); } });
            await this.finish(item.id, 'done', 100, item.mode === 'production' ? '已审核快照的制作 MP4 已完成；后续编辑不更新此成片。' : '本地 MP4 已完成，未补制作审核。', result?.cache);
          } catch {
            const cancelled = controller.signal.aborted; await this.stop();
            await this.finish(item.id, cancelled ? 'cancelled' : 'failed', percent, cancelled ? '已取消当前渲染，其余项目等待再次明确开始。' : '本地渲染失败，请检查素材、磁盘和资源；已停止后续派发。');
          } finally { this.active.delete(item.id); }
        }));
        if (results.some((result) => result.status === 'rejected')) throw new Error('队列终态保存失败，保留现场，请核对磁盘记录。');
      }
    } finally {
      this.executing = false;
      signal?.removeEventListener('abort', abort);
      this.active.clear();
      if (handle) { await handle.close(); await rm(lock); }
      this.publish(await this.overview());
    }
  }
  private finish(id: string, status: 'done' | 'failed' | 'cancelled', percent: number, message: string, cache?: QueueRenderResult['cache']) {
    return this.transact(async (state) => {
      const item = state.items.find((entry) => entry.id === id)!;
      const now = Date.now();
      const updatedAt = new Date(now).toISOString();
      Object.assign(item, { state: status, percent, message, ...(cache ? { cache } : {}), updatedAt });
      if (status !== 'done') {
        // 同批到期项恢复为手动等待，避免下一次轮询绕过停止操作。
        for (const pending of state.items) {
          if (!isScheduledRenderDue(pending, now)) continue;
          pending.scheduledAt = null;
          pending.updatedAt = updatedAt;
          pending.message = '上次渲染已停止，请重新设置定时或手动开始。';
        }
      }
      await this.save(state);
    });
  }
  async completed(id: string): Promise<boolean> { return (await this.overview()).items.some((item) => item.id === id && item.state === 'done'); }
}
