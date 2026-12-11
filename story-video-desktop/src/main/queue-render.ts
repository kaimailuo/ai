import { mkdir, lstat } from 'node:fs/promises';
import path from 'node:path';
import { exportVideo } from './exporter';
import type { QueueRender } from './render-queue';
import { z } from 'zod';
import { prepareProductionExport } from './production-export';
import type { RecoveryStore } from './recovery-store';

export function queueOutput(directory: string, id: string): string { return path.join(directory, 'outputs', `${z.string().uuid().parse(id)}.mp4`); }
export function queueRenderer(directory: string, store?: RecoveryStore): QueueRender {
  return async ({ id, project, mode = 'manual', reuseCache = false, signal, progress }) => {
    const file = queueOutput(directory, id);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    try { await lstat(file); throw new Error('该队列输出已存在，保留现场，不重复覆盖。'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const prepared = await prepareProductionExport(project, mode, { signal });
    if (!prepared.ready) throw new Error('制作审核或本地素材检查未通过。');
    const task = store ? await store.begin('mp4', 1, undefined, prepared.context, id) : null;
    const cache = { reused: 0, saved: 0, unavailable: 0 };
    try {
      await exportVideo({ project, outputPath: file, signal, onProgress: progress,
        ...(reuseCache ? { cacheDirectory: path.join(directory, 'production-cache-v1') } : {}),
        onPhase: async (phase) => { if (store && task) await store.phase(task, phase); },
        onCache: (event) => { cache[event.result]++; },
      });
      if (store && task) { await store.item(task, { kind: 'mp4', path: file }); await store.finish(task, 'done'); }
      return { cache };
    } catch (error) {
      if (store && task) await store.finish(task, signal.aborted ? 'cancelled' : 'failed').catch(() => store.noteWriteFailure());
      throw error;
    }
  };
}
