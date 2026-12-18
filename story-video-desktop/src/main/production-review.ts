import { randomUUID } from 'node:crypto';
import { projectSchema, type Project } from '../shared/project';
import { productionReviewProblems, productionReviewSchema, productionReviewSnapshot, productionReviewStageSchema, type ProductionReview, type ProductionReviewStage } from '../shared/production';
import { mediaCheckErrors, mediaCheckLabel, type MediaCheckItem, type MediaCheckReport } from '../shared/media-check';
import { checkProjectMedia } from './media-check';

interface ReviewOptions {
  signal: AbortSignal;
  checkMedia?: (project: Project, options: { signal: AbortSignal; kinds: readonly MediaCheckItem['kind'][] }) => Promise<MediaCheckReport>;
}

export interface ProductionReviewRuntime {
  busy(): boolean;
  start(controller: AbortController): void;
  finish(): void;
}

/** 同步占用应用现有互斥，在首次 await 之前阻止第二个审核或生成入口进入。 */
export async function runProductionReviewTask(raw: unknown, rawStage: unknown, runtime: ProductionReviewRuntime, checkMedia?: ReviewOptions['checkMedia']): Promise<ProductionReview> {
  if (runtime.busy()) throw new Error('已有任务正在进行，请先等待完成或取消后再审核。');
  const stage = productionReviewStageSchema.parse(rawStage);
  const controller = new AbortController();
  runtime.start(controller);
  try { return await reviewProduction(raw, stage, { signal: controller.signal, checkMedia }); }
  finally { runtime.finish(); }
}

/** 由 IPC 在取得现有主进程互斥后调用。只读核验，不调用模型、不采用候选、不自行写入项目。 */
export async function reviewProduction(raw: unknown, rawStage: ProductionReviewStage, options: ReviewOptions): Promise<ProductionReview> {
  const project = projectSchema.parse(raw);
  const stage = productionReviewStageSchema.parse(rawStage);
  options.signal.throwIfAborted();
  const problems = productionReviewProblems(project, stage);
  if (problems.length) throw new Error(problems.join('\n'));
  if (stage !== 'storyboard' && stage !== 'captions') {
    const kinds: MediaCheckItem['kind'][] = [];
    if (requiresPictures(project, stage)) kinds.push('image', 'video');
    if (requiresSpeech(project, stage)) kinds.push(project.narrationMode === 'scenes' ? 'speech' : 'narration');
    if (stage === 'export') kinds.push(project.narrationMode === 'scenes' ? 'narration' : 'speech', 'bgm', 'soundEffect', 'captions');
    const report = await (options.checkMedia ?? checkProjectMedia)(project, { signal: options.signal, kinds });
    const failures = productionMediaProblems(project, report, stage);
    if (failures.length) throw new Error(failures.join('\n'));
  }
  options.signal.throwIfAborted();
  return productionReviewSchema.parse({ id: randomUUID(), approvedAt: new Date().toISOString(), snapshot: productionReviewSnapshot(project, stage) });
}

function requiresPictures(project: Project, stage: ProductionReviewStage) {
  return stage !== 'speech' || !project.production?.setup.speechFirst;
}

function requiresSpeech(project: Project, stage: ProductionReviewStage) {
  return stage !== 'images' || !!project.production?.setup.speechFirst;
}

/** 第二个媒体阶段复核前一个阶段的文件，最终预检仍覆盖全部启用素材。 */
export function productionMediaProblems(project: Project, report: MediaCheckReport, stage: 'images' | 'speech' | 'export'): string[] {
  const required: { kind: MediaCheckItem['kind']; sceneId?: string; path: string | null }[] = [
    ...(requiresPictures(project, stage) ? project.scenes.map((scene) => scene.video ? { kind: 'video' as const, sceneId: scene.id, path: scene.video.path } : { kind: 'image' as const, sceneId: scene.id, path: scene.imagePath }) : []),
    ...(requiresSpeech(project, stage) ? project.narrationMode === 'scenes'
      ? project.scenes.map((scene) => ({ kind: 'speech' as const, sceneId: scene.id, path: scene.speech?.path ?? null }))
      : [{ kind: 'narration' as const, sceneId: undefined, path: project.narrationPath }] : []),
    ...(stage === 'export' && project.bgmPath ? [{ kind: 'bgm' as const, path: project.bgmPath }] : []),
    ...(stage === 'export' ? project.scenes.flatMap((scene) => (scene.soundEffects ?? []).map((effect) => ({ kind: 'soundEffect' as const, sceneId: scene.id, path: effect.path }))) : []),
    ...(stage === 'export' && project.captions ? project.scenes.map((scene) => ({ kind: 'captions' as const, sceneId: scene.id, path: null })) : []),
  ];
  const failures = required.flatMap((expected) => {
    const item = report.items.find((entry) => entry.kind === expected.kind && entry.sceneId === expected.sceneId && entry.path === expected.path);
    return item?.active && item.status === 'ok' ? [] : [item ? `${mediaCheckLabel(item)}：${item.messages.join('；') || '素材未确认可用。'}` : '素材检查结果不完整，请重新审核。'];
  });
  if (!report.canExport) failures.push(mediaCheckErrors(report) || '素材检查未通过。');
  return failures;
}
