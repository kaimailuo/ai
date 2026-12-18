import type { Project } from '../shared/project';
import { productionWorkflowNext } from '../shared/production-run';
import { productionReviewState } from '../shared/production';

export interface ModelQueueItem {
  order: number;
  id: string;
  source: string;
  stage: 'rewrite' | 'storyboard' | 'images' | 'speech';
  project: Project;
}

export function modelQueueStage(project: Project): ModelQueueItem['stage'] | null {
  const { target, step } = productionWorkflowNext(project);
  if (target !== 'generate' || step === 'export' || step === 'captions') return null;
  return step;
}

export function modelQueueReviewed(item: ModelQueueItem, project: Project): boolean {
  if (item.stage === 'rewrite') return project.rewriteHistory.some(entry => entry.source !== 'review' && entry.original === item.project.script && entry.rewritten === project.script);
  return productionReviewState(project, item.stage) === 'approved';
}

// IndexedDB 的同表写事务串行化入队去重、容量检查及删除。数据库按桌面档案隔离。
async function queueDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('yingxu-model-queue', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('items', { keyPath: 'order', autoIncrement: true });
      store.createIndex('source', 'source', { unique: true });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function modelQueueItems(change?: (items: ModelQueueItem[], store: IDBObjectStore) => void): Promise<ModelQueueItem[]> {
  const db = await queueDatabase();
  try {
    return await new Promise<ModelQueueItem[]>((resolve, reject) => {
      const tx = db.transaction('items', change ? 'readwrite' : 'readonly');
      const store = tx.objectStore('items');
      const read = store.getAll();
      let result: ModelQueueItem[] = [];
      let failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('生成队列操作未保存。'));
      read.onsuccess = () => {
        result = read.result;
        if (!change) return;
        try {
          change(result, store);
          const updated = store.getAll();
          updated.onsuccess = () => { result = updated.result; };
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  } finally { db.close(); }
}

export function enqueueModelProject(project: Project, source: string) {
  const stage = modelQueueStage(project);
  if (!stage) throw new Error('请确认计划，并定位需要模型生成的阶段。');
  return modelQueueItems((items, store) => {
    if (items.some(item => item.source === source || item.id === source)) throw new Error('此项目已在生成队列中。');
    if (items.length >= 20) throw new Error('生成队列已满，请先处理等待项。');
    store.add({ id: crypto.randomUUID(), project, source, stage });
  });
}

export function removeModelItem(item: ModelQueueItem) {
  return modelQueueItems((items, store) => {
    if (!items.some(entry => entry.order === item.order && entry.id === item.id)) throw new Error('队列已改变，请刷新。');
    store.delete(item.order);
  });
}
