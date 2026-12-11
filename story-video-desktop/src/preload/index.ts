import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopAPI, ExportProgress } from '../shared/project';
import type { ImageProgress } from '../shared/images';
import type { SpeechProgress } from '../shared/speech';

const api: DesktopAPI = {
  reviewProduction: (project, stage) => ipcRenderer.invoke('production:review', project, stage),
  checkProjectMedia: (project) => ipcRenderer.invoke('media:check', project),
  getRecovery: () => ipcRenderer.invoke('recovery:get'),
  exportDiagnostics: () => ipcRenderer.invoke('recovery:diagnostics'),
  resourceSummary: () => ipcRenderer.invoke('resources:summary'),
  importVideoClip: () => ipcRenderer.invoke('video:import'),
  renderHtmlAnimation: (request) => ipcRenderer.invoke('html:render', request),
  cancelHtmlAnimation: () => ipcRenderer.invoke('html:cancel'),
  selectLocalASRFile: (kind) => ipcRenderer.invoke('asr:select', kind),
  recognizeLocalAudio: (request) => ipcRenderer.invoke('asr:recognize', request),
  cancelLocalASR: () => ipcRenderer.invoke('asr:cancel'),
  selectAlignmentFile: (kind) => ipcRenderer.invoke('alignment:select', kind),
  alignLocalAudio: (request) => ipcRenderer.invoke('alignment:run', request),
  importLyrics: () => ipcRenderer.invoke('lyrics:import'),
  getRenderQueue: () => ipcRenderer.invoke('queue:overview'),
  addRenderQueue: (project, mode, reuseCache) => ipcRenderer.invoke('queue:add', project, mode, reuseCache),
  runRenderQueue: (concurrency) => ipcRenderer.invoke('queue:run', concurrency),
  setRenderQueuePriority: (id, priority) => ipcRenderer.invoke('queue:priority', id, priority),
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
  loadDraft: (id) => ipcRenderer.invoke('recovery:load', id),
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
  openCatalogProject: (id) => ipcRenderer.invoke('project:catalog-open', id),
  archiveCatalogProject: (id, archived) => ipcRenderer.invoke('project:catalog-archive', id, archived),
  previewAudioMix: (project) => ipcRenderer.invoke('audio:preview', project),
  cancelAudioPreview: () => ipcRenderer.invoke('audio:cancel-preview'),
  releaseAudioPreview: (url) => ipcRenderer.invoke('audio:release-preview', url),
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  savePreferences: (preferences) => ipcRenderer.invoke('preferences:save', preferences),
  importPreferences: () => ipcRenderer.invoke('preferences:import'),
  exportPreferences: (preferences) => ipcRenderer.invoke('preferences:export', preferences),
  previewCover: (project, sceneIndex) => ipcRenderer.invoke('cover:preview', project, sceneIndex),
  createTitleCard: (project, sceneIndex) => ipcRenderer.invoke('cover:card', project, sceneIndex),
  exportCover: (project, sceneIndex) => ipcRenderer.invoke('cover:export', project, sceneIndex),
  renderDraftPreview: (project, reuseCache) => ipcRenderer.invoke('draft-preview:render', project, reuseCache),
  cancelDraftPreview: () => ipcRenderer.invoke('draft-preview:cancel'),
  releaseDraftPreview: (url) => ipcRenderer.invoke('draft-preview:release', url),
  importVisualLibrary: () => ipcRenderer.invoke('visual-library:import'),
  exportVisualLibrary: (library) => ipcRenderer.invoke('visual-library:export', library),
  getSpeechSettings: () => ipcRenderer.invoke('speech:settings:get'),
  saveSpeechSettings: (input) => ipcRenderer.invoke('speech:settings:save', input),
  generateSpeech: (request) => ipcRenderer.invoke('speech:generate', request),
  previewSpeech: (path) => ipcRenderer.invoke('speech:preview', path),
  onSpeechProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: SpeechProgress) => callback(progress);
    ipcRenderer.on('speech:progress', listener);
    return () => ipcRenderer.removeListener('speech:progress', listener);
  },
  getImageSettings: () => ipcRenderer.invoke('image:settings:get'),
  saveImageSettings: (input) => ipcRenderer.invoke('image:settings:save', input),
  generateImages: (request) => ipcRenderer.invoke('image:generate', request),
  previewImage: (path) => ipcRenderer.invoke('image:preview', path),
  onImageProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ImageProgress) => callback(progress);
    ipcRenderer.on('image:progress', listener);
    return () => ipcRenderer.removeListener('image:progress', listener);
  },
  getAISettings: () => ipcRenderer.invoke('ai:settings:get'),
  saveAISettings: (input) => ipcRenderer.invoke('ai:settings:save', input),
  runAI: (request) => ipcRenderer.invoke('ai:run', request),
  cancelAI: (id) => ipcRenderer.invoke('ai:cancel', id),
  loadDemo: () => ipcRenderer.invoke('project:demo'),
  importImages: () => ipcRenderer.invoke('media:images'),
  importAudio: () => ipcRenderer.invoke('media:audio'),
  saveProject: (project) => ipcRenderer.invoke('project:save', project),
  openProject: () => ipcRenderer.invoke('project:open'),
  startExport: (project, workspaceId, mode, reuseCache) => ipcRenderer.invoke('export:start', project, workspaceId, mode, reuseCache),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  stopProduction: () => ipcRenderer.invoke('production:stop'),
  revealOutput: (path) => ipcRenderer.invoke('export:reveal', path),
  previewVideo: (path, taskId, artifactId) => ipcRenderer.invoke('export:preview', path, taskId, artifactId),
  releaseVideoPreview: (url) => ipcRenderer.invoke('export:preview-release', url),
  onProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ExportProgress) => callback(progress);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
};
contextBridge.exposeInMainWorld('desktop', api);
