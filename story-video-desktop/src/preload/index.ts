import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopAPI, ExportProgress } from '../shared/project';
import type { ImageProgress } from '../shared/images';
import type { SpeechProgress } from '../shared/speech';

const api: DesktopAPI = {
  reviewProduction: (project, stage) => ipcRenderer.invoke('production:review', project, stage),
  checkProjectMedia: (project) => ipcRenderer.invoke('media:check', project),
  getRecovery: () => ipcRenderer.invoke('recovery:get'),
  getDiagnosticChecks: () => ipcRenderer.invoke('recovery:diagnostic-checks'),
  cleanupDismissedDrafts: () => ipcRenderer.invoke('recovery:cleanup-dismissed'),
  exportDiagnostics: () => ipcRenderer.invoke('recovery:diagnostics'),
  resourceSummary: () => ipcRenderer.invoke('resources:summary'),
  importVideoClip: () => ipcRenderer.invoke('video:import'),
  previewVideoClip: (clip) => ipcRenderer.invoke('video:preview-clip', clip),
  renderHtmlAnimation: (request) => ipcRenderer.invoke('html:render', request),
  cancelHtmlAnimation: () => ipcRenderer.invoke('html:cancel'),
  selectLocalASRFile: (kind) => ipcRenderer.invoke('asr:select', kind),
  scanLocalASRDirectory: () => ipcRenderer.invoke('asr:scan-directory'),
  authorizeLocalASRFile: (kind, file) => ipcRenderer.invoke('asr:authorize-scan', kind, file),
  getLocalASRSettings: () => ipcRenderer.invoke('asr:settings:get'),
  saveLocalASRSettings: (settings) => ipcRenderer.invoke('asr:settings:save', settings),
  inspectLocalASRFiles: (input) => ipcRenderer.invoke('asr:inspect', input),
  recognizeLocalAudio: (request) => ipcRenderer.invoke('asr:recognize', request),
  cancelLocalASR: () => ipcRenderer.invoke('asr:cancel'),
  selectAlignmentFile: (kind) => ipcRenderer.invoke('alignment:select', kind),
  alignLocalAudio: (request) => ipcRenderer.invoke('alignment:run', request),
  importLyrics: () => ipcRenderer.invoke('lyrics:import'),
  getRenderQueue: () => ipcRenderer.invoke('queue:overview'),
  addRenderQueue: (project, mode, reuseCache) => ipcRenderer.invoke('queue:add', project, mode, reuseCache),
  runRenderQueue: (concurrency) => ipcRenderer.invoke('queue:run', concurrency),
  setRenderQueuePriority: (id, priority) => ipcRenderer.invoke('queue:priority', id, priority),
  setRenderQueueSchedule: (id, scheduledAt) => ipcRenderer.invoke('queue:schedule', id, scheduledAt),
  setRenderQueueOutput: (id, previous, next) => ipcRenderer.invoke('queue:output', id, previous, next),
  cancelRenderQueue: (id) => ipcRenderer.invoke('queue:cancel', id),
  forgetRenderQueue: (id) => ipcRenderer.invoke('queue:forget', id),
  releaseRenderQueueLock: () => ipcRenderer.invoke('queue:release-lock'),
  previewQueuedVideo: (id) => ipcRenderer.invoke('queue:preview', id),
  revealQueuedVideo: (id) => ipcRenderer.invoke('queue:reveal', id),
  onRenderQueue: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, overview: import('../shared/render-queue').RenderQueueOverview) => listener(overview);
    ipcRenderer.on('queue:progress', handler); return () => ipcRenderer.removeListener('queue:progress', handler);
  },
  saveDraft: (draft) => ipcRenderer.invoke('recovery:save', draft),
  loadDraft: (id, repairDigest) => ipcRenderer.invoke('recovery:load', id, repairDigest),
  dismissDraft: (id, revision) => ipcRenderer.invoke('recovery:dismiss', id, revision),
  checkArtifact: (taskId, artifactId) => ipcRenderer.invoke('recovery:check', taskId, artifactId),
  prepareArtifact: (taskId, artifactId, scene) => ipcRenderer.invoke('recovery:prepare', taskId, artifactId, scene),
  prepareCachedArtifact: (taskId, artifactId, project, targetId, size) => ipcRenderer.invoke('recovery:prepare-cache', taskId, artifactId, project, targetId, size),
  prepareTextCandidate: (taskId, artifactId, request) => ipcRenderer.invoke('recovery:prepare-text', taskId, artifactId, request),
  onBeforeClose: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, nonce: string) => { void callback().then((ok) => ipcRenderer.send('recovery:close-ready', nonce, ok)).catch(() => ipcRenderer.send('recovery:close-ready', nonce, false)); };
    ipcRenderer.on('recovery:before-close', listener);
    return () => ipcRenderer.removeListener('recovery:before-close', listener);
  },
  exportSubtitles: (project, workspaceId, format) => ipcRenderer.invoke('subtitles:export', project, workspaceId, format),
  importSubtitles: (project) => ipcRenderer.invoke('subtitles:import', project),
  packageProject: (project) => ipcRenderer.invoke('project:package', project),
  cancelProjectPackage: () => ipcRenderer.invoke('project:cancel-package'),
  getProjectCatalog: () => ipcRenderer.invoke('project:catalog'),
  scanProjectCatalog: () => ipcRenderer.invoke('project:catalog-scan'),
  registerCatalogProjects: (paths) => ipcRenderer.invoke('project:catalog-register', paths),
  getFileCliStatus: () => ipcRenderer.invoke('file-cli:status'),
  setFileCliEnabled: (enabled) => ipcRenderer.invoke('file-cli:enabled', enabled),
  scanFileCli: () => ipcRenderer.invoke('file-cli:scan'),
  openCatalogProject: (id) => ipcRenderer.invoke('project:catalog-open', id),
  archiveCatalogProject: (id, archived) => ipcRenderer.invoke('project:catalog-archive', id, archived),
  previewAudioMix: (project) => ipcRenderer.invoke('audio:preview', project),
  cancelAudioPreview: () => ipcRenderer.invoke('audio:cancel-preview'),
  releaseAudioPreview: (url) => ipcRenderer.invoke('audio:release-preview', url),
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  savePreferences: (preferences) => ipcRenderer.invoke('preferences:save', preferences),
  importPreferences: () => ipcRenderer.invoke('preferences:import'),
  exportPreferences: (preferences) => ipcRenderer.invoke('preferences:export', preferences),
  importLocalMigration: () => ipcRenderer.invoke('local-migration:import'),
  exportLocalMigration: (bundle) => ipcRenderer.invoke('local-migration:export', bundle),
  previewCover: (project, sceneIndex) => ipcRenderer.invoke('cover:preview', project, sceneIndex),
  createTitleCard: (project, sceneIndex) => ipcRenderer.invoke('cover:card', project, sceneIndex),
  exportCover: (project, sceneIndex) => ipcRenderer.invoke('cover:export', project, sceneIndex),
  renderDraftPreview: (project, reuseCache) => ipcRenderer.invoke('draft-preview:render', project, reuseCache),
  cancelDraftPreview: () => ipcRenderer.invoke('draft-preview:cancel'),
  releaseDraftPreview: (url) => ipcRenderer.invoke('draft-preview:release', url),
  importVisualLibrary: () => ipcRenderer.invoke('visual-library:import'),
  exportVisualLibrary: (library) => ipcRenderer.invoke('visual-library:export', library),
  importScenePlan: () => ipcRenderer.invoke('scene-plan:import'),
  exportMarkdown: (title, text) => ipcRenderer.invoke('manuscript:export', title, text),
  exportScenePlan: (plan, title) => ipcRenderer.invoke('scene-plan:export', plan, title),
  exportBookSelection: (entries) => ipcRenderer.invoke('book-selection:export', entries),
  getSpeechSettings: () => ipcRenderer.invoke('speech:settings:get'),
  saveSpeechSettings: (input) => ipcRenderer.invoke('speech:settings:save', input),
  generateSpeech: (request, expectedRevision) => ipcRenderer.invoke('speech:generate', request, expectedRevision),
  previewSpeech: (path) => ipcRenderer.invoke('speech:preview', path),
  onSpeechProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: SpeechProgress) => callback(progress);
    ipcRenderer.on('speech:progress', listener);
    return () => ipcRenderer.removeListener('speech:progress', listener);
  },
  getImageSettings: () => ipcRenderer.invoke('image:settings:get'),
  saveImageSettings: (input) => ipcRenderer.invoke('image:settings:save', input),
  generateImages: (request, expectedRevision) => ipcRenderer.invoke('image:generate', request, expectedRevision),
  previewImage: (path) => ipcRenderer.invoke('image:preview', path),
  onImageProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ImageProgress) => callback(progress);
    ipcRenderer.on('image:progress', listener);
    return () => ipcRenderer.removeListener('image:progress', listener);
  },
  getAISettings: () => ipcRenderer.invoke('ai:settings:get'),
  saveAISettings: (input) => ipcRenderer.invoke('ai:settings:save', input),
  getAISettingsProfiles: (kind) => ipcRenderer.invoke('ai:profiles:get', kind),
  manageAISettingsProfile: (kind, action) => ipcRenderer.invoke('ai:profiles:manage', kind, action),
  onManuscriptDelta: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, fragment: { id: string; text: string }) => callback(fragment);
    ipcRenderer.on('ai:manuscript-delta', listener);
    return () => ipcRenderer.removeListener('ai:manuscript-delta', listener);
  },
  runAI: (request, expectedRevision) => ipcRenderer.invoke('ai:run', request, expectedRevision),
  cancelAI: (id) => ipcRenderer.invoke('ai:cancel', id),
  loadDemo: () => ipcRenderer.invoke('project:demo'),
  importImages: () => ipcRenderer.invoke('media:images'),
  localFilePath: (file) => webUtils.getPathForFile(file),
  pasteAlbumImage: (bytes) => ipcRenderer.invoke('media:paste-album-image', bytes),
  importAudio: () => ipcRenderer.invoke('media:audio'),
  saveAudioCopy: (path) => ipcRenderer.invoke('media:save-audio', path),
  saveVoiceLabPreviewMp3: (path) => ipcRenderer.invoke('voice-lab:save-mp3', path),
  scanVoiceLabDirectory: () => ipcRenderer.invoke('voice-lab:scan'),
  generateVoiceLabPreview: (request) => ipcRenderer.invoke('voice-lab:generate', request),
  onVoiceLabProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: import('../shared/voice-lab').VoiceLabPreviewProgress) => callback(progress);
    ipcRenderer.on('voice-lab:progress', listener);
    return () => ipcRenderer.removeListener('voice-lab:progress', listener);
  },
  savePlaygroundAsset: (job, kind) => ipcRenderer.invoke('playground:save-asset', job, kind),
  savePlaygroundAssets: (jobs) => ipcRenderer.invoke('playground:save-assets', jobs),
  saveProject: (project) => ipcRenderer.invoke('project:save', project),
  openProject: () => ipcRenderer.invoke('project:open'),
  startExport: (project, workspaceId, mode, reuseCache) => ipcRenderer.invoke('export:start', project, workspaceId, mode, reuseCache),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  stopProduction: () => ipcRenderer.invoke('production:stop'),
  revealOutput: (path) => ipcRenderer.invoke('export:reveal', path),
  revealAudio: (path) => ipcRenderer.invoke('media:reveal-audio', path),
  openAudioDirectory: (path) => ipcRenderer.invoke('media:open-audio-directory', path),
  previewVideo: (path, taskId, artifactId) => ipcRenderer.invoke('export:preview', path, taskId, artifactId),
  releaseVideoPreview: (url) => ipcRenderer.invoke('export:preview-release', url),
  onProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ExportProgress) => callback(progress);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
};
contextBridge.exposeInMainWorld('desktop', api);
