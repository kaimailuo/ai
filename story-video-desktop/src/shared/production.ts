import { z } from 'zod';
import { sceneImageMatches } from './visual-library';
import { imageSizes } from './images';
import { planText } from './text-plan';
import type { Project } from './project';
import { speechClipMatches } from './speech';
import { compileProjectCaptions } from './captions';
import { transitionSchema } from './camera';
import { categorySchema } from './categories';
import { podcastSchema, speechVoiceForSpeaker } from './podcast';

export const productionSteps = ['rewrite', 'storyboard', 'images', 'speech', 'captions', 'export'] as const;
export type ProductionStep = typeof productionSteps[number];
export const productionStepLabels: Record<ProductionStep, string> = {
  rewrite: '文案', storyboard: '分镜', images: '图片', speech: '配音', captions: '字幕', export: '预检与导出',
};

/** 对齐源应用的执行入口；仍受本地候选采用和人工审核门槛约束。 */
export const productionExecutionModeSchema = z.enum(['auto', 'semi_auto', 'direct']).default('semi_auto');
export type ProductionExecutionMode = z.infer<typeof productionExecutionModeSchema>;
export const materialSources = ['ai', 'footage', 'local', 'external'] as const;
export const materialSourceLabels = { ai: 'AI 生图', footage: '实拍素材（本地视频）', local: '本地素材相册', external: '外部出图（手动导入）' };

export const productionSetupSchema = z.object({
  executionMode: productionExecutionModeSchema,
  previewScript: z.boolean().optional(),
  materialSource: z.enum(materialSources).optional(),
  speechFirst: z.boolean().optional(),
  textMode: z.enum(['original', 'rewrite']),
  style: z.string().max(700),
  instructions: z.string().max(1000),
  imageSize: z.enum(imageSizes),
  motion: z.enum(['still', 'zoom']),
}).strict();
export type ProductionSetup = z.infer<typeof productionSetupSchema>;

// 只保存用户的制作设置；服务地址、Key、配置读取结果不属于项目数据。
export const productionInputSchema = z.object({
  title: z.string().trim().min(1, '请填写作品名称。').max(100),
  category: categorySchema,
  script: z.string().max(30000).refine((value) => Boolean(value.trim()), '请填写视频文案。'),
  aspect: z.enum(['portrait', 'landscape']),
  resolution: z.enum(['720p', '1080p']),
  transition: transitionSchema,
  captions: z.boolean(),
  narrationMode: z.enum(['global', 'scenes']),
  narrationPath: z.string().min(1).max(4096).nullable(),
  voice: z.string().trim().max(200),
  speed: z.number().min(0.25).max(4),
  bgmPath: z.string().min(1).max(4096).nullable(),
  bgmVolume: z.number().min(0).max(1),
  setup: productionSetupSchema,
  podcast: podcastSchema.optional(),
}).strict();
export type ProductionInput = z.infer<typeof productionInputSchema>;

export const productionReviewStages = ['storyboard', 'images', 'speech', 'captions', 'export'] as const;
export type ProductionReviewStage = typeof productionReviewStages[number];
const speechFirstStages = ['storyboard', 'speech', 'images', 'captions', 'export'] as const;
export function reviewOrder(setup?: ProductionSetup): readonly ProductionReviewStage[] {
  return setup?.speechFirst ? speechFirstStages : productionReviewStages;
}
export function nextReviewStep(project: Project, stage: ProductionReviewStage): ProductionStep {
  const order = reviewOrder(project.production?.setup);
  return order[order.indexOf(stage) + 1] ?? 'export';
}
export const productionReviewStageSchema = z.enum(productionReviewStages);
export const productionReviewSchema = z.object({
  id: z.string().uuid(), approvedAt: z.string().datetime(),
  // 有界、确定性依赖快照，不含预览、模型配置或运行中的任务。
  snapshot: z.string().min(1).max(2_000_000),
}).strict();
export type ProductionReview = z.infer<typeof productionReviewSchema>;
const returnNoteSchema = z.object({ stage: productionReviewStageSchema, at: z.string().datetime(), reason: z.string().trim().min(1).max(300) }).strict();

export const productionSchema = z.object({
  version: z.literal(1),
  setup: productionSetupSchema,
  activeStep: z.enum(productionSteps),
  scriptCheck: z.object({ script: z.string().max(30000), category: categorySchema, instructions: z.string().max(2000),
    at: z.string().datetime(), source: z.enum(['manual', 'review', 'rewrite']) }).strict().optional(),
  returnNotes: z.array(returnNoteSchema).max(productionReviewStages.length).optional(),
  plan: z.object({
    id: z.string().uuid(),
    createdAt: z.string().datetime(),
    input: productionInputSchema,
  }).strict(),
  reviews: z.object({
    storyboard: productionReviewSchema.optional(), images: productionReviewSchema.optional(), speech: productionReviewSchema.optional(),
    captions: productionReviewSchema.optional(), export: productionReviewSchema.optional(),
  }).strict().optional(),
  execution: z.object({
    id: z.string().uuid(), planId: z.string().uuid(), state: z.enum(['active', 'paused']), updatedAt: z.string().datetime(),
    queueId: z.string().uuid().optional(),
  }).strict().optional(),
}).strict();
export type Production = z.infer<typeof productionSchema>;

export const exportModeSchema = z.enum(['production', 'manual']);
export type ExportMode = z.infer<typeof exportModeSchema>;
export const productionExportContextSchema = z.object({
  mode: exportModeSchema, snapshot: z.string().min(1).max(2_000_000),
  planId: z.string().uuid().optional(), preflightId: z.string().uuid().optional(),
}).strict();
export type ProductionExportContext = z.infer<typeof productionExportContextSchema>;

function captionSnapshot(project: Project) {
  return project.scenes.map((scene) => {
    const timeline = scene.subtitleTimeline;
    return { id: scene.id, text: scene.text, duration: scene.duration, timeline: timeline ? {
      sourceText: timeline.sourceText, sourceSpeechId: timeline.sourceSpeechId, sourceMode: timeline.sourceMode,
      timing: timeline.timing, cues: timeline.cues.map(({ id, text, start, end }) => ({ id, text, start, end })),
    } : null };
  });
}

/** 只描述当前输出依赖；不是文件哈希，也不意味着磁盘上的素材未变。 */
export function productionOutputSnapshot(project: Project): string {
  return JSON.stringify({
    aspect: project.aspect, resolution: project.resolution, transition: project.transition, captions: project.captions,
    mode: project.narrationMode ?? 'global', narration: project.narrationMode === 'scenes' ? null : project.narrationPath,
    bgm: project.bgmPath, bgmVolume: project.bgmVolume,
    ...(project.audioEdit ? { audioEdit: project.audioEdit } : {}),
    scenes: project.scenes.map((scene) => ({
      id: scene.id, text: scene.text, image: scene.imagePath, duration: scene.duration, motion: scene.motion,
      ...(scene.speaker ? { speaker: scene.speaker } : {}),
      ...(scene.camera ? { camera: scene.camera } : {}),
      ...(!scene.video && scene.imageCrop ? { imageCrop: scene.imageCrop } : {}),
      ...(scene.video ? { video: scene.video } : {}),
      ...(scene.soundEffects?.length ? { soundEffects: scene.soundEffects } : {}),
      speech: project.narrationMode === 'scenes' && scene.speech ? {
        id: scene.speech.id, path: scene.speech.path, text: scene.speech.text, duration: scene.speech.duration,
        ...(scene.speech.localWaveHash ? { localWaveHash: scene.speech.localWaveHash } : {}),
        ...(scene.speechFade ? { fade: scene.speechFade } : {}),
      } : null,
    })),
    ...(project.podcast ? { podcast: project.podcast } : {}),
    subtitles: project.captions ? captionSnapshot(project) : null,
    ...(project.captionStyle ? { captionStyle: project.captionStyle } : {}),
    ...(project.watermark ? { watermark: project.watermark } : {}),
  });
}

export function productionExportProblems(project: Project): string[] {
  if (productionPlanState(project) !== 'planned') return ['请先确认或更新制作计划，或明确选择手动导出。'];
  const stage = reviewOrder(project.production?.setup).find((item) => productionReviewState(project, item) !== 'approved');
  return stage ? [stage === 'export' ? '请先完成导出预检。' : `请先完成${productionStepLabels[stage]}审核。`] : [];
}

export function productionRepairStep(project: Project): ProductionStep {
  if (needsScriptCheck(project) || needsCheckedRewrite(project)) return 'rewrite';
  return reviewOrder(project.production?.setup).find((stage) => productionReviewState(project, stage) !== 'approved') ?? 'export';
}

export function productionInput(project: Project): ProductionInput {
  return {
    title: project.title, category: project.category, script: project.script,
    aspect: project.aspect, resolution: project.resolution, transition: project.transition, captions: project.captions,
    narrationMode: project.narrationMode ?? (project.narrationPath ? 'global' : 'scenes'), narrationPath: project.narrationPath,
    voice: project.speechOptions?.voice ?? '', speed: project.speechOptions?.speed ?? 1,
    ...(project.podcast ? { podcast: project.podcast } : {}),
    bgmPath: project.bgmPath, bgmVolume: project.bgmVolume,
    setup: project.production?.setup ?? { executionMode: 'semi_auto', textMode: 'original', style: '', instructions: '', imageSize: '1024x1024', motion: project.scenes[0].motion },
  };
}

export function productionInstructions(setup: ProductionSetup | undefined): string {
  if (!setup) return '';
  return [setup.style.trim() ? `统一画风：${setup.style.trim()}` : '', setup.instructions.trim()].filter(Boolean).join('\n');
}

export function needsScriptCheck(project: Project): boolean {
  const setup = project.production?.setup;
  if (setup?.executionMode !== 'auto' || !setup.previewScript) return false;
  const check = project.production?.scriptCheck;
  return !check || check.script !== project.script || check.category !== project.category || check.instructions !== productionInstructions(setup);
}

/** 比较正文与依次拼接的配音稿，忽略排版空白，保留标点与数字。 */
export function firstScriptDifference(project: Pick<Project, 'script' | 'scenes'>) {
  const compact = (value: string) => Array.from(value.replace(/\s+/gu, ''));
  const script = compact(project.script);
  const lines = project.scenes.map(scene => compact(scene.text));
  const narration = lines.flat();
  let offset = 0;
  while (offset < script.length && script[offset] === narration[offset]) offset++;
  if (offset === script.length && offset === narration.length) return null;
  let end = 0;
  const index = lines.findIndex(line => { end += line.length; return end > offset; });
  const excerpt = (text: string[]) => text.slice(offset, offset + 26).join('') || '已结束';
  return { sceneIndex: index < 0 ? lines.length - 1 : index, position: offset + 1, script: excerpt(script), narration: excerpt(narration) };
}

export function needsCheckedRewrite(project: Project): boolean {
  const production = project.production;
  return production?.setup.executionMode === 'auto' && !!production.setup.previewScript && production.setup.textMode === 'rewrite'
    && (needsScriptCheck(project) || production.scriptCheck?.source !== 'rewrite');
}

/** 仅在明确保留原稿或采用候选时记录。改写只能继承已核对过的原稿。 */
export function recordScriptCheck(project: Project, source: 'manual' | 'review' | 'rewrite', text: string, at: string) {
  const production = project.production;
  if (!production || production.setup.executionMode !== 'auto' || !production.setup.previewScript) return production;
  if (source === 'rewrite' && needsScriptCheck(project)) return production;
  if (source === 'manual' && text !== project.script) throw new Error('文案已改变，请重新核对。');
  return { ...production, scriptCheck: { source, script: text, category: project.category, instructions: productionInstructions(production.setup), at } };
}

export interface ProductionPlanRow {
  step: ProductionStep;
  requests: number | null;
  detail: string;
}

/** 纯本地计划，不联网；null 是无法提前确定，不是零调用。 */
export function planProduction(raw: ProductionInput): ProductionPlanRow[] {
  const input = productionInputSchema.parse(raw);
  const direct = input.setup.executionMode === 'direct';
  const source = input.setup.materialSource ?? 'ai';
  const rewrite = !direct && input.setup.textMode === 'rewrite';
  const preview = input.setup.executionMode === 'auto' && input.setup.previewScript;
  const rows: ProductionPlanRow[] = [
    { step: 'rewrite', requests: (preview ? 1 : 0) + (rewrite ? planText(input.script, 'rewrite').length : 0),
      detail: (preview ? '先预审文案，可人工核对或明确发送一次全文审核请求。' : '') + (rewrite ? '发送原文、类别及补充要求。采用后重新计算分镜计划。' : '保留原文，不调用改写模型。') },
    { step: 'storyboard', requests: direct ? 0 : rewrite ? null : planText(input.script, 'storyboard').length, detail: direct ? '本地规则分句按空行分镜，保留段内换行与句末标点。分镜仍需人工核对。' : rewrite ? '改写后长度未知，采用改写后再确认分段数与调用上限。' : '发送文案、类别及统一画风／补充要求；每段最多 600 UTF-16 字符，结果先审核。' },
    { step: 'images', requests: source === 'ai' ? null : 0, detail: source === 'ai'
      ? `分镜采用后按实际镜数及缺图范围另行确认；每镜一次，尺寸 ${input.setup.imageSize}，只发送绘图提示词。`
      : materialSourceLabels[source] + '。请逐镜核对采用的画面，已有素材继续保留。' },
    { step: 'speech', requests: input.narrationMode === 'scenes' ? null : 0, detail: input.narrationMode === 'scenes' ? `分镜采用后按实际镜数另行确认；${input.podcast?.enabled ? '双人播客按主持人／主讲人分别发送 voice 标识；' : ''}发送各镜配音稿、音色和语速，需返回完整 PCM16 WAV。` : '使用已导入全片配音，不调用配音模型；从头播放，短补静音、长截断。' },
    { step: 'captions', requests: 0, detail: input.captions ? '本地估算及手动核对，不是 ASR 自动对齐；字幕确认后再预检。' : 'MP4 不烧录字幕；独立 SRT 仍需校验时间轴。' },
    { step: 'export', requests: 0, detail: '本地素材检查、选择保存位置后导出 MP4；不会调用生成模型。' },
  ];
  const order: ProductionStep[] = ['rewrite', ...reviewOrder(input.setup)];
  return rows.sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
}

export function applyProductionPlan(project: Project, raw: ProductionInput, id: string, createdAt: string): Project {
  const input = productionInputSchema.parse(raw);
  if (input.narrationPath !== project.narrationPath) throw new Error('全片配音引用已改变，请重新打开制作设置。');
  const production = productionSchema.parse({ version: 1, setup: input.setup, activeStep: input.setup.executionMode !== 'direct' && (input.setup.textMode === 'rewrite' || input.setup.previewScript) ? 'rewrite' : 'storyboard', plan: { id, createdAt, input },
    ...(project.production?.scriptCheck ? { scriptCheck: project.production.scriptCheck } : {}),
    ...(project.production?.returnNotes ? { returnNotes: project.production.returnNotes } : {}),
    ...(project.production?.reviews ? { reviews: project.production.reviews } : {}), ...(project.production?.execution ? { execution: project.production.execution } : {}) });
  // 不替换任何分镜、素材、字幕、候选或全片音频引用；不触发生成。
  return {
    ...project, title: input.title, category: input.category, script: input.script,
    aspect: input.aspect, resolution: input.resolution, transition: input.transition, captions: input.captions,
    narrationMode: input.narrationMode, speechOptions: { voice: input.voice, speed: input.speed },
    ...(input.podcast ? { podcast: input.podcast } : {}),
    bgmPath: input.bgmPath, bgmVolume: input.bgmVolume, production,
  };
}

/** 计划确认不是调用授权，也不是任务执行状态；项目变化不能继承旧计划。 */
export function productionPlanState(project: Project): 'unplanned' | 'planned' | 'stale' {
  if (!project.production) return 'unplanned';
  const current = productionInputSchema.safeParse(productionInput(project));
  return current.success && JSON.stringify(current.data) === JSON.stringify(project.production.plan.input) ? 'planned' : 'stale';
}

/** 分镜内容与顺序属于上游；配音自动调整的镜头时长不反向使分镜审核过期。 */
export function productionReviewSnapshot(project: Project, stage: ProductionReviewStage): string {
  const production = project.production;
  if (!production) throw new Error('请先创建制作计划。');
  if (stage === 'storyboard') return JSON.stringify({
    script: project.script, category: project.category, executionMode: production.setup.executionMode, textMode: production.setup.textMode,
    instructions: productionInstructions(production.setup),
    ...(project.visualLibrary ? { visualLibrary: project.visualLibrary, selections: project.scenes.map(({ id, characterIds, promptTemplateId }) => ({ id, characterIds, promptTemplateId })) } : {}),
    ...(project.podcast ? { podcast: project.podcast } : {}),
    scenes: project.scenes.map(({ id, text, description, prompt, speaker }) => ({ id, text, description: description ?? '', prompt, ...(speaker ? { speaker } : {}) })),
  });
  if (stage === 'images') return JSON.stringify({
    ...(production.setup.speechFirst ? { speech: production.reviews?.speech?.id ?? null } : { storyboard: production.reviews?.storyboard?.id ?? null }),
    size: production.setup.imageSize, aspect: project.aspect,
    ...(production.setup.materialSource && production.setup.materialSource !== 'ai' ? { materialSource: production.setup.materialSource } : {}),
    scenes: project.scenes.map((scene) => {
      const version = scene.imageVersions?.find((item) => item.path === scene.imagePath);
      return { id: scene.id, path: scene.imagePath, ...(scene.video ? { video: scene.video } : { imageCrop: scene.imageCrop }), version: version ? { id: version.id, prompt: version.prompt, source: version.source, size: version.size, ...(version.visualContext ? { visualContext: version.visualContext } : {}) } : null };
    }),
  });
  if (stage === 'captions') return JSON.stringify({
    ...(production.setup.speechFirst ? { images: production.reviews?.images?.id ?? null } : { speech: production.reviews?.speech?.id ?? null }), enabled: project.captions,
    ...(project.captionStyle ? { style: project.captionStyle } : {}),
    // 不烧录时也记录当前字幕编辑，重新启用时必须明确重审。
    mode: project.narrationMode ?? 'global', scenes: captionSnapshot(project),
  });
  if (stage === 'export') return JSON.stringify({
    captions: production.reviews?.captions?.id ?? null, output: productionOutputSnapshot(project),
  });
  return JSON.stringify({
    ...(production.setup.speechFirst ? { storyboard: production.reviews?.storyboard?.id ?? null } : { images: production.reviews?.images?.id ?? null }),
    ...(project.audioEdit ? { audioEdit: project.audioEdit } : {}),
    mode: project.narrationMode ?? 'global', narration: project.narrationMode === 'scenes' ? null : project.narrationPath,
    options: project.narrationMode === 'scenes' ? { voice: project.speechOptions?.voice.trim() ?? '', speed: project.speechOptions?.speed ?? 1, podcast: project.podcast ?? null } : null,
    scenes: project.scenes.map((scene) => {
      const clip = project.narrationMode === 'scenes' ? scene.speech : null;
      return { id: scene.id, text: scene.text, duration: scene.duration, speech: clip ? {
        id: clip.id, path: clip.path, text: clip.text.trim(), voice: clip.voice, speed: clip.speed, duration: clip.duration, model: clip.model,
        ...(clip.localWaveHash ? { localWaveHash: clip.localWaveHash } : {}),
        ...(scene.speechFade ? { fade: scene.speechFade } : {}),
      } : null };
    }),
  });
}

export function productionReviewState(project: Project, stage: ProductionReviewStage): 'pending' | 'approved' | 'stale' {
  const record = project.production?.reviews?.[stage];
  if (!record) return 'pending';
  if (needsScriptCheck(project) || needsCheckedRewrite(project)) return 'stale';
  if (project.production?.returnNotes?.some((note) => note.stage === stage)) return 'stale';
  const previous = previousReview(project, stage);
  if (previous && productionReviewState(project, previous) !== 'approved') return 'stale';
  return record.snapshot === productionReviewSnapshot(project, stage) ? 'approved' : 'stale';
}

/** 审核只针对已采用内容；候选是否成功、导航到哪一步均不能替代审核。 */
export function productionReviewProblems(project: Project, stage: ProductionReviewStage): string[] {
  if (productionPlanState(project) !== 'planned') return ['请先确认或更新制作计划。'];
  if (needsScriptCheck(project)) return ['请先完成文案预审。'];
  if (needsCheckedRewrite(project)) return ['请先采用改写，或将文案处理调整为保留原文。'];
  const previous = previousReview(project, stage);
  if (previous && productionReviewState(project, previous) !== 'approved') return [`请先完成${productionStepLabels[previous]}审核。`];
  if (stage === 'export') return [];
  if (stage === 'captions') {
    if (!project.captions) return [];
    try { compileProjectCaptions(project); return []; }
    catch (error) { return [error instanceof Error ? error.message : '字幕时间轴无效。']; }
  }
  if (stage === 'storyboard') return project.scenes.flatMap((scene, index) => scene.text.trim() ? [] : [`分镜 ${index + 1} 的配音稿为空，请先核对分镜。`]);
  if (stage === 'images') return project.scenes.flatMap((scene, index) => {
    if (scene.video) return [];
    if (!scene.imagePath) return [`分镜 ${index + 1} 尚未采用图片。`];
    const version = scene.imageVersions?.find((item) => item.path === scene.imagePath);
    return version?.source === 'generated' && !sceneImageMatches(project, scene, version) ? [`分镜 ${index + 1} 已采用图片的提示词过期，请核对角色／模板后重新生成或显式选择本地素材。`] : [];
  });
  if (project.narrationMode !== 'scenes') return project.narrationPath ? [] : ['尚未导入全片配音；半自动配音审核不把缺失音轨视为已完成。'];
  return project.scenes.flatMap((scene, index) => {
    if (!scene.speech) return [`分镜 ${index + 1} 尚未采用配音（手动导出允许静音，不代表本步骤审核通过）。`];
    const expected = { voice: speechVoiceForSpeaker(scene.speaker, project.speechOptions ?? { voice: '', speed: 1 }, project.podcast), speed: project.speechOptions?.speed ?? 1 };
    if (!speechClipMatches(scene.speech, scene.text, expected)) return [`分镜 ${index + 1} 配音文字、音色或语速过期。`];
    return scene.duration + 1e-8 < scene.speech.duration ? [`分镜 ${index + 1} 时长短于配音，请恢复配音时长。`] : [];
  });
}

function previousReview(project: Project, stage: ProductionReviewStage): ProductionReviewStage | undefined {
  const order = reviewOrder(project.production?.setup);
  return order[order.indexOf(stage) - 1];
}


/** 主进程核验完成后调用；此纯函数本身不读取磁盘，也不是文件可用性的证明。 */
export function applyProductionReview(project: Project, stage: ProductionReviewStage, raw: ProductionReview): Project {
  const record = productionReviewSchema.parse(raw);
  const problems = productionReviewProblems(project, stage);
  if (problems.length) throw new Error(problems.join('\n'));
  if (record.snapshot !== productionReviewSnapshot(project, stage)) throw new Error('审核期间内容已改变，请重新审核。');
  const production = project.production!;
  const returnNotes = production.returnNotes?.filter((note) => note.stage !== stage);
  return { ...project, production: { ...production, ...(returnNotes ? { returnNotes } : {}), activeStep: nextReviewStep(project, stage), reviews: { ...production.reviews, [stage]: record } } };
}

/** 退回仅影响当前项目的审核门槛。已入队的独立快照继续由队列管理。 */
export function returnProductionReview(project: Project, stage: ProductionReviewStage, reason: string, at: string): Project {
  const production = project.production;
  if (!production) throw new Error('请先创建制作计划。');
  const note = returnNoteSchema.parse({ stage, at, reason });
  const retained = (production.returnNotes ?? []).filter((entry) => entry.stage !== stage);
  return { ...project, production: { ...production, activeStep: stage, returnNotes: [...retained, note] } };
}
