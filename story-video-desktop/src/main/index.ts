import { app, BrowserWindow, dialog, ipcMain, protocol, safeStorage, shell, type IpcMainInvokeEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import { open, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { projectSchema, sceneSchema, videoPreviewKey, type ExportProgress, type ImportedImage } from '../shared/project';
import { assertMedia, AUDIO_EXTENSIONS, exportVideo, ExportCancelled, IMAGE_EXTENSIONS } from './exporter';
import { createDemo } from './demo';
import { savePastedImage } from './album-paste';
import { aiModelKindSchema, aiProfileMutationSchema, aiRequestSchema, textRecoveryRequestSchema, type AIOutcome } from '../shared/ai';
import { AISettingsStore, ProfileChangedError } from './ai/settings-store';
import { AIRequestError, requestAI } from './ai/client';
import { imageRequestSchema, imageSizes, type ImageOutcome } from '../shared/images';
import { generateImageBatch } from './ai/image-client';
import { speechRequestSchema, type SpeechOutcome } from '../shared/speech';
import { generateSpeechBatch } from './ai/speech-client';
import { loadPcmWave } from './audio/wav';
import { exportSubtitles } from './subtitles';
import { projectSrt } from '../shared/captions';
import { importSubtitleText, projectAss } from '../shared/subtitle-files';
import { readVisualLibrary, writeVisualLibrary } from './visual-library-files';
import { visualLibrarySchema } from '../shared/visual-library';
import { readScenePlan, writeScenePlan } from './scene-plan-files';
import { writeMarkdown } from './manuscript-file';
import { checkMarkdown } from '../shared/manuscript-file';
import { parseScenePlanFile } from '../shared/scene-plan';
import { packageProject, readProjectFile, saveProjectFile } from './project-package';
import { ProjectCatalog } from './project-catalog';
import { scanProjectDirectory } from './project-catalog-scan';
import { renderAudioPreview } from './audio/preview';
import { PreferencesStore, readPreferences } from './preferences';
import { preferencesSchema } from '../shared/preferences';
import { renderCover, createTitleCard, writeCover } from './branding';
import { renderDraftPreview } from './draft-preview';
import { RecoveryStore, atomicJson, DuplicateRequestError } from './recovery-store';
import { assertCachedGeneration, generationParameters } from './generation-parameters';
import { diagnosticReport } from './diagnostics';
import { localDiagnosticSnapshot } from './local-diagnostics';
import { resourceSummary, queueAdmission } from './resources';
import { isScheduledRenderDue, RenderQueue } from './render-queue';
import { queueOutput, queueRenderer } from './queue-render';
import { inspectVideo } from './video-clips';
import { videoClipSchema } from '../shared/video-clip';
import { renderHtmlAnimation } from './html-animation';
import { htmlAnimationSchema } from '../shared/html-animation';
import { inspectLocalASRFiles, runLocalASR, scanLocalASRDirectory } from './local-asr';
import { localASRSchema } from '../shared/local-asr';
import { LocalASRSettingsStore } from './local-asr-settings';
import { localASRSettingsSchema } from '../shared/local-asr-settings';
import { forcedAlignmentSchema } from '../shared/forced-alignment';
import { runForcedAlignment } from './forced-alignment';
import { readLyricsFile } from './lyrics-file';
import { VideoPreviewStore } from './video-preview';
import { z } from 'zod';
import type { RecoveryTask, TaskPhase } from '../shared/recovery';
import { checkProjectMedia } from './media-check';
import { runProductionReviewTask } from './production-review';
import { prepareProductionExport } from './production-export';
import { exportModeSchema, type ProductionExportContext } from '../shared/production';
import { FileCliService } from './file-cli';
import { exportBookSelectionXlsx } from './book-selection-export';
import { bookSelectionSchema } from '../shared/book-selection';
import { localMigrationSchema } from '../shared/local-migration';
import { readLocalMigration, writeLocalMigration } from './local-migration-files';
import { copyVoiceAudio, scanVoiceLabDirectory } from './voice-lab-files';
import { generateVoiceLabPreview } from './voice-lab-preview';
import { encodeVoiceLabPreviewMp3 } from './voice-lab-mp3';
import { voiceLabPreviewRequestSchema } from '../shared/voice-lab';
import { writePlaygroundAsset, writePlaygroundAssets } from './playground-assets';
import { playgroundAssetKindSchema, playgroundJobSchema, playgroundJobsSchema } from '../shared/playground';

let window: BrowserWindow | null = null;
let active: { id: string; controller: AbortController } | null = null;
let activeAI: { id: string; controller: AbortController } | null = null;
let exportDialogOpen = false;
let mediaCheckController: AbortController | null = null;
let packageController: AbortController | null = null;
let audioPreviewController: AbortController | null = null;
const audioPreviewDirectories = new Map<string, string>();
let draftPreviewController: AbortController | null = null;
let htmlController: AbortController | null = null;
let asrController: AbortController | null = null;
const asrGrants = { engine: new Set<string>(), model: new Set<string>() };
const asrScanGrants = { engine: new Set<string>(), model: new Set<string>() };
const alignmentGrants = { engine: new Set<string>(), dictionary: new Set<string>(), model: new Set<string>() };
const draftPreviewDirectories = new Map<string, string>();
let closeAfterTask = false;
const aiStores = new Map<string, AISettingsStore>();
const knownOutputs = new Set<string>();
const rendererPath = path.join(__dirname, '../../dist/index.html');
const devUrl = !app.isPackaged ? process.env.VITE_DEV_SERVER_URL : undefined;
const MAX_PROJECT_BYTES = 32 * 1024 * 1024;
const recoveryStores = new Map<string, RecoveryStore>();
let closeCheckpoint: { nonce: string; resolve: (ok: boolean) => void } | null = null;
let closeAllowed = false;
let closeSaved = false;
const videoPreviews = new VideoPreviewStore();
let catalog: ProjectCatalog | undefined;
let preferences: PreferencesStore | undefined;
let localASRSettings: LocalASRSettingsStore | undefined;
let queue: RenderQueue | undefined;
let renderQueueScheduler: NodeJS.Timeout | undefined;
let scheduledQueueStarting = false;
let fileCli: FileCliService | undefined;
protocol.registerSchemesAsPrivileged([{ scheme: 'yingxu-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

function recoveryStore(): RecoveryStore {
  const directory = app.getPath('userData');
  let store = recoveryStores.get(directory);
  if (!store) { store = new RecoveryStore(directory); recoveryStores.set(directory, store); }
  return store;
}
function projectCatalog(): ProjectCatalog { return catalog ??= new ProjectCatalog(app.getPath('userData')); }
function preferencesStore(): PreferencesStore { return preferences ??= new PreferencesStore(app.getPath('userData')); }
function localASRSettingsStore(): LocalASRSettingsStore { return localASRSettings ??= new LocalASRSettingsStore(app.getPath('userData')); }
function queueDirectory() { return path.join(app.getPath('userData'), 'render-queue-v1'); }
function renderQueue(): RenderQueue {
  queue ??= new RenderQueue(queueDirectory(), queueRenderer(queueDirectory(), recoveryStore()), (overview) => {
    if (window && !window.isDestroyed()) window.webContents.send('queue:progress', overview);
  }, (projects) => queueAdmission(queueDirectory(), projects));
  ensureRenderQueueScheduler();
  return queue;
}
function ensureRenderQueueScheduler(): void {
  if (renderQueueScheduler) return;
  renderQueueScheduler = setInterval(() => { void attemptScheduledRenderQueue(); }, 1000);
  renderQueueScheduler.unref?.();
}
async function attemptScheduledRenderQueue(): Promise<void> {
  if (scheduledQueueStarting || active || activeAI || exportDialogOpen) return;
  const current = renderQueue();
  try { await current.recover(); } catch { return; }
  const overview = await current.overview().catch(() => null);
  if (!overview || overview.running || overview.lock !== 'free') return;
  const now = Date.now();
  if (!overview.items.some((item) => isScheduledRenderDue(item, now))) return;
  if (scheduledQueueStarting || active || activeAI || exportDialogOpen || closeCheckpoint || !window) return;
  scheduledQueueStarting = true;
  const controller = new AbortController(); exportDialogOpen = true; mediaCheckController = controller;
  try { await current.run(controller.signal, 1, true); }
  catch { /* 队列项目自身记录失败；调度器不把原始错误透出到未绑定的后台回调。 */ }
  finally { exportDialogOpen = false; mediaCheckController = null; scheduledQueueStarting = false; finishClosing(); }
}
function fileCliService(): FileCliService { return fileCli ??= new FileCliService(path.join(app.getPath('userData'), 'file-cli-v1')); }

async function openProjectData(filePath: string, signal: AbortSignal) {
  const project = await readProjectFile(filePath, signal); const previews: Record<string, string> = {};
  for (const scene of project.scenes) {
    signal.throwIfAborted();
    if (scene.imagePath && !previews[scene.imagePath]) {
      try { previews[scene.imagePath] = await thumbnail(scene.imagePath); } catch { /* 允许普通项目缺图后重新关联，包文件已单独核验。 */ }
    }
    if (scene.video && !previews[videoPreviewKey(scene.video)]) {
      try { previews[videoPreviewKey(scene.video)] = (await inspectVideo(scene.video.path, { start: scene.video.start, signal, thumbnail: true })).preview!; } catch { /* 保留缺失素材后重新关联。 */ }
    }
  }
  await projectCatalog().remember(filePath, project);
  return { project, previews, filePath };
}
async function finishRecord(store: RecoveryStore, id: string, state: Exclude<RecoveryTask['state'], 'running' | 'interrupted'>): Promise<void> {
  try { await store.finish(id, state); } catch { store.noteWriteFailure(); }
}
async function phaseRecord(store: RecoveryStore, id: string, phase: TaskPhase): Promise<void> {
  try { await store.phase(id, phase); }
  catch { store.noteWriteFailure(); throw new AIRequestError('config', '任务事件写入失败，后续处理已停止；请检查磁盘空间／权限，不要盲目重复调用。'); }
}

function aiStore(kind: 'text' | 'image' | 'speech' = 'text'): AISettingsStore {
  const directory = app.getPath('userData');
  const key = `${directory}:${kind}`;
  let store = aiStores.get(key);
  if (!store) {
    store = new AISettingsStore(directory, {
      isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
      encryptString: (value) => safeStorage.encryptString(value),
      decryptString: (value) => safeStorage.decryptString(value),
    }, kind === 'image' ? 'image-settings.json' : kind === 'speech' ? 'speech-settings.json' : 'ai-settings.json');
    aiStores.set(key, store);
  }
  return store;
}

function finishClosing(): void {
  if (closeAfterTask && !active && !activeAI && !mediaCheckController) { closeAfterTask = false; window?.close(); }
}

function assertSender(event: IpcMainInvokeEvent): BrowserWindow {
  if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error('不允许的调用来源。');
  const url = event.senderFrame.url;
  if (devUrl ? new URL(url).origin !== new URL(devUrl).origin : url.split('#')[0] !== pathToFileURL(rendererPath).href) throw new Error('不允许的页面来源。');
  return window;
}

async function thumbnail(filePath: string): Promise<string> {
  await assertMedia(filePath, IMAGE_EXTENSIONS);
  const buffer = await sharp(filePath, { limitInputPixels: 80_000_000 }).rotate().resize(640, 640, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

function publish(progress: ExportProgress): void {
  if (window && !window.isDestroyed()) window.webContents.send('export:progress', progress);
}

function registerIPC(): void {
  ipcMain.handle('lyrics:import', async (event) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '导入普通 LRC 歌词文本', properties: ['openFile'], filters: [{ name: '普通 LRC 歌词', extensions: ['lrc'] }] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      return await readLyricsFile(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('alignment:select', async (event, raw: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const kind = z.enum(['engine', 'dictionary', 'model']).parse(raw); exportDialogOpen = true;
    try {
      const choice = await dialog.showOpenDialog(owner, { title: { engine: '选择你信任的本地 MFA 3.3 程序', dictionary: '选择本地 MFA 发音词典', model: '选择本地 MFA 声学模型' }[kind], properties: ['openFile'], ...(kind === 'engine' ? {} : { filters: [{ name: kind === 'dictionary' ? '发音词典' : '声学模型', extensions: [kind === 'dictionary' ? 'dict' : 'zip'] }] }) });
      const file = choice.canceled ? undefined : choice.filePaths[0]; if (!file) return null; alignmentGrants[kind].add(file); return file;
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('alignment:run', async (event, raw: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const request = forcedAlignmentSchema.parse(raw);
    if (!alignmentGrants.engine.has(request.engine) || !alignmentGrants.dictionary.has(request.dictionary) || !alignmentGrants.model.has(request.model)) throw new Error('请通过本次原生选择明确指定 MFA 程序、词典及模型。');
    const controller = new AbortController(); asrController = controller; mediaCheckController = controller; exportDialogOpen = true;
    try {
      const choice = await dialog.showMessageBox(owner, { type: 'question', buttons: ['取消', '运行本地声学对齐'], defaultId: 0, cancelId: 0, message: '使用给定稿件运行你选择的本地 MFA 程序？', detail: `程序：${path.basename(request.engine)}\n词典：${path.basename(request.dictionary)}\n模型：${path.basename(request.model)}\n音频：${path.basename(request.audio)}\n应用不下载模型；仅选择可信程序与模型。分词需与词典一致，结果仍需听核。不保证歌曲对齐准确度。` });
      if (choice.response !== 1) return null;
      return await runForcedAlignment(request, path.join(app.getPath('userData'), 'alignment-work-v1'), controller.signal);
    } finally { asrController = null; mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('asr:select', async (event, raw: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const kind = z.enum(['engine', 'model']).parse(raw); exportDialogOpen = true;
    try {
      const choice = await dialog.showOpenDialog(owner, { title: kind === 'engine' ? '选择你信任的本地 whisper-cli 程序' : '选择本地 GGML 模型', properties: ['openFile'], ...(kind === 'model' ? { filters: [{ name: 'GGML 模型', extensions: ['bin'] }] } : {}) });
      const file = choice.canceled ? undefined : choice.filePaths[0]; if (!file) return null; asrGrants[kind].add(file); return file;
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('asr:scan-directory', async (event) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const choice = await dialog.showOpenDialog(owner, { title: '扫描本地 whisper-cli 与 GGML 模型目录', properties: ['openDirectory'] });
      if (choice.canceled || !choice.filePaths[0]) return null;
      asrScanGrants.engine.clear(); asrScanGrants.model.clear();
      const result = await scanLocalASRDirectory(choice.filePaths[0]);
      for (const candidate of result.candidates) asrScanGrants[candidate.kind].add(candidate.path);
      return result;
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('asr:authorize-scan', (event, rawKind: unknown, rawPath: unknown) => {
    assertSender(event);
    const kind = z.enum(['engine', 'model']).parse(rawKind); const file = z.string().min(1).max(4096).parse(rawPath);
    if (!asrScanGrants[kind].has(file)) throw new Error('请先从本次原生目录扫描结果中选择文件。');
    asrGrants[kind].add(file); return file;
  });
  ipcMain.handle('asr:settings:get', (event) => { assertSender(event); return localASRSettingsStore().get(); });
  ipcMain.handle('asr:settings:save', async (event, raw: unknown) => { assertSender(event); const settings = localASRSettingsSchema.parse(raw); await localASRSettingsStore().save(settings); return settings; });
  ipcMain.handle('asr:inspect', async (event, raw: unknown) => {
    assertSender(event);
    const input = z.object({ engine: z.string().max(4096), model: z.string().max(4096) }).strict().parse(raw);
    return inspectLocalASRFiles(input);
  });
  ipcMain.handle('asr:recognize', async (event, raw: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const request = localASRSchema.parse(raw);
    if (!asrGrants.engine.has(request.engine) || !asrGrants.model.has(request.model)) throw new Error('请通过本次原生选择明确指定程序及模型。');
    const controller = new AbortController(); asrController = controller; mediaCheckController = controller; exportDialogOpen = true;
    try {
      const choice = await dialog.showMessageBox(owner, { type: 'question', buttons: ['取消', '运行本地识别'], defaultId: 0, cancelId: 0, message: '运行你选择的本地语音识别程序？', detail: `程序：${path.basename(request.engine)}\n模型：${path.basename(request.model)}\n音频：${path.basename(request.audio)}\n应用不下载模型或调用云端后备；请只运行可信程序。结果仍需人工听核。` });
      if (choice.response !== 1) return null;
      return await runLocalASR(request, path.join(app.getPath('userData'), 'asr-work-v1'), controller.signal);
    } finally { asrController = null; mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('asr:cancel', (event) => { assertSender(event); asrController?.abort(); });
  ipcMain.handle('html:render', async (event, raw: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const request = htmlAnimationSchema.parse(raw); const controller = new AbortController();
    htmlController = controller; mediaCheckController = controller; exportDialogOpen = true;
    try { return await renderHtmlAnimation(request, path.join(app.getPath('userData'), 'generated-html-v1'), controller.signal); }
    finally { htmlController = null; mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('html:cancel', (event) => { assertSender(event); htmlController?.abort(); });
  ipcMain.handle('video:preview-clip', async (event, raw: unknown) => {
    assertSender(event);
    const clip = videoClipSchema.parse(raw);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    event.sender.once('destroyed', cancel);
    try {
      const result = await inspectVideo(clip.path, { start: clip.start, thumbnail: true, signal: controller.signal });
      return result.preview!;
    } finally {
      event.sender.off('destroyed', cancel);
    }
  });
  ipcMain.handle('video:import', async (event) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const controller = new AbortController(); mediaCheckController = controller; exportDialogOpen = true;
    try {
      const choice = await dialog.showOpenDialog(owner, { title: '选择本地视频片段', properties: ['openFile'], filters: [{ name: '视频', extensions: ['mp4', 'mov', 'webm'] }] });
      if (choice.canceled || !choice.filePaths[0]) return null;
      const file = choice.filePaths[0]; const result = await inspectVideo(file, { signal: controller.signal, thumbnail: true });
      return { path: file, duration: result.duration, preview: result.preview! };
    } finally { mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('queue:overview', async (event) => { assertSender(event); await renderQueue().recover(); return renderQueue().overview(); });
  ipcMain.handle('queue:add', async (event, raw: unknown, rawMode: unknown, rawReuseCache: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    return renderQueue().add(projectSchema.parse(raw), rawMode === undefined ? 'manual' : exportModeSchema.parse(rawMode), rawReuseCache === undefined ? false : z.boolean().parse(rawReuseCache));
  });
  ipcMain.handle('queue:run', async (event, rawConcurrency: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const concurrency = rawConcurrency === undefined ? 1 : z.union([z.literal(1), z.literal(2)]).parse(rawConcurrency);
    const controller = new AbortController(); exportDialogOpen = true; mediaCheckController = controller;
    try { await renderQueue().run(controller.signal, concurrency); }
    finally { exportDialogOpen = false; mediaCheckController = null; finishClosing(); }
  });
  ipcMain.handle('queue:cancel', async (event, raw: unknown) => { assertSender(event); await renderQueue().cancel(z.string().uuid().parse(raw)); });
  ipcMain.handle('queue:priority', async (event, raw: unknown, priority: unknown) => { assertSender(event); await renderQueue().setPriority(z.string().uuid().parse(raw), z.number().int().min(0).max(2).parse(priority)); });
  ipcMain.handle('queue:output', async (event, id: unknown, previous: unknown, next: unknown) => {
    assertSender(event);
    await renderQueue().setOutput(z.string().uuid().parse(id), previous, next);
  });
  ipcMain.handle('queue:schedule', async (event, raw: unknown, scheduledAt: unknown) => {
    assertSender(event);
    await renderQueue().setSchedule(z.string().uuid().parse(raw), scheduledAt === null ? null : z.string().datetime().parse(scheduledAt));
  });
  ipcMain.handle('queue:forget', async (event, raw: unknown) => { assertSender(event); await renderQueue().forget(z.string().uuid().parse(raw)); });
  ipcMain.handle('queue:release-lock', async (event) => { assertSender(event); await renderQueue().releaseAbandonedLock(); });
  ipcMain.handle('queue:preview', async (event, raw: unknown) => {
    assertSender(event); const id = z.string().uuid().parse(raw);
    if (!await renderQueue().completed(id)) throw new Error('只能打开已完成的队列成片。');
    return videoPreviews.grant(queueOutput(queueDirectory(), id));
  });
  ipcMain.handle('queue:reveal', async (event, raw: unknown) => {
    assertSender(event); const id = z.string().uuid().parse(raw);
    if (!await renderQueue().completed(id)) throw new Error('只能定位已完成的队列成片。');
    shell.showItemInFolder(queueOutput(queueDirectory(), id));
  });
  ipcMain.handle('resources:summary', async (event) => { assertSender(event); return resourceSummary(app.getPath('userData')); });
  ipcMain.handle('draft-preview:render', async (event, raw: unknown, rawCache: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    if (draftPreviewDirectories.size >= 2) throw new Error('请先释放旧预览，再生成新预览。');
    const project = projectSchema.parse(raw); const reuse = z.boolean().parse(rawCache); const controller = new AbortController();
    draftPreviewController = controller; mediaCheckController = controller; exportDialogOpen = true;
    let preview;
    try {
      preview = await renderDraftPreview(project, path.join(app.getPath('temp'), 'yingxu-draft-previews'), controller.signal, reuse ? path.join(app.getPath('userData'), 'render-cache-v1') : undefined);
      const url = await videoPreviews.grant(preview.file); draftPreviewDirectories.set(url, preview.directory);
      return { url, reused: preview.reused, saved: preview.saved, unavailable: preview.unavailable };
    } catch (cause) { if (preview) await rm(preview.directory, { recursive: true, force: true }); throw cause; }
    finally { draftPreviewController = null; mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('draft-preview:cancel', (event) => { assertSender(event); draftPreviewController?.abort(); });
  ipcMain.handle('draft-preview:release', async (event, raw: unknown) => {
    assertSender(event); const url = z.string().max(200).parse(raw); const directory = draftPreviewDirectories.get(url);
    if (!directory) return; videoPreviews.revoke(url); await rm(directory, { recursive: true, force: true }); draftPreviewDirectories.delete(url);
  });
  ipcMain.handle('cover:preview', async (event, raw: unknown, rawIndex: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw); const index = z.number().int().min(0).max(99).parse(rawIndex); exportDialogOpen = true;
    try { return `data:image/png;base64,${(await renderCover(project, index)).toString('base64')}`; }
    finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('cover:card', async (event, raw: unknown, rawIndex: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw); const index = z.number().int().min(0).max(99).parse(rawIndex);
    if (project.scenes.length >= 100) throw new Error('分镜已达 100 个，无法插入标题卡。'); exportDialogOpen = true;
    try { return await createTitleCard(project, index, path.join(app.getPath('userData'), 'generated-title-cards')); }
    finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('cover:export', async (event, raw: unknown, rawIndex: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw); const index = z.number().int().min(0).max(99).parse(rawIndex); exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出 PNG 封面', defaultPath: '映序-封面.png', filters: [{ name: 'PNG 封面', extensions: ['png'] }] });
      return selection.canceled || !selection.filePath ? null : await writeCover(project, index, selection.filePath);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('preferences:get', (event) => { assertSender(event); return preferencesStore().get(); });
  ipcMain.handle('preferences:save', (event, raw: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    return preferencesStore().save(preferencesSchema.parse(raw));
  });
  ipcMain.handle('preferences:import', async (event) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '预览媒体默认设置备份', properties: ['openFile'], filters: [{ name: '媒体设置 JSON', extensions: ['json'] }] });
      return selection.canceled || !selection.filePaths[0] ? null : await readPreferences(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('preferences:export', async (event, raw: unknown) => {
    const owner = assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const data = preferencesSchema.parse(raw); exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出媒体默认设置（不含模型与凭据）', defaultPath: '映序-媒体默认设置.json', filters: [{ name: '媒体设置 JSON', extensions: ['json'] }] });
      if (selection.canceled || !selection.filePath) return null;
      await atomicJson(selection.filePath, data); return selection.filePath;
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('local-migration:import', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '预览本地配置迁移包', properties: ['openFile'], filters: [{ name: '映序配置迁移 JSON', extensions: ['json'] }] });
      return selection.canceled || !selection.filePaths[0] ? null : await readLocalMigration(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('local-migration:export', async (event, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const bundle = localMigrationSchema.parse(raw); exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出本地配置迁移包（不含凭据与项目媒体）', defaultPath: '映序-本地配置迁移.json', filters: [{ name: '映序配置迁移 JSON', extensions: ['json'] }] });
      return selection.canceled || !selection.filePath ? null : await writeLocalMigration(selection.filePath, bundle);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('audio:preview', async (event, raw: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    if (audioPreviewDirectories.size >= 4) throw new Error('请先释放旧试听，再生成新试听。');
    const project = projectSchema.parse(raw); const controller = new AbortController();
    audioPreviewController = controller; mediaCheckController = controller; exportDialogOpen = true;
    let preview;
    try {
      preview = await renderAudioPreview(project, path.join(app.getPath('temp'), 'yingxu-audio-previews'), controller.signal);
      const url = await videoPreviews.grant(preview.file, 'audio/mp4'); audioPreviewDirectories.set(url, preview.directory); return url;
    } catch (cause) { if (preview) await rm(preview.directory, { recursive: true, force: true }); throw cause; }
    finally { audioPreviewController = null; mediaCheckController = null; exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('audio:cancel-preview', (event) => { assertSender(event); audioPreviewController?.abort(); });
  ipcMain.handle('audio:release-preview', async (event, rawUrl: unknown) => {
    assertSender(event); const url = z.string().max(200).parse(rawUrl); const directory = audioPreviewDirectories.get(url);
    if (!directory) return;
    videoPreviews.revoke(url); await rm(directory, { recursive: true, force: true }); audioPreviewDirectories.delete(url);
  });
  ipcMain.handle('production:review', async (event, raw: unknown, rawStage: unknown) => {
    assertSender(event);
    return runProductionReviewTask(raw, rawStage, {
      busy: () => Boolean(active || activeAI || exportDialogOpen),
      start: (controller) => { mediaCheckController = controller; exportDialogOpen = true; },
      finish: () => { exportDialogOpen = false; mediaCheckController = null; finishClosing(); },
    });
  });
  ipcMain.handle('media:check', async (event, raw: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw);
    const controller = new AbortController(); mediaCheckController = controller;
    exportDialogOpen = true;
    try { return await checkProjectMedia(project, { signal: controller.signal }); }
    finally { exportDialogOpen = false; mediaCheckController = null; finishClosing(); }
  });
  ipcMain.handle('recovery:get', (event) => { assertSender(event); return recoveryStore().overview(); });
  ipcMain.handle('recovery:diagnostic-checks', async (event) => {
    assertSender(event);
    const overview = await recoveryStore().overview();
    const resources = await resourceSummary(app.getPath('userData')).catch(() => undefined);
    return localDiagnosticSnapshot(app.getPath('userData'), overview, resources, recoveryStore());
  });
  ipcMain.handle('recovery:cleanup-dismissed', async (event) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('请先等待当前任务结束或取消。');
    return recoveryStore().cleanupDismissedDrafts();
  });
  ipcMain.handle('recovery:diagnostics', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('请先等待当前任务结束或取消。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出诊断报告', defaultPath: '映序-诊断报告.json', filters: [{ name: 'JSON 诊断报告', extensions: ['json'] }] });
      if (selection.canceled || !selection.filePath) return null;
      const overview = await recoveryStore().overview();
      const resources = await resourceSummary(app.getPath('userData'));
      const diagnostics = await localDiagnosticSnapshot(app.getPath('userData'), overview, resources, recoveryStore());
      const report = diagnosticReport(overview, { version: app.getVersion(), platform: process.platform, arch: process.arch }, resources, diagnostics);
      await atomicJson(selection.filePath, report);
      return selection.filePath;
    } catch { throw new Error('诊断报告写入失败，请检查目标位置和磁盘空间。'); }
    finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('recovery:save', async (event, raw: unknown) => {
    assertSender(event);
    try { return await recoveryStore().saveDraft(raw as Parameters<RecoveryStore['saveDraft']>[0]); }
    catch { throw new Error('自动草稿保存失败，旧草稿未覆盖。请检查磁盘空间／权限并手动保存项目。'); }
  });
  ipcMain.handle('recovery:dismiss', (event, id: unknown, revision: unknown) => { assertSender(event); return recoveryStore().dismissDraft(z.string().uuid().parse(id), z.number().int().nonnegative().parse(revision)); });
  ipcMain.handle('recovery:load', async (event, id: unknown, digest: unknown) => {
    assertSender(event);
    const draft = await recoveryStore().loadDraft(z.string().uuid().parse(id), z.string().regex(/^[a-f0-9]{64}$/u).optional().parse(digest));
    const previews: Record<string, string> = {};
    for (const scene of draft.project.scenes) if (scene.imagePath && !previews[scene.imagePath]) {
      try { previews[scene.imagePath] = await thumbnail(scene.imagePath); } catch { /* 保留缺失引用，允许继续编辑。 */ }
    }
    for (const scene of draft.project.scenes) if (scene.video && !previews[videoPreviewKey(scene.video)]) {
      try { previews[videoPreviewKey(scene.video)] = (await inspectVideo(scene.video.path, { start: scene.video.start, thumbnail: true })).preview!; } catch { /* 保留缺失视频引用。 */ }
    }
    return { draft, previews };
  });
  ipcMain.handle('recovery:check', (event, taskId: unknown, artifactId: unknown) => { assertSender(event); return recoveryStore().checkArtifact(z.string().uuid().parse(taskId), z.string().uuid().parse(artifactId)); });
  ipcMain.handle('recovery:prepare', async (event, taskId: unknown, artifactId: unknown, rawScene: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try { return await recoveryStore().prepareArtifact(z.string().uuid().parse(taskId), z.string().uuid().parse(artifactId), sceneSchema.parse(rawScene)); }
    finally { exportDialogOpen = false; }
  });
  ipcMain.on('recovery:close-ready', (event, nonce: unknown, ok: unknown) => {
    try { assertSender(event); } catch { return; }
    if (closeCheckpoint && closeCheckpoint.nonce === nonce) closeCheckpoint.resolve(ok === true);
  });
  ipcMain.handle('subtitles:import', async (event, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw); exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '导入普通字幕并预览', properties: ['openFile'], filters: [{ name: 'SRT／ASS 字幕', extensions: ['srt', 'ass'] }] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      const file = selection.filePaths[0]; const format = z.enum(['srt', 'ass']).parse(path.extname(file).slice(1).toLowerCase());
      const handle = await open(file, 'r');
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('字幕文件超过 2 MiB 或不是普通文件。');
        const buffer = Buffer.alloc(info.size + 1); let bytesRead = 0;
        while (bytesRead < buffer.length) {
          const next = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead);
          if (!next.bytesRead) break; bytesRead += next.bytesRead;
        }
        const after = await handle.stat();
        if (bytesRead !== info.size || after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs) throw new Error('字幕文件在读取时改变，请重新选择。');
        return importSubtitleText(project, new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead)), format);
      } finally { await handle.close(); }
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('visual-library:import', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '导入角色与提示词库并预览', properties: ['openFile'], filters: [{ name: '角色与提示词库', extensions: ['json'] }] });
      return selection.canceled || !selection.filePaths[0] ? null : await readVisualLibrary(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('visual-library:export', async (event, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const library = visualLibrarySchema.parse(raw); exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出角色与提示词库', defaultPath: '角色与提示词库.json', filters: [{ name: '角色与提示词库', extensions: ['json'] }] });
      return selection.canceled || !selection.filePath ? null : await writeVisualLibrary(selection.filePath, library);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('manuscript:export', async (event, name: unknown, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const text = checkMarkdown(raw);
    const title = Array.from(z.string().trim().min(1).max(100).parse(name)).slice(0, 60).join('').replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').replace(/^\.+/u, '') || '稿件';
    exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '将稿件正文另存为新文件', defaultPath: title + '.md', filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }] });
      return selection.canceled || !selection.filePath ? null : await writeMarkdown(selection.filePath, text);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('scene-plan:import', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '导入分镜协作 JSON 并预览', properties: ['openFile'], filters: [{ name: '分镜协作 JSON', extensions: ['json'] }] });
      return selection.canceled || !selection.filePaths[0] ? null : await readScenePlan(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('scene-plan:export', async (event, raw: unknown, title?: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const plan = parseScenePlanFile(raw, 'export');
    const name = Array.isArray(plan) ? z.string().max(100).optional().parse(title)?.trim() || '分句提示词' : plan.title;
    const defaultPath = name.replace(/[\\/:]/gu, '-') + (Array.isArray(plan) ? '_提示词.json' : '-分镜协作.json');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出分镜协作 JSON', defaultPath, filters: [{ name: '分镜协作 JSON', extensions: ['json'] }] });
      return selection.canceled || !selection.filePath ? null : await writeScenePlan(selection.filePath, plan);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('book-selection:export', async (event, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const entries = bookSelectionSchema.parse(raw); exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: '导出完整书单 XLSX', defaultPath: '映序-完整书单.xlsx', filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }] });
      return selection.canceled || !selection.filePath ? null : await exportBookSelectionXlsx(selection.filePath, entries);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('subtitles:export', async (event, raw: unknown, workspaceId: unknown, rawFormat: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw);
    const format = z.enum(['srt', 'ass']).parse(rawFormat ?? 'srt');
    if (format === 'ass') projectAss(project); else projectSrt(project); // 先校验，不要求素材存在。
    exportDialogOpen = true;
    try {
      const selection = await dialog.showSaveDialog(owner, { title: `导出 ${format.toUpperCase()} 字幕`, defaultPath: `${project.title.replace(/[/:]/g, '-')}.${format}`, filters: [{ name: `${format.toUpperCase()} 字幕`, extensions: [format] }] });
      if (selection.canceled || !selection.filePath) return null;
      const store = recoveryStore(); const record = await store.begin(format, 1, z.string().uuid().optional().parse(workspaceId));
      try {
        const output = await exportSubtitles(project, selection.filePath, format);
        try { await store.item(record, { kind: format, path: output }); } catch { store.noteWriteFailure(); }
        await finishRecord(store, record, 'done'); return output;
      } catch (error) { await finishRecord(store, record, 'failed'); throw error; }
    } finally { exportDialogOpen = false; }
  });
  ipcMain.handle('recovery:prepare-cache', async (event, rawTaskId: unknown, rawArtifactId: unknown, rawProject: unknown, rawTargetId: unknown, rawSize: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const taskId = z.string().uuid().parse(rawTaskId); const artifactId = z.string().uuid().parse(rawArtifactId);
    const project = projectSchema.parse(rawProject); const targetId = z.string().min(1).max(100).parse(rawTargetId); const size = z.enum(imageSizes).parse(rawSize);
    exportDialogOpen = true;
    try {
      const store = recoveryStore(); const context = await store.parameters(taskId); const artifact = context.artifacts.find((entry) => entry.id === artifactId);
      if (!artifact || (artifact.kind !== 'image' && artifact.kind !== 'speech')) throw new Error('此产物不支持生成缓存关联。');
      const view = await aiStore(artifact.kind).getView();
      assertCachedGeneration(context.parameters, artifact.kind, artifact.sceneId, project, targetId, size, view.settings);
      return await store.prepareArtifact(taskId, artifactId, project.scenes.find((scene) => scene.id === targetId)!);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('speech:settings:get', (event) => { assertSender(event); return aiStore('speech').getView(); });
  ipcMain.handle('recovery:prepare-text', async (event, rawTaskId: unknown, rawArtifactId: unknown, rawRequest: unknown) => {
    assertSender(event); if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const taskId = z.string().uuid().parse(rawTaskId); const artifactId = z.string().uuid().parse(rawArtifactId); const request = textRecoveryRequestSchema.parse(rawRequest);
    exportDialogOpen = true;
    try { return await recoveryStore().prepareTextCandidate(taskId, artifactId, request, (await aiStore().getView()).settings); }
    finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('speech:settings:save', (event, raw: unknown) => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) throw new Error('已有任务进行中，请先取消或等待完成。');
    return aiStore('speech').save(raw);
  });
  ipcMain.handle('speech:preview', async (event, filePath: unknown) => {
    assertSender(event);
    if (typeof filePath !== 'string' || filePath.length > 4096) throw new Error('配音路径无效。');
    try {
      const wave = await loadPcmWave(filePath);
      return `data:audio/wav;base64,${wave.buffer.toString('base64')}`;
    } catch { throw new Error('配音文件缺失或不是支持的 PCM16 WAV，请重新生成。'); }
  });
  ipcMain.handle('speech:generate', async (event, raw: unknown, revision: unknown): Promise<SpeechOutcome> => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) return { ok: false, error: { code: 'busy', message: '已有任务正在进行，请先等待完成或取消。' } };
    const parsed = speechRequestSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: { code: 'config', message: '配音参数无效，请检查文字、音色、语速及分镜编号。' } };
    const task = { id: parsed.data.id, controller: new AbortController() };
    activeAI = task;
    const store = recoveryStore(); let record: string | undefined;
    try {
      record = await store.begin('speech', parsed.data.scenes.length, parsed.data.workspaceId, undefined, parsed.data.id);
      const credentials = await aiStore('speech').getCredentials(revision);
      await store.setParameters(record, generationParameters('speech', parsed.data, credentials.settings));
      const batch = await generateSpeechBatch({ ...credentials, request: parsed.data, signal: task.controller.signal,
        directory: path.join(app.getPath('userData'), 'generated-speech'),
        onPhase: (phase) => phaseRecord(store, record!, phase),
        onProgress: (progress) => { if (window && !window.isDestroyed()) window.webContents.send('speech:progress', progress); },
        onItem: async (item) => { try { await store.item(record!, item.ok ? { kind: 'speech', path: item.clip.path, sceneId: item.sceneId, speech: item.clip } : undefined); } catch (error) { store.noteWriteFailure(); throw error; } },
      });
      await finishRecord(store, record, batch.state === 'cancelled' ? 'cancelled' : batch.state === 'stopped' ? 'partial' : 'done');
      return { ok: true, batch };
    } catch (error) {
      if (record) await finishRecord(store, record, 'failed');
      return { ok: false, error: { code: 'config', message: error instanceof DuplicateRequestError || error instanceof ProfileChangedError ? error.message : '无法读取配音配置或写入任务记录；未自动重试，请检查模型设置及磁盘权限。' } };
    } finally {
      if (activeAI?.id === task.id) activeAI = null;
      finishClosing();
    }
  });
  ipcMain.handle('image:settings:get', (event) => { assertSender(event); return aiStore('image').getView(); });
  ipcMain.handle('image:settings:save', (event, raw: unknown) => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) throw new Error('已有任务进行中，请先取消或等待完成。');
    return aiStore('image').save(raw);
  });
  ipcMain.handle('image:preview', (event, filePath: unknown) => {
    assertSender(event);
    if (typeof filePath !== 'string' || filePath.length > 4096) throw new Error('图片路径无效。');
    return thumbnail(filePath);
  });
  ipcMain.handle('image:generate', async (event, raw: unknown, revision: unknown): Promise<ImageOutcome> => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) return { ok: false, error: { code: 'busy', message: '已有任务正在进行，请先等待完成或取消。' } };
    const parsed = imageRequestSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: { code: 'config', message: '生图参数无效，请检查提示词、尺寸及分镜编号。' } };
    const task = { id: parsed.data.id, controller: new AbortController() };
    activeAI = task;
    const store = recoveryStore(); let record: string | undefined;
    try {
      record = await store.begin('image', parsed.data.scenes.length, parsed.data.workspaceId, undefined, parsed.data.id);
      const credentials = await aiStore('image').getCredentials(revision);
      await store.setParameters(record, generationParameters('image', parsed.data, credentials.settings));
      const batch = await generateImageBatch({ ...credentials, request: parsed.data, signal: task.controller.signal,
        directory: path.join(app.getPath('userData'), 'generated-images'),
        onPhase: (phase) => phaseRecord(store, record!, phase),
        onProgress: (progress) => { if (window && !window.isDestroyed()) window.webContents.send('image:progress', progress); },
        onItem: async (item) => { try { await store.item(record!, item.ok ? { kind: 'image', path: item.candidate.path, sceneId: item.sceneId, image: item.candidate } : undefined); } catch (error) { store.noteWriteFailure(); throw error; } },
      });
      await finishRecord(store, record, batch.state === 'cancelled' ? 'cancelled' : batch.state === 'stopped' ? 'partial' : 'done');
      return { ok: true, batch };
    } catch (error) {
      if (record) await finishRecord(store, record, 'failed');
      return { ok: false, error: { code: 'config', message: error instanceof DuplicateRequestError || error instanceof ProfileChangedError ? error.message : '无法读取图片配置或写入任务记录；未自动重试，请检查模型设置及磁盘权限。' } };
    } finally {
      if (activeAI?.id === task.id) activeAI = null;
      finishClosing();
    }
  });
  ipcMain.handle('ai:settings:get', (event) => { assertSender(event); return aiStore().getView(); });
  ipcMain.handle('ai:settings:save', (event, raw: unknown) => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) throw new Error('已有任务进行中，请先取消或等待完成再修改设置。');
    return aiStore().save(raw);
  });
  ipcMain.handle('ai:profiles:get', (event, rawKind: unknown) => {
    assertSender(event);
    return aiStore(aiModelKindSchema.parse(rawKind)).getView();
  });
  ipcMain.handle('ai:profiles:manage', (event, rawKind: unknown, rawAction: unknown) => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) throw new Error('已有任务进行中，请先取消或等待完成再修改设置。');
    const kind = aiModelKindSchema.parse(rawKind);
    const action = aiProfileMutationSchema.parse(rawAction);
    return aiStore(kind).mutate(action);
  });
  ipcMain.handle('ai:run', async (event, raw: unknown, revision: unknown): Promise<AIOutcome> => {
    assertSender(event);
    if (activeAI || active || exportDialogOpen) return { ok: false, error: { code: 'busy', message: '已有任务正在进行，请先等待完成或取消。' } };
    const parsed = aiRequestSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: { code: 'config', message: '请求参数不符合要求，请检查文案和补充要求。' } };
    const task = { id: parsed.data.id, controller: new AbortController() };
    activeAI = task;
    const store = recoveryStore(); let record: string | undefined;
    try {
      record = await store.begin(parsed.data.kind, 1, parsed.data.workspaceId, undefined, parsed.data.id);
      const credentials = await aiStore().getCredentials(revision);
      await store.setParameters(record, generationParameters(parsed.data.kind, parsed.data, credentials.settings));
      const result = await requestAI({ ...credentials, request: parsed.data, signal: task.controller.signal,
        onDelta: text => {
          if (!event.sender.isDestroyed() && activeAI === task && !task.controller.signal.aborted) event.sender.send('ai:manuscript-delta', { id: task.id, text });
        }, onPhase: (phase) => phaseRecord(store, record!, phase), onUsage: async (usage) => {
        try { await store.usage(record!, usage); }
        catch { store.noteWriteFailure(); throw new AIRequestError('config', '用量记录写入失败，已停止后续处理；服务端可能已计费，请先核对任务记录。'); }
      } });
      await phaseRecord(store, record, 'writing');
      try { await store.textResult(record, result); } catch { store.noteWriteFailure(); }
      await finishRecord(store, record, 'done');
      return { ok: true, result };
    } catch (error) {
      if (record) await finishRecord(store, record, error instanceof AIRequestError && error.code === 'cancelled' ? 'cancelled' : 'failed');
      if (error instanceof AIRequestError) return { ok: false, error: { code: error.code, message: error.message } };
      if (error instanceof DuplicateRequestError || error instanceof ProfileChangedError) return { ok: false, error: { code: 'config', message: error.message } };
      return { ok: false, error: { code: 'config', message: '无法读取模型配置或写入任务记录；未自动重试，请检查设置及磁盘权限。' } };
    } finally {
      if (activeAI?.id === task.id) activeAI = null;
      finishClosing();
    }
  });
  ipcMain.handle('ai:cancel', (event, id: unknown) => {
    assertSender(event);
    if (typeof id === 'string' && id === activeAI?.id) activeAI.controller.abort();
  });
  ipcMain.handle('project:demo', async (event) => {
    assertSender(event);
    const project = await createDemo(path.join(app.getPath('userData'), 'demo-assets'));
    const previews: Record<string, string> = {};
    for (const scene of project.scenes) if (scene.imagePath) previews[scene.imagePath] = await thumbnail(scene.imagePath);
    return { project, previews, filePath: '' };
  });
  ipcMain.handle('media:paste-album-image', async (event, data: unknown) => {
    assertSender(event);
    return savePastedImage(path.join(app.getPath('userData'), 'album-images'), data);
  });
  ipcMain.handle('media:images', async (event) => {
    const owner = assertSender(event);
    const selection = await dialog.showOpenDialog(owner, { title: '导入分镜图片', properties: ['openFile', 'multiSelections'], filters: [{ name: '图片', extensions: IMAGE_EXTENSIONS.map((ext) => ext.slice(1)) }] });
    if (selection.canceled) return [];
    if (selection.filePaths.length > 100) throw new Error('一次最多导入 100 张图片。');
    const result: ImportedImage[] = [];
    for (const filePath of selection.filePaths) result.push({ path: filePath, preview: await thumbnail(filePath) });
    return result;
  });
  ipcMain.handle('media:audio', async (event) => {
    const owner = assertSender(event);
    const selection = await dialog.showOpenDialog(owner, { title: '导入配音或背景音乐', properties: ['openFile'], filters: [{ name: '音频', extensions: AUDIO_EXTENSIONS.map((ext) => ext.slice(1)) }] });
    if (selection.canceled) return null;
    await assertMedia(selection.filePaths[0], AUDIO_EXTENSIONS);
    return selection.filePaths[0];
  });
  ipcMain.handle('media:reveal-audio', async (event, rawPath: unknown) => {
    assertSender(event);
    const filePath = z.string().min(1).max(4096).parse(rawPath);
    await assertMedia(filePath, AUDIO_EXTENSIONS);
    shell.showItemInFolder(filePath);
  });
  ipcMain.handle('media:open-audio-directory', async (event, rawPath: unknown) => {
    assertSender(event);
    const filePath = z.string().min(1).max(4096).parse(rawPath);
    await assertMedia(filePath, AUDIO_EXTENSIONS);
    const directory = path.dirname(filePath);
    const error = await shell.openPath(directory);
    if (error) throw new Error(`无法打开音频目录：${error}`);
    return directory;
  });
  ipcMain.handle('media:save-audio', async (event, rawPath: unknown) => {
    const owner = assertSender(event);
    const filePath = z.string().min(1).max(4096).parse(rawPath);
    await assertMedia(filePath, AUDIO_EXTENSIONS);
    const selection = await dialog.showSaveDialog(owner, {
      title: '另存本地配音',
      defaultPath: path.basename(filePath),
      filters: [{ name: '音频', extensions: AUDIO_EXTENSIONS.map((ext) => ext.slice(1)) }],
    });
    if (selection.canceled || !selection.filePath) return null;
    const target = selection.filePath.toLowerCase().endsWith(path.extname(filePath).toLowerCase())
      ? selection.filePath
      : `${selection.filePath}${path.extname(filePath)}`;
    await copyVoiceAudio(filePath, target);
    return target;
  });
  ipcMain.handle('voice-lab:scan', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '扫描本地配音历史目录', properties: ['openDirectory'] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      return await scanVoiceLabDirectory(selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('voice-lab:generate', async (event, raw: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const request = voiceLabPreviewRequestSchema.parse(raw);
    exportDialogOpen = true;
    try {
      return await generateVoiceLabPreview(request, path.join(app.getPath('userData'), 'voice-lab-previews'), (progress) => {
        if (window && !window.isDestroyed()) window.webContents.send('voice-lab:progress', progress);
      });
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('voice-lab:save-mp3', async (event, rawPath: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const filePath = z.string().min(1).max(4096).parse(rawPath);
    exportDialogOpen = true;
    try {
      const source = path.resolve(filePath);
      const selection = await dialog.showSaveDialog(owner, {
        title: '另存本地配音 MP3',
        defaultPath: `${path.basename(source, path.extname(source))}.mp3`,
        filters: [{ name: 'MP3 音频', extensions: ['mp3'] }],
      });
      if (selection.canceled || !selection.filePath) return null;
      const target = selection.filePath.toLowerCase().endsWith('.mp3') ? selection.filePath : `${selection.filePath}.mp3`;
      await encodeVoiceLabPreviewMp3(source, target);
      return target;
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('playground:save-asset', async (event, rawJob: unknown, rawKind: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const job = playgroundJobSchema.parse(rawJob); const kind = playgroundAssetKindSchema.parse(rawKind);
    exportDialogOpen = true;
    try {
      const extension = kind === 'image' ? 'png' : 'mp4';
      const selection = await dialog.showSaveDialog(owner, {
        title: kind === 'image' ? '保存画图实验室本地图片' : '保存画图实验室本地视频',
        defaultPath: `映序-画图实验室-${job.id.slice(0, 8)}.${extension}`,
        filters: [{ name: kind === 'image' ? 'PNG 图片' : 'MP4 视频', extensions: [extension] }],
      });
      return selection.canceled || !selection.filePath ? null : await writePlaygroundAsset(job, kind, selection.filePath);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('playground:save-assets', async (event, rawJobs: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const jobs = playgroundJobsSchema.parse(rawJobs);
    if (!jobs.length) return null;
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '选择画图实验室批量下载目录', properties: ['openDirectory', 'createDirectory'] });
      return selection.canceled || !selection.filePaths[0] ? null : await writePlaygroundAssets(jobs, selection.filePaths[0]);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('project:save', async (event, raw: unknown) => {
    const owner = assertSender(event);
    const project = projectSchema.parse(raw);
    const serialized = JSON.stringify(project, null, 2);
    if (Buffer.byteLength(serialized) > MAX_PROJECT_BYTES) throw new Error('项目及改写记录超过 32 MiB，请精简内容后再保存。');
    const selection = await dialog.showSaveDialog(owner, { title: '保存项目', defaultPath: `${project.title.replace(/[/:]/g, '-')}.yingxu.json`, filters: [{ name: '映序项目', extensions: ['json'] }] });
    if (selection.canceled || !selection.filePath) return null;
    await saveProjectFile(selection.filePath, project);
    await projectCatalog().remember(selection.filePath, project);
    return selection.filePath;
  });
  ipcMain.handle('project:open', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true; const controller = new AbortController(); mediaCheckController = controller;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '打开映序项目或项目包内 JSON', properties: ['openFile'], filters: [{ name: '映序项目', extensions: ['json'] }] });
      if (selection.canceled) return null;
      const filePath = selection.filePaths[0];
      return await openProjectData(filePath, controller.signal);
    } finally { exportDialogOpen = false; mediaCheckController = null; finishClosing(); }
  });
  ipcMain.handle('project:package', async (event, raw: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw); const controller = new AbortController();
    exportDialogOpen = true; packageController = controller; mediaCheckController = controller;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '选择项目包的目标父目录（将创建独立新目录）', properties: ['openDirectory', 'createDirectory'] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      return await packageProject(project, selection.filePaths[0], { signal: controller.signal });
    } finally { exportDialogOpen = false; packageController = null; mediaCheckController = null; finishClosing(); }
  });
  ipcMain.handle('project:cancel-package', (event) => { assertSender(event); packageController?.abort(); });
  ipcMain.handle('project:catalog', (event) => { assertSender(event); return projectCatalog().overview(); });
  ipcMain.handle('project:catalog-scan', async (event) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    exportDialogOpen = true;
    try {
      const selection = await dialog.showOpenDialog(owner, { title: '扫描未登记的映序项目目录', properties: ['openDirectory'] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      return await scanProjectDirectory(selection.filePaths[0], (await projectCatalog().overview()).entries);
    } finally { exportDialogOpen = false; finishClosing(); }
  });
  ipcMain.handle('project:catalog-register', async (event, rawPaths: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const paths = z.array(z.string().min(1).max(4096)).max(100).parse(rawPaths);
    let registered = 0;
    for (const file of paths) {
      const project = await readProjectFile(file);
      if (await projectCatalog().remember(file, project)) registered += 1;
    }
    return registered;
  });
  ipcMain.handle('project:catalog-archive', async (event, id: unknown, archived: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    await projectCatalog().archive(z.string().uuid().parse(id), z.boolean().parse(archived));
  });
  ipcMain.handle('project:catalog-open', async (event, id: unknown) => {
    assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const controller = new AbortController(); exportDialogOpen = true; mediaCheckController = controller;
    try { return await openProjectData((await projectCatalog().find(z.string().uuid().parse(id))).path, controller.signal); }
    finally { exportDialogOpen = false; mediaCheckController = null; finishClosing(); }
  });
  ipcMain.handle('file-cli:status', async (event) => { assertSender(event); return fileCliService().status(); });
  ipcMain.handle('file-cli:enabled', async (event, raw: unknown) => { assertSender(event); return fileCliService().setEnabled(z.boolean().parse(raw)); });
  ipcMain.handle('file-cli:scan', async (event) => { assertSender(event); await fileCliService().scanOnce(); return fileCliService().status(); });
  ipcMain.handle('export:start', async (event, raw: unknown, workspaceId: unknown, rawMode: unknown, rawReuse: unknown) => {
    const owner = assertSender(event);
    if (active || activeAI || exportDialogOpen) throw new Error('已有任务正在进行。');
    const project = projectSchema.parse(raw);
    const context = z.string().uuid().optional().parse(workspaceId);
    const mode = exportModeSchema.parse(rawMode ?? (project.production ? 'production' : 'manual'));
    const reuseCache = z.boolean().parse(rawReuse ?? false);
    const controller = new AbortController(); mediaCheckController = controller;
    exportDialogOpen = true;
    let filePath: string | undefined;
    let report: Awaited<ReturnType<typeof checkProjectMedia>>;
    let exportContext: ProductionExportContext;
    const job = { id: randomUUID(), controller };
    try {
      if (mode === 'manual' && project.production) {
        const confirmation = await dialog.showMessageBox(owner, { type: 'warning', buttons: ['返回制作流程', '确认手动导出'], defaultId: 0, cancelId: 0,
          message: '手动导出将跳过制作计划与人工审核门槛。', detail: '仍会重新检查素材及启用的字幕；允许缺少按镜配音的镜头静音。结果不会补齐制作审核，也不表示制作流程已完成。' });
        controller.signal.throwIfAborted();
        if (confirmation.response !== 1) return null;
      }
      const readiness = await prepareProductionExport(project, mode, { signal: controller.signal });
      if (!readiness.ready) return { blocked: true as const, report: readiness.report, problems: readiness.problems };
      report = readiness.report; exportContext = readiness.context;
      const selection = await dialog.showSaveDialog(owner, { title: '导出 MP4', defaultPath: `${project.title.replace(/[/:]/g, '-')}.mp4`, filters: [{ name: 'MP4 视频', extensions: ['mp4'] }] });
      controller.signal.throwIfAborted();
      if (selection.canceled || !selection.filePath) return null;
      filePath = selection.filePath;
      // 在释放预检互斥前转交给渲染互斥，关闭取消沿用同一信号。
      active = job;
    } finally { exportDialogOpen = false; mediaCheckController = null; finishClosing(); }
    const store = recoveryStore(); let record: string;
    try { record = await store.begin('mp4', 1, context, exportContext); }
    catch { active = null; finishClosing(); throw new Error('无法写入导出任务记录，未开始渲染；请检查磁盘空间／权限。'); }
    // 延至下个事件循环，让渲染进程先收到任务 ID。
    setImmediate(() => {
      void exportVideo({
        project, outputPath: filePath!, signal: job.controller.signal,
        ...(reuseCache ? { cacheDirectory: path.join(app.getPath('userData'), 'render-cache-v1') } : {}),
        onPhase: (phase) => phaseRecord(store, record, phase),
        onProgress: (percent, message) => publish({ jobId: job.id, percent, message, state: 'running' }),
      }).then(async (outputPath) => {
        try { await store.item(record, { kind: 'mp4', path: outputPath }); } catch { store.noteWriteFailure(); }
        await finishRecord(store, record, 'done');
        knownOutputs.add(outputPath);
        publish({ jobId: job.id, percent: 100, message: 'MP4 导出完成', state: 'done', outputPath });
      }).catch(async (error: unknown) => {
        const cancelled = error instanceof ExportCancelled;
        await finishRecord(store, record, cancelled ? 'cancelled' : 'failed');
        publish({ jobId: job.id, percent: 0, message: error instanceof Error ? error.message : '导出失败', state: cancelled ? 'cancelled' : 'error' });
      }).finally(() => {
        if (active?.id === job.id) active = null;
        finishClosing();
      });
    });
    return { jobId: job.id, report };
  });
  ipcMain.handle('export:cancel', (event) => { assertSender(event); active?.controller.abort(); });
  ipcMain.handle('production:stop', async (event) => {
    assertSender(event); active?.controller.abort(); activeAI?.controller.abort(); mediaCheckController?.abort();
    await queue?.stop();
  });
  ipcMain.handle('export:reveal', (event, filePath: unknown) => {
    assertSender(event);
    if (typeof filePath !== 'string' || !knownOutputs.has(filePath)) throw new Error('只能定位本次导出的文件。');
    shell.showItemInFolder(filePath);
  });
  ipcMain.handle('export:preview', async (event, filePath: unknown, taskId: unknown, artifactId: unknown) => {
    assertSender(event);
    if (typeof filePath === 'string' && knownOutputs.has(filePath)) return videoPreviews.grant(filePath);
    const task = z.string().uuid().parse(taskId); const artifact = z.string().uuid().parse(artifactId);
    const overview = await recoveryStore().overview();
    const record = overview.tasks.find((item) => item.id === task)?.artifacts.find((item) => item.id === artifact && item.kind === 'mp4');
    if (!record || !(await recoveryStore().checkArtifact(task, artifact)).valid) throw new Error('成片记录不存在或核验未通过。');
    return videoPreviews.grant(record.path);
  });
  ipcMain.handle('export:preview-release', (event, url: unknown) => { assertSender(event); videoPreviews.revoke(z.string().max(200).parse(url)); });
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1440, height: 940, minWidth: 1120, minHeight: 740, backgroundColor: '#0d1017',
    title: '映序 · 本地视频工作台',
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => { event.preventDefault(); });
  window.webContents.on('will-prevent-unload', (event) => {
    if (!window) return;
    const choice = dialog.showMessageBoxSync(window, {
      type: 'question', buttons: ['返回保存', '退出（保留已写草稿）'], defaultId: 0, cancelId: 0,
      message: '当前项目有未手动保存的更改。', detail: closeSaved ? '最新编辑已写入独立自动草稿；退出后可恢复。手动项目文件及原始素材不会被改写。' : '自动草稿写入未确认，退出可能丢失最新编辑。建议返回手动保存；原始素材不会被删除。',
    });
    // Electron 中 preventDefault 表示忽略页面的阻止卸载请求。
    if (choice === 1) event.preventDefault();
  });
  window.on('close', (event) => {
    if (closeAllowed) { closeAllowed = false; return; }
    if (active || activeAI || mediaCheckController) {
      const result = dialog.showMessageBoxSync(window!, { type: 'question', buttons: ['继续任务', '取消并退出'], defaultId: 0, cancelId: 0, message: mediaCheckController ? '素材正在检查，确定取消并关闭吗？' : active ? '视频正在导出，确定取消并关闭吗？' : 'AI 请求进行中，确定取消并关闭吗？', detail: activeAI ? '取消本地请求不保证服务端停止处理或计费。' : undefined });
      if (result === 0) event.preventDefault();
      else {
        event.preventDefault();
        closeAfterTask = true;
        active?.controller.abort();
        activeAI?.controller.abort();
        mediaCheckController?.abort();
      }
      return;
    }
    event.preventDefault();
    if (closeCheckpoint) return;
    const owner = window!; const nonce = randomUUID();
    void new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 5000);
      closeCheckpoint = { nonce, resolve: (ok) => { clearTimeout(timer); resolve(ok); } };
      owner.webContents.send('recovery:before-close', nonce);
    }).then((ok) => {
      closeCheckpoint = null; closeSaved = ok;
      if (!owner.isDestroyed()) { closeAllowed = true; owner.close(); }
    });
  });
  window.on('closed', () => { activeAI?.controller.abort(); mediaCheckController?.abort(); window = null; });
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(rendererPath);
}

void app.whenReady().then(() => { protocol.handle('yingxu-media', (request) => videoPreviews.respond(request)); registerIPC(); createWindow(); });
app.on('window-all-closed', () => {
  if (renderQueueScheduler) { clearInterval(renderQueueScheduler); renderQueueScheduler = undefined; }
  active?.controller.abort(); activeAI?.controller.abort(); mediaCheckController?.abort();
  void fileCli?.stop();
  const cleanup = [...audioPreviewDirectories.entries()].map(async ([url, directory]) => {
    videoPreviews.revoke(url); await rm(directory, { recursive: true, force: true }); audioPreviewDirectories.delete(url);
  });
  cleanup.push(...[...draftPreviewDirectories.entries()].map(async ([url, directory]) => {
    videoPreviews.revoke(url); await rm(directory, { recursive: true, force: true }); draftPreviewDirectories.delete(url);
  }));
  void Promise.allSettled(cleanup).then(() => app.quit());
});
