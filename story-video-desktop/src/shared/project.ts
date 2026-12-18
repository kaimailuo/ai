import { z } from 'zod';
import { scriptDeskSchema } from './script-desk';
import { folderList } from './manuscript-folders';
import { htmlAnimationSchema } from './html-animation';
import { manuscriptSkillsSchema } from './manuscript-skills';
import type { AIModelKind, AIOutcome, AIProfileMutation, AIRequest, AISettingsView, SaveAISettings } from './ai';
import { imageVersionSchema, type ImageVersion, type ImageRequest, type ImageOutcome, type ImageProgress } from './images';
import { speechClipSchema, speechOptionsSchema, speechSceneDuration, type SpeechClip, type SpeechRequest, type SpeechOutcome, type SpeechProgress } from './speech';
import { subtitleTimelineSchema } from './captions';
import { captionStyleSchema } from './caption-style';
import { visualLibrarySchema, type VisualLibrary } from './visual-library';
import type { CatalogOverview, CatalogScanResult } from './project-catalog';
import { audioEditSchema, audioFadeSchema } from './audio-edit';
import type { Preferences } from './preferences';
import { coverSchema, watermarkSchema } from './branding';
import { cameraSchema, transitionSchema } from './camera';
import { imageCropSchema } from './image-crop';
import { directSceneTexts } from './direct-scenes';
import { videoClipSchema, videoVersionSchema, type VideoClip, type VideoVersion } from './video-clip';
import type { ArtifactCheck, DraftInput, PreparedArtifact, RecoveryOverview, RecoveryDraft } from './recovery';
import type { ExportStartResult, MediaCheckReport } from './media-check';
import { textWorkSchema } from './text-plan';
import { productionSchema, type ProductionReviewStage, type ProductionReview, type ExportMode } from './production';
import { categorySchema } from './categories';
import { publishMetaSchema } from './publish-meta';
import { podcastSchema, speakerSchema } from './podcast';
import type { ScenePlanFile } from './scene-plan';
import { bookSelectionSchema } from './book-selection';
import { bookSearchPlanSchema } from './book-search-plan';
import { playgroundJobsSchema } from './playground';
import { voiceLabSchema, type VoiceLabScanResult } from './voice-lab';
import { assetSourceLibrarySchema } from './asset-sources';
import { assetAlbumsSchema } from './asset-albums';
import { sceneSoundEffectSchema, MAX_SCENE_SOUND_EFFECTS } from './sound-effects';
import { benchmarkWorkspaceSchema } from './benchmark';
import { showcaseLedgerSchema } from './showcase-ledger';

export const sceneSchema = z.object({
  collaborationId: z.number().finite().optional(),
  id: z.string().min(1).max(100),
  text: z.string().max(180),
  prompt: z.string().max(2000),
  description: z.string().max(2000).default(''),
  imagePath: z.string().max(4096).nullable(),
  imageCrop: imageCropSchema.optional(),
  imageVersions: z.array(imageVersionSchema.extend({ savedCrop: imageCropSchema.optional() })).max(20).optional(),
  speech: speechClipSchema.nullable().optional(),
  speechFade: audioFadeSchema.optional(),
  subtitleTimeline: subtitleTimelineSchema.optional(),
  characterIds: z.array(z.string().uuid()).max(6).optional(),
  characterGroupId: z.string().uuid().optional(),
  promptTemplateId: z.string().uuid().nullable().optional(),
  duration: z.number().min(1).max(60),
  motion: z.enum(['still', 'zoom']),
  camera: cameraSchema.optional(),
  video: videoClipSchema.optional(),
  videoVersions: z.array(videoVersionSchema).max(3).optional(),
  soundEffects: z.array(sceneSoundEffectSchema).max(MAX_SCENE_SOUND_EFFECTS).optional(),
  speaker: speakerSchema.optional(),
});

export const projectSchema = z.object({
  nextCollaborationId: z.number().int().positive().safe().optional(),
  version: z.literal(1),
  title: z.string().trim().min(1).max(100),
  category: categorySchema,
  script: z.string().max(30000),
  scriptDesk: scriptDeskSchema.optional(),
  manuscriptFolders: folderList.optional(),
  animationDraft: htmlAnimationSchema.optional(),
  manuscriptSkills: manuscriptSkillsSchema.optional(),
  musicVideoPlan: z.object({
    lrc: z.string().max(100000), duration: z.number().min(1).max(6000),
    shot: z.number().min(1).max(60), groupSize: z.number().int().min(0).max(20),
  }).strict().optional(),
  aspect: z.enum(['portrait', 'landscape']),
  resolution: z.enum(['720p', '1080p']),
  transition: transitionSchema,
  captions: z.boolean(),
  captionStyle: captionStyleSchema.optional(),
  visualLibrary: visualLibrarySchema.optional(),
  narrationPath: z.string().max(4096).nullable(),
  narrationMode: z.enum(['global', 'scenes']).optional(),
  speechOptions: speechOptionsSchema.optional(),
  bgmPath: z.string().max(4096).nullable(),
  bgmVolume: z.number().min(0).max(1),
  audioEdit: audioEditSchema.optional(),
  cover: coverSchema.optional(),
  watermark: watermarkSchema.optional(),
  publishMeta: publishMetaSchema.optional(),
  podcast: podcastSchema.optional(),
  bookSelection: bookSelectionSchema.optional(),
  bookSearchPlan: bookSearchPlanSchema.nullable().optional(),
  benchmark: benchmarkWorkspaceSchema.optional(),
  showcaseLedger: showcaseLedgerSchema.optional(),
  playgroundJobs: playgroundJobsSchema.optional(),
  voiceLab: voiceLabSchema.optional(),
  assetSources: assetSourceLibrarySchema.optional(),
  assetAlbums: assetAlbumsSchema.optional(),
  textWork: textWorkSchema.optional(),
  production: productionSchema.optional(),
  scenes: z.array(sceneSchema).min(1).max(100).superRefine((scenes, context) => {
    const ids = new Set<string>();
    const collaborationIds = new Set<number>();
    scenes.forEach((scene, index) => {
      if (ids.has(scene.id)) context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'id'], message: `分镜 ${index + 1} 的编号重复，请先修正项目文件；未自动修改素材关联。` });
      ids.add(scene.id);
      if (scene.collaborationId !== undefined) {
        if (collaborationIds.has(scene.collaborationId)) context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'collaborationId'], message: '分句协作编号重复。' });
        collaborationIds.add(scene.collaborationId);
      }
    });
  }),
  rewriteHistory: z.array(z.object({
    source: z.literal('review').optional(),
    id: z.string().uuid(),
    createdAt: z.string().datetime(),
    original: z.string().max(30000),
    rewritten: z.string().max(30000),
    instructions: z.string().max(2000),
    model: z.string().max(200),
  })).max(100).default([]),
});

export type Project = z.infer<typeof projectSchema>;
export type Scene = z.infer<typeof sceneSchema>;

/** 同一视频的不同裁切起点对应不同画面。零秒沿用导入时的文件路径。 */
export function videoPreviewKey(clip: VideoClip): string {
  return clip.start === 0 ? clip.path : JSON.stringify([clip.path, clip.start]);
}

export function sameVideoClip(a: VideoClip, b: VideoClip): boolean {
  return a.path === b.path && a.start === b.start && a.volume === b.volume && a.speed === b.speed && a.fadeIn === b.fadeIn && a.fadeOut === b.fadeOut;
}

/** 切换或停用视频时，最近 3 份历史按完整片段配置去重。 */
export function selectSceneVideo(scene: Scene, raw: VideoClip | VideoVersion | undefined, now = new Date().toISOString()): Scene {
  const video = raw && videoClipSchema.parse({ path: raw.path, start: raw.start, volume: raw.volume, speed: raw.speed, fadeIn: raw.fadeIn, fadeOut: raw.fadeOut });
  const previous = scene.video;
  const history = (scene.videoVersions ?? []).filter((entry) =>
    !(video && sameVideoClip(entry, video)) && !(previous && sameVideoClip(entry, previous)));
  if (previous && (!video || !sameVideoClip(previous, video))) {
    history.push({ ...previous, id: crypto.randomUUID(), createdAt: now });
  }
  return { ...scene, video, videoVersions: history.length ? history.slice(-3) : undefined };
}

/** 无媒体的字幕、提示词与手工时长也属于应保护的编辑，替换一律确认。 */
export function sceneReplacementWarning(scenes: readonly Scene[]): string {
  const timelines = scenes.filter((scene) => scene.subtitleTimeline).length;
  const images = scenes.filter((scene) => scene.imagePath || scene.imageVersions?.length).length;
  const speech = scenes.filter((scene) => scene.speech).length;
  return `将替换现有 ${scenes.length} 个分镜及其文字、描述、绘图提示词、时长、排序和运镜设置，其中有 ${timelines} 镜独立字幕时间轴、${images} 镜图片／版本关联、${speech} 镜按镜配音。不会删除磁盘素材；本次会话可撤销最近一次分镜替换，关闭或切换项目后失效。是否继续？`;
}
export interface ExportProgress {
  jobId: string;
  percent: number;
  message: string;
  state: 'running' | 'done' | 'error' | 'cancelled';
  outputPath?: string;
}
export interface ImportedImage { path: string; preview: string }
export interface OpenedProject { project: Project; previews: Record<string, string>; filePath: string }
export interface DesktopAPI {
  reviewProduction(project: Project, stage: ProductionReviewStage): Promise<ProductionReview>;
  checkProjectMedia(project: Project): Promise<MediaCheckReport>;
  getRecovery(): Promise<RecoveryOverview>;
  getDiagnosticChecks(): Promise<import('./local-diagnostics').LocalDiagnosticSnapshot>;
  cleanupDismissedDrafts(): Promise<import('./local-diagnostics').RecoveryCleanupResult>;
  exportDiagnostics(): Promise<string | null>;
  resourceSummary(): Promise<import('./resources').ResourceSummary>;
  importVideoClip(): Promise<{ path: string; duration: number; preview: string } | null>;
  previewVideoClip(clip: VideoClip): Promise<string>;
  renderHtmlAnimation(request: import('./html-animation').HTMLAnimation): Promise<import('./html-animation').GeneratedAnimation>;
  cancelHtmlAnimation(): Promise<void>;
  selectLocalASRFile(kind: 'engine' | 'model'): Promise<string | null>;
  scanLocalASRDirectory(): Promise<import('./local-asr').LocalASRScanResult | null>;
  authorizeLocalASRFile(kind: 'engine' | 'model', file: string): Promise<string>;
  getLocalASRSettings(): Promise<import('./local-asr-settings').LocalASRSettings>;
  saveLocalASRSettings(settings: import('./local-asr-settings').LocalASRSettings): Promise<import('./local-asr-settings').LocalASRSettings>;
  inspectLocalASRFiles(input: { engine: string; model: string }): Promise<import('./local-asr').LocalASRFileInspection>;
  recognizeLocalAudio(request: import('./local-asr').LocalASRRequest): Promise<import('./local-asr').LocalASRResult | null>;
  cancelLocalASR(): Promise<void>;
  selectAlignmentFile(kind: 'engine' | 'dictionary' | 'model'): Promise<string | null>;
  alignLocalAudio(request: import('./forced-alignment').ForcedAlignmentRequest): Promise<import('./forced-alignment').ForcedAlignmentResult | null>;
  importLyrics(): Promise<import('./music-video').ImportedLyrics | null>;
  getRenderQueue(): Promise<import('./render-queue').RenderQueueOverview>;
  addRenderQueue(project: Project, mode?: import('./production').ExportMode, reuseCache?: boolean): Promise<string>;
  runRenderQueue(concurrency?: 1 | 2): Promise<void>;
  setRenderQueuePriority(id: string, priority: number): Promise<void>;
  setRenderQueueSchedule(id: string, scheduledAt: string | null): Promise<void>;
  setRenderQueueOutput(id: string, previous: import('./render-queue').QueueOutput, next: import('./render-queue').QueueOutput): Promise<void>;
  cancelRenderQueue(id: string): Promise<void>;
  forgetRenderQueue(id: string): Promise<void>;
  releaseRenderQueueLock(): Promise<void>;
  previewQueuedVideo(id: string): Promise<string>;
  revealQueuedVideo(id: string): Promise<void>;
  onRenderQueue(listener: (overview: import('./render-queue').RenderQueueOverview) => void): () => void;
  saveDraft(draft: DraftInput): Promise<number>;
  loadDraft(id: string, repairDigest?: string): Promise<{ draft: RecoveryDraft; previews: Record<string, string> }>;
  dismissDraft(id: string, revision: number): Promise<void>;
  checkArtifact(taskId: string, artifactId: string): Promise<ArtifactCheck>;
  prepareArtifact(taskId: string, artifactId: string, scene: Scene): Promise<PreparedArtifact>;
  prepareCachedArtifact(taskId: string, artifactId: string, project: Project, targetId: string, imageSize: ImageRequest['size']): Promise<PreparedArtifact>;
  prepareTextCandidate(taskId: string, artifactId: string, request: import('./ai').TextRecoveryRequest): Promise<import('./ai').RecoveredTextResult>;
  onBeforeClose(callback: () => Promise<boolean>): () => void;
  getSpeechSettings(): Promise<AISettingsView>;
  saveSpeechSettings(input: SaveAISettings): Promise<AISettingsView>;
  generateSpeech(request: SpeechRequest, expectedRevision?: string): Promise<SpeechOutcome>;
  onSpeechProgress(callback: (event: SpeechProgress) => void): () => void;
  previewSpeech(path: string): Promise<string>;
  getImageSettings(): Promise<AISettingsView>;
  saveImageSettings(input: SaveAISettings): Promise<AISettingsView>;
  generateImages(request: ImageRequest, expectedRevision?: string): Promise<ImageOutcome>;
  onImageProgress(callback: (event: ImageProgress) => void): () => void;
  previewImage(path: string): Promise<string>;
  getAISettings(): Promise<AISettingsView>;
  saveAISettings(input: SaveAISettings): Promise<AISettingsView>;
  getAISettingsProfiles(kind: AIModelKind): Promise<AISettingsView>;
  manageAISettingsProfile(kind: AIModelKind, action: AIProfileMutation): Promise<AISettingsView>;
  onManuscriptDelta(callback: (progress: { id: string; text: string }) => void): () => void;
  runAI(request: AIRequest, expectedRevision?: string): Promise<AIOutcome>;
  cancelAI(id: string): Promise<void>;
  loadDemo(): Promise<OpenedProject>;
  importImages(): Promise<ImportedImage[]>;
  localFilePath(file: File): string;
  pasteAlbumImage(bytes: Uint8Array): Promise<ImportedImage>;
  importAudio(): Promise<string | null>;
  saveAudioCopy(path: string): Promise<string | null>;
  saveVoiceLabPreviewMp3(path: string): Promise<string | null>;
  scanVoiceLabDirectory(): Promise<VoiceLabScanResult | null>;
  generateVoiceLabPreview(request: import('./voice-lab').VoiceLabPreviewRequest): Promise<import('./voice-lab').VoiceLabPreview>;
  onVoiceLabProgress(listener: (progress: import('./voice-lab').VoiceLabPreviewProgress) => void): () => void;
  savePlaygroundAsset(job: import('./playground').PlaygroundJob, kind: import('./playground').PlaygroundAssetKind): Promise<import('./playground').PlaygroundAsset | null>;
  savePlaygroundAssets(jobs: import('./playground').PlaygroundJob[]): Promise<import('./playground').PlaygroundBatchAssets[] | null>;
  saveProject(project: Project): Promise<string | null>;
  openProject(): Promise<OpenedProject | null>;
  packageProject(project: Project): Promise<string | null>;
  cancelProjectPackage(): Promise<void>;
  getProjectCatalog(): Promise<CatalogOverview>;
  scanProjectCatalog(): Promise<CatalogScanResult | null>;
  registerCatalogProjects(paths: string[]): Promise<number>;
  getFileCliStatus(): Promise<import('./file-cli').FileCliStatus>;
  setFileCliEnabled(enabled: boolean): Promise<import('./file-cli').FileCliStatus>;
  scanFileCli(): Promise<import('./file-cli').FileCliStatus>;
  openCatalogProject(id: string): Promise<OpenedProject>;
  archiveCatalogProject(id: string, archived: boolean): Promise<void>;
  previewAudioMix(project: Project): Promise<string>;
  cancelAudioPreview(): Promise<void>;
  releaseAudioPreview(url: string): Promise<void>;
  getPreferences(): Promise<Preferences>;
  savePreferences(preferences: Preferences): Promise<void>;
  importPreferences(): Promise<Preferences | null>;
  exportPreferences(preferences: Preferences): Promise<string | null>;
  importLocalMigration(): Promise<import('./local-migration').LocalMigrationBundle | null>;
  exportLocalMigration(bundle: import('./local-migration').LocalMigrationBundle): Promise<string | null>;
  previewCover(project: Project, sceneIndex: number): Promise<string>;
  createTitleCard(project: Project, sceneIndex: number): Promise<ImportedImage>;
  exportCover(project: Project, sceneIndex: number): Promise<string | null>;
  renderDraftPreview(project: Project, reuseCache: boolean): Promise<{ url: string; reused: number; saved: number; unavailable: number }>;
  cancelDraftPreview(): Promise<void>;
  releaseDraftPreview(url: string): Promise<void>;
  startExport(project: Project, workspaceId?: string, mode?: ExportMode, reuseCache?: boolean): Promise<ExportStartResult | null>;
  exportSubtitles(project: Project, workspaceId?: string, format?: 'srt' | 'ass'): Promise<string | null>;
  importSubtitles(project: Project): Promise<Project | null>;
  importVisualLibrary(): Promise<VisualLibrary | null>;
  exportVisualLibrary(library: VisualLibrary): Promise<string | null>;
  importScenePlan(): Promise<ScenePlanFile | null>;
  exportMarkdown(title: string, text: string): Promise<string | null>;
  exportScenePlan(plan: ScenePlanFile, title?: string): Promise<string | null>;
  exportBookSelection(entries: import('./book-selection').BookSelectionEntry[]): Promise<string | null>;
  cancelExport(): Promise<void>;
  stopProduction(): Promise<void>;
  revealOutput(path: string): Promise<void>;
  revealAudio(path: string): Promise<void>;
  openAudioDirectory(path: string): Promise<string>;
  previewVideo(path?: string, taskId?: string, artifactId?: string): Promise<string>;
  releaseVideoPreview(url: string): Promise<void>;
  onProgress(callback: (event: ExportProgress) => void): () => void;
}

export function adoptSceneSpeech(scene: Scene, candidate: SpeechClip): Scene {
  const clip = speechClipSchema.parse(candidate);
  if (clip.text !== scene.text.trim()) throw new Error('分镜文字已改变，不能采用此配音。');
  return { ...scene, speech: clip, duration: speechSceneDuration(clip.duration) };
}

/** 只保留最近 20 个版本引用；不删除磁盘文件，也不修改当前提示词。 */
export function selectSceneImage(scene: Scene, version: ImageVersion): Scene {
  const versions = [...(scene.imageVersions ?? [])];
  if (scene.imagePath && !versions.some((item) => item.path === scene.imagePath)) {
    versions.push({ id: crypto.randomUUID(), path: scene.imagePath, prompt: '', model: '', source: 'imported', createdAt: new Date().toISOString() });
  }
  const previous = versions.find((item) => item.path === version.path);
  const imageCrop = scene.imagePath === version.path ? scene.imageCrop : previous?.savedCrop;
  const existing = imageVersionSchema.parse(previous ?? version);
  const history = versions.filter((item) => item.path !== version.path).map((item) =>
    item.path === scene.imagePath ? { ...item, savedCrop: scene.imageCrop } : item);
  const still = scene.video ? selectSceneVideo(scene, undefined) : scene;
  return { ...still, imagePath: version.path, imageCrop, imageVersions: [...history, existing].slice(-20) };
}

export function createProject(): Project {
  return {
    version: 1, title: '未命名作品', category: 'story', script: '',
    aspect: 'portrait', resolution: '720p', transition: 'fade', captions: true,
    narrationPath: null, bgmPath: null, bgmVolume: 0.15,
    publishMeta: { description: '', topics: [], seedComment: '' },
    scenes: [{ id: crypto.randomUUID(), text: '每一个故事，都从一个画面开始。', prompt: '', description: '', imagePath: null, duration: 5, motion: 'zoom' }],
    rewriteHistory: [],
  };
}

export function splitScript(script: string): Scene[] {
  const paragraphs = script.trim().split(/\n+|(?<=[。！？!?])/u).map((text) => text.trim()).filter(Boolean);
  const chunks = paragraphs.flatMap((text) => Array.from({ length: Math.ceil(text.length / 60) }, (_, index) => text.slice(index * 60, (index + 1) * 60)));
  return scenesForText(chunks);
}

export function splitDirectScript(script: string): Scene[] {
  return scenesForText(directSceneTexts(script));
}

function scenesForText(chunks: string[]): Scene[] {
  if (chunks.length > 100) throw new Error('分镜超过 100 个，请缩短文案或分批制作。');
  return chunks.map((text) => ({ id: crypto.randomUUID(), text, prompt: '', description: '', imagePath: null, duration: Math.min(30, Math.max(3, Math.ceil(text.length / 4))), motion: 'zoom' }));
}
