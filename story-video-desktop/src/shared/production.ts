import { z } from 'zod';
import { sceneImageMatches } from './visual-library';
import { imageSizes } from './images';
import { planText } from './text-plan';
import type { Project } from './project';
import { speechClipMatches } from './speech';
import { compileProjectCaptions } from './captions';
import { transitionSchema } from './camera';

export const productionSteps = ['rewrite', 'storyboard', 'images', 'speech', 'captions', 'export'] as const;
export type ProductionStep = typeof productionSteps[number];
export const productionStepLabels: Record<ProductionStep, string> = {
  rewrite: '文案', storyboard: '分镜', images: '图片', speech: '配音', captions: '字幕', export: '预检与导出',
};

export const productionSetupSchema = z.object({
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
  category: z.enum(['story', 'novel', 'knowledge']),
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
}).strict();
export type ProductionInput = z.infer<typeof productionInputSchema>;

export const productionReviewStages = ['storyboard', 'images', 'speech', 'captions', 'export'] as const;
export type ProductionReviewStage = typeof productionReviewStages[number];
export const productionReviewStageSchema = z.enum(productionReviewStages);
export const productionReviewSchema = z.object({
  id: z.string().uuid(), approvedAt: z.string().datetime(),
  // 有界、确定性依赖快照，不含预览、模型配置或运行中的任务。
  snapshot: z.string().min(1).max(2_000_000),
}).strict();
export type ProductionReview = z.infer<typeof productionReviewSchema>;

export const productionSchema = z.object({
  version: z.literal(1),
  setup: productionSetupSchema,
  activeStep: z.enum(productionSteps),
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
      ...(scene.camera ? { camera: scene.camera } : {}),
      ...(scene.video ? { video: scene.video } : {}),
      speech: project.narrationMode === 'scenes' && scene.speech ? {
        id: scene.speech.id, path: scene.speech.path, text: scene.speech.text, duration: scene.speech.duration,
        ...(scene.speechFade ? { fade: scene.speechFade } : {}),
      } : null,
    })),
    subtitles: project.captions ? captionSnapshot(project) : null,
    ...(project.captionStyle ? { captionStyle: project.captionStyle } : {}),
    ...(project.watermark ? { watermark: project.watermark } : {}),
  });
}

export function productionExportProblems(project: Project): string[] {
  if (productionPlanState(project) !== 'planned') return ['请先确认或更新制作计划，或明确选择手动导出。'];
  const stage = productionReviewStages.find((item) => productionReviewState(project, item) !== 'approved');
  return stage ? [stage === 'export' ? '请先完成导出预检。' : `请先完成${productionStepLabels[stage]}审核。`] : [];
}

export function productionRepairStep(project: Project): ProductionStep {
  return productionReviewStages.find((stage) => productionReviewState(project, stage) !== 'approved') ?? 'export';
}

export function productionInput(project: Project): ProductionInput {
  return {
    title: project.title, category: project.category, script: project.script,
    aspect: project.aspect, resolution: project.resolution, transition: project.transition, captions: project.captions,
    narrationMode: project.narrationMode ?? (project.narrationPath ? 'global' : 'scenes'), narrationPath: project.narrationPath,
    voice: project.speechOptions?.voice ?? '', speed: project.speechOptions?.speed ?? 1,
    bgmPath: project.bgmPath, bgmVolume: project.bgmVolume,
    setup: project.production?.setup ?? { textMode: 'original', style: '', instructions: '', imageSize: '1024x1024', motion: project.scenes[0].motion },
  };
}

export function productionInstructions(setup: ProductionSetup | undefined): string {
  if (!setup) return '';
  return [setup.style.trim() ? `统一画风：${setup.style.trim()}` : '', setup.instructions.trim()].filter(Boolean).join('\n');
}

export interface ProductionPlanRow {
  step: ProductionStep;
  requests: number | null;
  detail: string;
}

/** 纯本地计划，不联网；null 是无法提前确定，不是零调用。 */
export function planProduction(raw: ProductionInput): ProductionPlanRow[] {
  const input = productionInputSchema.parse(raw);
  const rewrite = input.setup.textMode === 'rewrite';
  return [
    { step: 'rewrite', requests: rewrite ? planText(input.script, 'rewrite').length : 0, detail: rewrite ? '发送原文、类别及补充要求；生成后先审核，采用后重新计算分镜计划。' : '保留原文，不调用改写模型。' },
    { step: 'storyboard', requests: rewrite ? null : planText(input.script, 'storyboard').length, detail: rewrite ? '改写后长度未知，采用改写后再确认分段数与调用上限。' : '发送文案、类别及统一画风／补充要求；每段最多 600 UTF-16 字符，结果先审核。' },
    { step: 'images', requests: null, detail: `分镜采用后按实际镜数及缺图范围另行确认；每镜一次，尺寸 ${input.setup.imageSize}，只发送绘图提示词。` },
    { step: 'speech', requests: input.narrationMode === 'scenes' ? null : 0, detail: input.narrationMode === 'scenes' ? '分镜采用后按实际镜数另行确认；发送各镜配音稿、音色和语速，需返回完整 PCM16 WAV。' : '使用已导入全片配音，不调用配音模型；从头播放，短补静音、长截断。' },
    { step: 'captions', requests: 0, detail: input.captions ? '本地估算及手动核对，不是 ASR 自动对齐；字幕确认后再预检。' : 'MP4 不烧录字幕；独立 SRT 仍需校验时间轴。' },
    { step: 'export', requests: 0, detail: '本地素材检查、选择保存位置后导出 MP4；不会调用生成模型。' },
  ];
}

export function applyProductionPlan(project: Project, raw: ProductionInput, id: string, createdAt: string): Project {
  const input = productionInputSchema.parse(raw);
  if (input.narrationPath !== project.narrationPath) throw new Error('全片配音引用已改变，请重新打开制作设置。');
  const production = productionSchema.parse({ version: 1, setup: input.setup, activeStep: input.setup.textMode === 'rewrite' ? 'rewrite' : 'storyboard', plan: { id, createdAt, input }, ...(project.production?.reviews ? { reviews: project.production.reviews } : {}), ...(project.production?.execution ? { execution: project.production.execution } : {}) });
  // 不替换任何分镜、素材、字幕、候选或全片音频引用；不触发生成。
  return {
    ...project, title: input.title, category: input.category, script: input.script,
    aspect: input.aspect, resolution: input.resolution, transition: input.transition, captions: input.captions,
    narrationMode: input.narrationMode, speechOptions: { voice: input.voice, speed: input.speed },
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
    script: project.script, category: project.category, textMode: production.setup.textMode,
    instructions: productionInstructions(production.setup),
    ...(project.visualLibrary ? { visualLibrary: project.visualLibrary, selections: project.scenes.map(({ id, characterIds, promptTemplateId }) => ({ id, characterIds, promptTemplateId })) } : {}),
    scenes: project.scenes.map(({ id, text, description, prompt }) => ({ id, text, description: description ?? '', prompt })),
  });
  if (stage === 'images') return JSON.stringify({
    storyboard: production.reviews?.storyboard?.id ?? null,
    size: production.setup.imageSize, aspect: project.aspect,
    scenes: project.scenes.map((scene) => {
      const version = scene.imageVersions?.find((item) => item.path === scene.imagePath);
      return { id: scene.id, path: scene.imagePath, ...(scene.video ? { video: scene.video } : {}), version: version ? { id: version.id, prompt: version.prompt, source: version.source, size: version.size, ...(version.visualContext ? { visualContext: version.visualContext } : {}) } : null };
    }),
  });
  if (stage === 'captions') return JSON.stringify({
    speech: production.reviews?.speech?.id ?? null, enabled: project.captions,
    ...(project.captionStyle ? { style: project.captionStyle } : {}),
    // 不烧录时也记录当前字幕编辑，重新启用时必须明确重审。
    mode: project.narrationMode ?? 'global', scenes: captionSnapshot(project),
  });
  if (stage === 'export') return JSON.stringify({
    captions: production.reviews?.captions?.id ?? null, output: productionOutputSnapshot(project),
  });
  return JSON.stringify({
    images: production.reviews?.images?.id ?? null,
    ...(project.audioEdit ? { audioEdit: project.audioEdit } : {}),
    mode: project.narrationMode ?? 'global', narration: project.narrationMode === 'scenes' ? null : project.narrationPath,
    options: project.narrationMode === 'scenes' ? { voice: project.speechOptions?.voice.trim() ?? '', speed: project.speechOptions?.speed ?? 1 } : null,
    scenes: project.scenes.map((scene) => {
      const clip = project.narrationMode === 'scenes' ? scene.speech : null;
      return { id: scene.id, text: scene.text, duration: scene.duration, speech: clip ? {
        id: clip.id, path: clip.path, text: clip.text.trim(), voice: clip.voice, speed: clip.speed, duration: clip.duration, model: clip.model,
        ...(scene.speechFade ? { fade: scene.speechFade } : {}),
      } : null };
    }),
  });
}

export function productionReviewState(project: Project, stage: ProductionReviewStage): 'pending' | 'approved' | 'stale' {
  const record = project.production?.reviews?.[stage];
  if (!record) return 'pending';
  const previous = previousReview(stage);
  if (previous && productionReviewState(project, previous) !== 'approved') return 'stale';
  return record.snapshot === productionReviewSnapshot(project, stage) ? 'approved' : 'stale';
}

/** 审核只针对已采用内容；候选是否成功、导航到哪一步均不能替代审核。 */
export function productionReviewProblems(project: Project, stage: ProductionReviewStage): string[] {
  if (productionPlanState(project) !== 'planned') return ['请先确认或更新制作计划。'];
  const previous = previousReview(stage);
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
    if (!speechClipMatches(scene.speech, scene.text, project.speechOptions)) return [`分镜 ${index + 1} 配音文字、音色或语速过期。`];
    return scene.duration + 1e-8 < scene.speech.duration ? [`分镜 ${index + 1} 时长短于配音，请恢复配音时长。`] : [];
  });
}

function previousReview(stage: ProductionReviewStage): ProductionReviewStage | undefined {
  return productionReviewStages[productionReviewStages.indexOf(stage) - 1];
}

export const productionReviewNext: Record<ProductionReviewStage, ProductionStep> = { storyboard: 'images', images: 'speech', speech: 'captions', captions: 'export', export: 'export' };

/** 主进程核验完成后调用；此纯函数本身不读取磁盘，也不是文件可用性的证明。 */
export function applyProductionReview(project: Project, stage: ProductionReviewStage, raw: ProductionReview): Project {
  const record = productionReviewSchema.parse(raw);
  const problems = productionReviewProblems(project, stage);
  if (problems.length) throw new Error(problems.join('\n'));
  if (record.snapshot !== productionReviewSnapshot(project, stage)) throw new Error('审核期间内容已改变，请重新审核。');
  return { ...project, production: { ...project.production!, activeStep: productionReviewNext[stage], reviews: { ...project.production!.reviews, [stage]: record } } };
}
