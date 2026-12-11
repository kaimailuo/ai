/** 将取消覆盖到保存检查点与 IPC 提交之间；不缓存、不重发生成请求。 */
export class PreparedTask {
  private cancelled = false;
  private submitted = false;
  private started = false;

  constructor(readonly id: string) {}

  get isCancelled(): boolean { return this.cancelled; }

  async cancel(send: (id: string) => Promise<void>): Promise<void> {
    this.cancelled = true;
    if (this.submitted) await send(this.id);
  }

  async run<T>(checkpoint: () => Promise<string>, submit: (workspaceId: string) => Promise<T>): Promise<T | null> {
    if (this.started) throw new Error('同一任务不能重复提交。');
    this.started = true;
    if (this.cancelled) return null;
    const workspaceId = await checkpoint();
    if (this.cancelled) return null;
    // 此处到 submit 调用之间没有 await，取消事件不会插入二者之间。
    this.submitted = true;
    return submit(workspaceId);
  }
}

/** 同步标记所有渲染端准备任务取消，再等待取消回执；不重发、不清除成功候选。 */
export class TaskCancellationScope {
  private readonly callbacks = new Set<() => Promise<void>>();

  track(cancel: () => Promise<void>): () => void {
    this.callbacks.add(cancel);
    return () => { this.callbacks.delete(cancel); };
  }

  async stop(): Promise<void> {
    // 调用回调在首个 await 前完成，覆盖检查点尚未完成而主进程还没有任务的窗口。
    const requests = [...this.callbacks].map((cancel) => {
      try { return cancel(); } catch { return Promise.reject(new Error('取消回调失败')); }
    });
    const results = await Promise.allSettled(requests);
    if (results.some((result) => result.status === 'rejected')) throw new Error('部分取消请求未确认，请核对实际任务状态。');
  }
}

/** 每镜保留最新成功候选；失败独立展示，不挤掉此前的成功结果。 */
export function mergeCandidateItems<T extends { sceneId: string; ok: boolean }>(previous: T[], incoming: T[]): T[] {
  const next = new Map(incoming.map((item) => [item.sceneId, item]));
  return [...previous.filter((item) => {
    const replacement = next.get(item.sceneId);
    return !replacement || (!replacement.ok && item.ok);
  }), ...incoming];
}
