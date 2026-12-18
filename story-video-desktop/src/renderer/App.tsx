import { useEffect, useRef, useState } from 'react';
import { captionSvg } from '../shared/caption-style';
import CaptionStyleEditor from './CaptionStyleEditor';
import SubtitleFiles from './SubtitleFiles';
import VisualLibraryWorkspace, { type VisualLibraryView } from './VisualLibraryWorkspace';
import ProjectCatalog from './ProjectCatalog';
import AudioEditor from './AudioEditor';
import PreferencesWorkspace from './PreferencesWorkspace';
import { applyPreferences } from '../shared/preferences';
import BrandingWorkspace from './BrandingWorkspace';
import { insertTitleCard } from '../shared/branding';
import CameraEditor from './CameraEditor';
import ScenePicture from './ScenePicture';
import ImageCropEditor from './ImageCropEditor';
import SceneImageActions from './SceneImageActions';
import DraftPreview from './DraftPreview';
import RenderQueueWorkspace from './RenderQueueWorkspace';
import ModelQueueWorkspace from './ModelQueueWorkspace';
import type { ModelQueueItem } from './model-queue';
import MusicVideoWorkspace from './MusicVideoWorkspace';
import VideoClipEditor from './VideoClipEditor';
import SceneSoundEffectsEditor from './SceneSoundEffectsEditor';
import SceneCard from './SceneCard';
import HTMLAnimationWorkspace from './HTMLAnimationWorkspace';
import LocalASRWorkspace from './LocalASRWorkspace';
import ForcedAlignmentWorkspace from './ForcedAlignmentWorkspace';
import { adoptSceneSpeech, createProject, splitScript, splitDirectScript, selectSceneImage, selectSceneVideo, sceneReplacementWarning, videoPreviewKey, type DesktopAPI, type ExportProgress, type Project, type Scene } from '../shared/project';
import AIWorkspace from './AIWorkspace';
import ScriptDesk from './ScriptDesk';
import { recordManuscriptPlan, type Manuscript } from '../shared/script-desk';
import ModelSettings from './ModelSettings';
import ImageWorkspace, { type ImageWorkspaceView } from './ImageWorkspace';
import SpeechWorkspace, { type SpeechWorkspaceView } from './SpeechWorkspace';
import CaptionWorkspace from './CaptionWorkspace';
import { compileSceneCaptions, sceneFrameCount } from '../shared/captions';
import { useRecovery } from './useRecovery';
import RecoveryWorkspace from './RecoveryWorkspace';
import MediaWorkspace from './MediaWorkspace';
import { mediaCheckErrors, type MediaCheckReport } from '../shared/media-check';
import ProductionSetup from './ProductionSetup';
import ProductionWorkspace from './ProductionWorkspace';
import { restartProductionReview, setProductionRun } from '../shared/production-run';
import VideoPlayer from './VideoPlayer';
import { TaskCancellationScope } from '../shared/task-control';
import { TaskCancellationContext } from './TaskCancellationContext';
import { ProductionGenerationController } from '../shared/production-generation';
import { ProductionGenerationContext } from './ProductionGenerationContext';
import { recordScriptCheck, applyProductionPlan, applyProductionReview, returnProductionReview, productionOutputSnapshot, productionRepairStep, nextReviewStep, productionStepLabels, type ExportMode, type ProductionInput, type ProductionStep, type ProductionReviewStage } from '../shared/production';
import { categoryExamples, categoryLabels } from '../shared/categories';
import PublishMetadataWorkspace from './PublishMetadataWorkspace';
import BatchTextWorkspace from './BatchTextWorkspace';
import PodcastWorkspace from './PodcastWorkspace';
import { numberScenes, deleteNumberedScene, insertNumberedScene } from '../shared/scene-plan';
import ScenePlanWorkspace from './ScenePlanWorkspace';
import { appendNotice, parseNoticeHistory, serializeNoticeHistory, type NoticeEntry } from '../shared/notice';
import { assignImportedImagesToScenes, fillNumberedImages, matchNumberedImages, type ImageImportMode } from '../shared/image-import';
import FileCLIWorkspace from './FileCLIWorkspace';
import BookSelectionWorkspace from './BookSelectionWorkspace';
import BenchmarkWorkspace from './BenchmarkWorkspace';
import ShowcaseLedgerWorkspace from './ShowcaseLedgerWorkspace';
import MarketWorkspace from './MarketWorkspace';
import type { BookSelectionEntry } from '../shared/book-selection';
import type { BenchmarkDraft } from '../shared/benchmark';

const categories = categoryLabels;
const examples = categoryExamples;
const noticeStorageKey = 'yingxu.notice-history.v1';

function fileName(value: string | null): string { return value?.split(/[\\/]/).pop() ?? '尚未导入'; }
const sceneMedia = (scene: Scene) => scene.video ? videoPreviewKey(scene.video) : scene.imagePath;
function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }

function Icon({ name, size = 18 }: { name: 'film' | 'plus' | 'folder' | 'save' | 'export' | 'image' | 'play' | 'check' | 'arrow' | 'music'; size?: number }) {
  const paths = {
    film: 'M4 3h16v18H4zM4 8h16M4 16h16M8 3v18M16 3v18',
    plus: 'M12 5v14M5 12h14', folder: 'M3 7V5h6l2 2h10v13H3z',
    save: 'M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8',
    export: 'M12 15V3M7 8l5-5 5 5M4 14v6h16v-6',
    image: 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M8 7h.01',
    play: 'M8 4l12 8-12 8z', check: 'M5 12l4 4L19 6',
    arrow: 'M5 12h14M14 7l5 5-5 5', music: 'M9 18V5l12-2v13M9 9l12-2M9 18c0 3-6 4-6 1s6-4 6-1M21 16c0 3-6 4-6 1s6-4 6-1',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export default function App() {
  const cancellation = useRef(new TaskCancellationScope());
  const generation = useRef(new ProductionGenerationController());
  const [project, setProject] = useState<Project>(createProject);
  const currentProject = useRef(project);
  useEffect(() => { currentProject.current = project; }, [project]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  function mergePreviews(incoming: Record<string, string>) {
    setPreviews((current) => ({ ...current, ...incoming }));
  }
  useEffect(() => {
    const readPreview = window.desktop?.previewVideoClip;
    if (!readPreview) return;
    const clip = project.scenes.find(({ video }) => video && !Object.hasOwn(previews, videoPreviewKey(video)))?.video;
    if (!clip) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void readPreview(clip).catch(() => '').then((preview) => {
        if (!cancelled) mergePreviews({ [videoPreviewKey(clip)]: preview });
      });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [project.scenes, previews]);
  const [selected, setSelected] = useState(0);
  const [draggedScene, setDraggedScene] = useState<number | null>(null);
  const [dropTargetScene, setDropTargetScene] = useState<number | null>(null);
  const [captionCursor, setCaptionCursor] = useState({ sceneId: '', frame: 0 });
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState('先试试演示项目，或导入文案开始创作。');
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState<NoticeEntry[]>(() => {
    try { return parseNoticeHistory(window.localStorage.getItem(noticeStorageKey)); } catch { return []; }
  });
  const lastNotification = useRef('');
  const [pending, setPending] = useState(false);
  const [modelQueueActive, setModelQueueActive] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<'text' | 'image' | 'speech' | null>(null);
  const [projectEpoch, setProjectEpoch] = useState(0);
  const [sceneBackup, setSceneBackup] = useState<{
    epoch: number; scenes: Scene[]; selected: number; script?: { before: string; applied: string };
  } | null>(null);
  const [mediaCheck, setMediaCheck] = useState<{ project: Project; epoch: number; report: MediaCheckReport } | null>(null);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [productionOpen, setProductionOpen] = useState<boolean | Manuscript>(false);
  const planDraft = typeof productionOpen === 'object' ? productionOpen : undefined;
  const [reviewing, setReviewing] = useState<ProductionReviewStage | null>(null);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [reuseCache, setReuseCache] = useState(false);
  const [packaging, setPackaging] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [visualLibraryView, setVisualLibraryView] = useState<VisualLibraryView>('overview');
  const [imageWorkspaceView, setImageWorkspaceView] = useState<ImageWorkspaceView>('scenes');
  const [speechWorkspaceView, setSpeechWorkspaceView] = useState<SpeechWorkspaceView>('scenes');
  const [imageImportMode, setImageImportMode] = useState<ImageImportMode | 'numbered'>('one-to-one');
  const [benchmarkSeed, setBenchmarkSeed] = useState<BookSelectionEntry | null>(null);
  const [exportSnapshot, setExportSnapshot] = useState<string | null>(null);
  const currentJob = useRef<string | null>(null);
  const total = project.scenes.reduce((sum, scene) => sum + scene.duration, 0);
  const scene = project.scenes[selected] ?? project.scenes[0];
  const ready = project.scenes.filter((item) => sceneMedia(item) && previews[sceneMedia(item)!]).length;
  const exporting = progress?.state === 'running';
  const recovery = useRecovery(project, dirty);
  const refreshRecovery = recovery.refresh;
  const busy = pending || exporting || aiBusy || !recovery.ready;
  const outputStale = exportSnapshot !== null && exportSnapshot !== productionOutputSnapshot(project);
  useEffect(() => { currentJob.current = null; setExportSnapshot(null); }, [projectEpoch]);
  useEffect(() => { generation.current.pause(); }, [projectEpoch]);
  useEffect(() => {
    if (draggedScene === null) return;
    const clearDrag = () => { setDraggedScene(null); setDropTargetScene(null); };
    window.addEventListener('pointerup', clearDrag);
    window.addEventListener('pointercancel', clearDrag);
    return () => { window.removeEventListener('pointerup', clearDrag); window.removeEventListener('pointercancel', clearDrag); };
  }, [draggedScene]);
  useEffect(() => {
    if (progress && progress.state !== 'running') void refreshRecovery();
  }, [progress, refreshRecovery]);

  useEffect(() => {
    const kind: NoticeEntry['kind'] = error ? 'error' : 'info';
    const message = (error ? `操作未完成：${error}` : notice).trim();
    if (!message || message === lastNotification.current) return;
    lastNotification.current = message;
    setNotifications((old) => appendNotice(old, kind, message));
  }, [error, notice]);
  useEffect(() => {
    try { window.localStorage.setItem(noticeStorageKey, serializeNoticeHistory(notifications)); } catch { /* 本地存储不可用时保留当前会话记录。 */ }
  }, [notifications]);

  useEffect(() => window.desktop?.onProgress((event) => {
    if (currentJob.current && event.jobId !== currentJob.current) return;
    setProgress(event);
    if (event.state === 'error') setError(event.message);
    if (event.state === 'done') setNotice('导出完成，视频已保存到你选择的位置。');
  }), []);

  useEffect(() => {
    const preventUnload = (event: BeforeUnloadEvent) => {
      if (dirty) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', preventUnload);
    return () => window.removeEventListener('beforeunload', preventUnload);
  }, [dirty]);

  function update(changes: Partial<Project>) {
    setProject((old) => ({ ...old, ...changes })); setDirty(true);
  }
  function updateScene(changes: Partial<Scene>) {
    update({ scenes: project.scenes.map((item, index) => index === selected ? { ...item, ...changes } : item) });
  }
  function confirmProduction(input: ProductionInput): boolean {
    let next = applyProductionPlan(project, input, crypto.randomUUID(), new Date().toISOString());
    if (planDraft) next.scriptDesk = recordManuscriptPlan(project.scriptDesk ?? [], planDraft, project.script, input.script);
    if (input.setup.executionMode === 'direct') {
      let scenes: Scene[];
      try { scenes = splitDirectScript(input.script).map((item) => ({ ...item, motion: input.setup.motion })); }
      catch (cause) { setError(errorMessage(cause)); return false; }
      if (!window.confirm(`直接分句将按空行分段，替换当前 ${project.scenes.length} 个分镜为 ${scenes.length} 个分镜。${sceneReplacementWarning(project.scenes).replace(/^将替换现有 [^。]+。/, '')}`)) return false;
      setSceneBackup({ epoch: projectEpoch, scenes: structuredClone(project.scenes), selected });
      next = { ...next, scenes };
      setSelected(0);
    }
    setProject(next); setDirty(true); setProductionOpen(false); setProgress(null);
    setNotice(input.setup.executionMode === 'direct' ? `已按直接分句生成 ${next.scenes.length} 个本地分镜；未调用模型。请保存项目，再逐镜核对。` : '已确认本地制作计划；未调用模型、未替换分镜。请保存项目，再按步骤进入手动工具。');
    return true;
  }
  function navigateProduction(step: ProductionStep) {
    if (project.production) update({ production: { ...project.production, activeStep: step } });
    if (step === 'images' && (project.production?.setup.materialSource ?? 'ai') !== 'ai') {
      const missing = project.scenes.findIndex((item) => !item.video && !item.imagePath);
      if (missing >= 0) setSelected(missing);
    }
    if (step === 'storyboard' && project.production?.setup.executionMode === 'direct') {
      const missing = project.scenes.findIndex((item) => !item.text.trim());
      if (missing >= 0) setSelected(missing);
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[aria-label="当前分镜字幕"]')?.focus());
      return;
    }
    focusProduction(step);
  }
  function controlProduction(action: 'resume' | 'pause') {
    if (!project.production) return;
    if (action === 'pause') {
      generation.current.pause();
      void Promise.allSettled([cancellation.current.stop(), window.desktop?.stopProduction()]).then((results) => {
        if (results.some((result) => result.status === 'rejected')) setError('停止请求未确认，请在当前工具核对并取消；未记为任务已停止。');
      });
    }
    if (action === 'resume') generation.current.resume(project.production.plan.id);
    setProject((current) => setProductionRun(current, action, crypto.randomUUID(), new Date().toISOString()));
    setDirty(true);
  }
  async function queueProductionRun() {
    if (busy || project.production?.execution?.state !== 'active' || project.production.execution.planId !== project.production.plan.id) throw new Error('当前运行不可入队，请核对计划并明确继续。');
    if (project.production.execution.queueId) throw new Error('本次运行已有队列快照，请在队列核对状态。');
    if (!window.desktop) throw new Error('请启动桌面客户端以加入制作队列。');
    setPending(true); setError('');
    try {
      const id = await window.desktop.addRenderQueue(project, 'production', reuseCache);
      setProject((current) => current === project && current.production?.execution ? { ...current, production: { ...current.production, execution: { ...current.production.execution, queueId: id } } } : current);
      setDirty(true); setNotice('已将本次已审核运行加入制作队列；核对快照后仍须明确开始队列。');
    } finally { setPending(false); setCatalogRevision((value) => value + 1); }
  }
  function focusProduction(step: ProductionStep) {
    const source = project.production?.setup.materialSource ?? 'ai';
    if (step === 'images' && source === 'local') return focusWorkflow('素材相册');
    if (step === 'images' && source === 'ai') setImageWorkspaceView('scenes');
    if (step === 'speech') setSpeechWorkspaceView('scenes');
    const selectors: Record<ProductionStep, string> = {
      rewrite: '[aria-label="AI 文案与分镜"]', storyboard: '[aria-label="AI 文案与分镜"]', images: source === 'footage' ? '[aria-label="视频混剪片段"]' : source === 'external' ? '.storyboard-panel' : '[aria-label="AI 分镜生图"]',
      speech: project.narrationMode === 'scenes' ? '[aria-label="AI 按镜配音"]' : '[aria-label="声音与输出"]', captions: '[aria-label="字幕时间轴"]', export: '[aria-label="素材统一检查"]',
    };
    const target = document.querySelector<HTMLElement>(selectors[step]);
    if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  function focusWorkflow(label: string) {
    if (label === '人物素材库') setVisualLibraryView('characters');
    if (label === '提示词模板') setVisualLibraryView('templates');
    if (label === '素材来源') setVisualLibraryView('sources');
    if (label === '素材相册') setVisualLibraryView('albums');
    if (label === '角色与提示词库') setVisualLibraryView('overview');
    if (label === '创作市场') { /* 目标面板使用固定 aria-label，无需桌面桥。 */ }
    if (label === '关键词对标') { /* 本地对标草稿无需额外视图状态。 */ }
    if (label === '橱窗销量台账') { /* 本地手工台账无需额外视图状态。 */ }
    if (label === '画图实验室') setImageWorkspaceView('lab');
    if (label === 'AI 分镜生图') setImageWorkspaceView('scenes');
    if (label === '配音实验室') setSpeechWorkspaceView('lab');
    if (label === 'AI 按镜配音') setSpeechWorkspaceView('scenes');
    const targetLabel = label === '人物素材库' || label === '提示词模板' || label === '素材来源' || label === '素材相册' ? '角色与提示词库' : label === '画图实验室' ? 'AI 分镜生图' : label === '配音实验室' ? 'AI 按镜配音' : label;
    const target = document.querySelector<HTMLElement>(`[aria-label="${targetLabel}"]`);
    if (target) { target.tabIndex = -1; target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  function useBookInScript(entry: BookSelectionEntry) {
    if (project.script.trim() && !window.confirm(`将书目「${entry.title}」带入当前文案，会替换现有文案。当前分镜和磁盘素材不会自动替换；是否继续？`)) return;
    const lines = [
      `书名：${entry.title}`,
      entry.author ? `作者：${entry.author}` : '',
      entry.category ? `赛道／主题：${entry.category}` : '',
      entry.sourceUrl ? `来源链接：${entry.sourceUrl}` : '',
      entry.notes ? `选品备注：${entry.notes}` : '',
      '',
      '请围绕以上书目整理适合当前项目的短视频文案。',
    ].filter(Boolean).join('\n');
    update({ script: lines });
    setNotice(`已将「${entry.title}」带入文案与分镜；未调用模型，当前分镜和素材保持不变。`);
    focusWorkflow('AI 文案与分镜');
  }
  function useBookInBenchmark(entry: BookSelectionEntry) {
    setBenchmarkSeed(entry);
    setNotice(`已准备将「${entry.title}」带入关键词对标；未访问外部网站。`);
    focusWorkflow('关键词对标');
  }
  function useBenchmarkInScript(draft: BenchmarkDraft) {
    if (project.script.trim() && !window.confirm('将本地对标关键词带入当前文案，会替换现有文案。当前分镜和磁盘素材不会自动替换；是否继续？')) return;
    const lines = [
      `对标关键词：${draft.keywords.join('、')}`,
      draft.sourceBookTitle ? `来源书目：${draft.sourceBookTitle}` : '',
      draft.notes ? `对标备注：${draft.notes}` : '',
      '',
      '请围绕以上关键词整理适合当前项目的短视频文案。',
    ].filter(Boolean).join('\n');
    update({ script: lines });
    setNotice('已将本地对标关键词带入文案与分镜；未访问外部网站、未调用模型。');
    focusWorkflow('AI 文案与分镜');
  }
  async function approveProduction(stage: ProductionReviewStage) {
    if (busy) return;
    setReviewing(stage);
    try {
      await desktopAction(async (api) => {
        setNotice(`正在核验${productionStepLabels[stage]}审核；不调用模型、不自动采用候选。`);
        let record;
        try { record = await api.reviewProduction(project, stage); }
        catch (cause) { setNotice('审核未通过或已取消；原素材及审核记录未改动，修复后需再次明确确认。'); throw cause; }
        if (currentProject.current !== project) throw new Error('审核期间项目已改变，结果未写入，请重新审核。');
        const next = applyProductionReview(project, stage, record);
        // 审核响应只能写回发起时的项目，不能覆盖期间发生的编辑或项目切换。
        setProject((current) => current === project ? next : current);
        setDirty(true);
        setNotice(stage === 'export' ? '导出预检已通过，请保存项目；尚未开始渲染，需明确点击制作流程导出。' : `${productionStepLabels[stage]}审核已确认，请保存项目；已定位下一步，未启动生成。`);
        focusProduction(nextReviewStep(project, stage));
      });
    } finally { setReviewing(null); }
  }
  async function desktopAction(action: (api: DesktopAPI) => Promise<void>) {
    setError('');
    if (!window.desktop) { setError('当前是浏览器预览。请通过 npm run dev 启动桌面客户端，以使用文件和导出功能。'); return; }
    setPending(true);
    try { await action(window.desktop); } catch (cause) { setError(errorMessage(cause)); }
    finally { setPending(false); setCatalogRevision((value) => value + 1); }
  }
  function canReplace(): boolean {
    if (modelQueueActive) { setError('请先完成或结束当前生成队列项，再切换工作区。'); return false; }
    return !dirty || window.confirm('当前项目尚未保存，确定替换吗？');
  }
  async function openModelItem(item: ModelQueueItem): Promise<boolean> {
    const api = window.desktop;
    if (!api || busy || modelQueueActive) return false;
    if (dirty && !window.confirm('保留当前编辑到自动草稿并打开队首项目？未采用候选需要在原工具核对。')) return false;
    setPending(true);
    try {
      await recovery.flush();
      // 初次打开创建独立工作草稿。已有同版或较新草稿时，保存接口保留已有版本。
      await api.saveDraft({ id: item.id, revision: 1, sourceFilePath: null, project: item.project });
      const restored = await api.loadDraft(item.id);
      recovery.switchWorkspace(null, restored.draft, true);
      generation.current.pause();
      setProject(restored.draft.project); setPreviews(restored.previews); setSelected(0); setProgress(null);
      setDirty(true); setProjectEpoch(value => value + 1);
      setNotice(`已打开队首项目「${item.project.title}」的独立草稿，请明确继续制作运行。`);
      return true;
    } finally { setPending(false); }
  }
  async function newProject() {
    if (!canReplace()) return;
    await desktopAction(async (api) => {
      const next = api.getPreferences ? applyPreferences(createProject(), await api.getPreferences()) : createProject();
      await recovery.leave(); recovery.switchWorkspace(null); setProject(next); setProjectEpoch((value) => value + 1);
      setPreviews({}); setSelected(0); setDirty(false); setProgress(null); setNotice('已按本机媒体默认设置新建项目。');
    });
  }
  async function checkMedia() {
    await desktopAction(async (api) => {
      setNotice('正在只读检查素材，请等待；不会调用模型。');
      const report = await api.checkProjectMedia(project);
      setMediaCheck({ project, epoch: projectEpoch, report });
      setNotice(report.canExport ? '素材检查通过，请核对警告；导出前仍会重新检查。' : '素材检查发现阻塞问题，请在素材面板查看。');
    });
  }
  async function startExport(mode?: ExportMode) {
    await desktopAction(async (api) => {
      setNotice('正在执行导出前素材检查，请等待……');
      const workspaceId = await recovery.flush(true);
      const job = await api.startExport(project, workspaceId, mode, reuseCache);
      if (!job) { setNotice('已取消导出确认或保存位置选择，未开始渲染。'); return; }
      if (job.report) setMediaCheck({ project, epoch: projectEpoch, report: job.report });
      if (!('jobId' in job)) {
        currentJob.current = null;
        const message = [...(job.problems ?? []), ...(job.report ? [mediaCheckErrors(job.report)] : [])].filter(Boolean).join('\n');
        setProgress({ jobId: '', percent: 0, message, state: 'error' });
        setError(`导出门槛或素材检查未通过，尚未开始渲染。\n${message}`);
        setNotice('导出已阻止，请核对制作审核与素材统一检查；未自动重试。'); return;
      }
      currentJob.current = job.jobId;
      setExportSnapshot(productionOutputSnapshot(project));
      setProgress((old) => old?.jobId === job.jobId ? old : { jobId: job.jobId, percent: 0, message: '准备导出', state: 'running' });
    });
  }
  async function loadProject(demo: boolean) {
    if (!canReplace()) return;
    await desktopAction(async (api) => {
      const opened = demo ? await api.loadDemo() : await api.openProject();
      if (!opened) return;
      await recovery.leave(); recovery.switchWorkspace(demo ? null : opened.filePath);
      setProject(opened.project); setPreviews(opened.previews); setSelected(0); setDirty(demo); setProgress(null);
      setProjectEpoch((value) => value + 1);
      setNotice(demo ? '已载入 9 秒本地演示：3 张插画、字幕和合成音调，可直接导出。' : `已打开：${fileName(opened.filePath)}`);
      setCatalogRevision((value) => value + 1);
    });
  }
  async function importImages(mode = imageImportMode) {
    await desktopAction(async (api) => {
      const images = await api.importImages();
      if (!images.length) return;
      if (mode === 'numbered') {
        const { matches, skipped } = matchNumberedImages(project.scenes, images);
        const summary = matches.map(({ name, number }) => name + ' → 分镜 ' + number);
        if (!matches.length) throw new Error(['没有可补入的图片。', ...skipped].join('\n'));
        if (!window.confirm(['确认按镜号补入 ' + matches.length + ' 张图片？', ...summary,
          ...(skipped.length ? ['以下图片将跳过', ...skipped] : [])].join('\n'))) return;
        const scenes = fillNumberedImages(project.scenes, images);
        setPreviews(old => ({ ...old, ...Object.fromEntries(matches.map(({ image }) => [image.path, image.preview])) }));
        update({ scenes });
        setNotice('按镜号补入 ' + matches.length + ' 张图片，跳过 ' + skipped.length + ' 张。');
        return;
      }
      const assignment = assignImportedImagesToScenes(project.scenes, images, selected, mode, project.production?.setup.motion ?? 'zoom');
      setPreviews((old) => ({ ...old, ...Object.fromEntries(images.map((image) => [image.path, image.preview])) }));
      update({ scenes: assignment.scenes });
      setNotice(mode === 'loop'
        ? `已导入 ${images.length} 张图片，从当前分镜起循环铺满 ${assignment.assignedCount} 个现有分镜。`
        : `已导入 ${images.length} 张图片，从当前分镜起按选择顺序填充${assignment.createdCount ? `，新增 ${assignment.createdCount} 个分镜` : ''}。`);
    });
  }
  function generateScenes() {
    try {
      const scenes = splitScript(project.script).map((item) => ({ ...item, motion: project.production?.setup.motion ?? item.motion }));
      if (!scenes.length) { setError('请先输入文案。'); return; }
      if (!window.confirm(sceneReplacementWarning(project.scenes))) return;
      replaceScenes(scenes); setError(''); setNotice(`已按句子拆成 ${scenes.length} 个分镜。这是本地规则拆分，尚未调用 AI。`);
    } catch (cause) { setError(errorMessage(cause)); }
  }
  function replaceScenes(scenes: Scene[], script?: string) {
    setSceneBackup({ epoch: projectEpoch, scenes: structuredClone(project.scenes), selected,
      script: script !== undefined && script !== project.script ? { before: project.script, applied: script } : undefined });
    update(script === undefined ? { scenes } : { scenes, script }); setSelected(0); setProgress(null);
  }
  function undoSceneReplacement() {
    if (!sceneBackup || sceneBackup.epoch !== projectEpoch) return;
    const { script, scenes } = sceneBackup;
    const restoreScript = script && project.script === script.applied;
    const scriptNotice = restoreScript ? '同时恢复替换前的视频文案。' : script ? '文案已另外编辑，将保留当前文案。' : '';
    if (!window.confirm('将恢复最近一次替换前的分镜、字幕和素材关联。' + scriptNotice + '替换后对分镜的编辑将被放弃，磁盘文件保留。是否继续？')) return;
    update(restoreScript ? { scenes, script: script.before } : { scenes });
    setSelected(Math.min(sceneBackup.selected, scenes.length - 1)); setSceneBackup(null); setProgress(null);
    setNotice('已撤销最近一次分镜替换，请保存项目；未发起生成请求。');
  }
  function addScene() {
    if (project.scenes.length >= 100) return;
    update({ scenes: insertNumberedScene(project, { id: crypto.randomUUID(), text: '', prompt: '', description: '', imagePath: null, duration: 5, motion: project.production?.setup.motion ?? 'zoom' }) });
    setSelected(project.scenes.length);
  }
  function moveScene(direction: number) {
    const target = selected + direction;
    if (target < 0 || target >= project.scenes.length) return;
    const scenes = numberScenes(project.scenes);
    [scenes[selected], scenes[target]] = [scenes[target], scenes[selected]];
    update({ scenes }); setSelected(target);
  }
  function reorderScene(from: number, to: number) {
    if (from < 0 || to < 0 || from >= project.scenes.length || to >= project.scenes.length) return;
    if (from === to) {
      setDraggedScene(null); setDropTargetScene(null);
      return;
    }
    const scenes = numberScenes(project.scenes);
    const [moved] = scenes.splice(from, 1);
    scenes.splice(to, 0, moved);
    update({ scenes }); setSelected(to); setNotice(`已将分镜移动到第 ${to + 1} 位；请核对字幕、配音和下游审核。`);
    setDraggedScene(null); setDropTargetScene(null);
  }
  function duplicateScene() {
    if (project.scenes.length >= 100) return;
    const copy = structuredClone(project.scenes[selected]);
    copy.id = crypto.randomUUID();
    update({ scenes: insertNumberedScene(project, copy, selected + 1) });
    setSelected(selected + 1); setNotice(`已复制第 ${selected + 1} 个分镜；素材引用保留，请核对文字和审核状态。`);
  }
  const preview = sceneMedia(scene) ? previews[sceneMedia(scene)!] : undefined;
  const previewFrame = captionCursor.sceneId === scene.id ? Math.min(captionCursor.frame, sceneFrameCount(scene.duration) - 1) : 0;
  let previewCaption = '';
  try { previewCaption = compileSceneCaptions(scene, project.narrationMode).find((cue) => cue.startFrame <= previewFrame && previewFrame < cue.endFrame)?.text ?? ''; }
  catch { /* 无效草稿不展示可能误导的字幕，详情在时间轴面板提示。 */ }
  let previewCaptionSvg = ''; let captionLayoutError = '';
  if (previewCaption && project.captions) {
    const short = project.resolution === '1080p' ? 1080 : 720; const long = project.resolution === '1080p' ? 1920 : 1280;
    try { previewCaptionSvg = captionSvg(previewCaption, project.aspect === 'portrait' ? short : long, project.aspect === 'portrait' ? long : short, project.captionStyle); }
    catch (cause) { captionLayoutError = errorMessage(cause); }
  }

  return <TaskCancellationContext.Provider value={cancellation.current}><ProductionGenerationContext.Provider value={generation.current}><div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Icon name="film" size={23} /></span><strong>映序<span>STORY STUDIO</span></strong></div>
      <div className="workspace-label">创作空间</div>
      <button className="nav-item active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Icon name="film" />视频工作台<span className="nav-dot" /></button>
      <button className="nav-item" disabled={busy} onClick={() => void loadProject(false)}><Icon name="folder" />打开本地项目</button>
      <div className="sidebar-section">任务与项目</div>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('最近项目')}><span className="template-dot" />最近项目</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('自动保存与恢复')}><span className="template-dot" />任务历史与恢复</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('文件式 CLI')}><span className="template-dot" />文件式 CLI</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('制作任务导航')}><span className="template-dot" />制作任务</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('多项目模型生成队列')}><span className="template-dot" />生成队列</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('本地渲染队列')}><span className="template-dot" />渲染队列</button>
      <div className="sidebar-section">创作工作区</div>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('文案工作台')}><span className="template-dot" />文案工作台</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('AI 文案与分镜')}><span className="template-dot" />文案与分镜</button>
            <button className="template-link" disabled={busy} onClick={() => focusWorkflow('批量文本导入')}><span className="template-dot" />批量文本导入</button>
            <button className="template-link" disabled={busy} onClick={() => focusWorkflow('图书选品助手')}><span className="template-dot" />图书选品助手</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('关键词对标')}><span className="template-dot" />关键词对标</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('橱窗销量台账')}><span className="template-dot" />橱窗销量台账</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('创作市场')}><span className="template-dot" />创作市场</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('双人播客')}><span className="template-dot" />双人播客</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('分镜 JSON 协作')}><span className="template-dot" />分镜 JSON 协作</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('角色与提示词库')}><span className="template-dot" />角色与提示词库</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('人物素材库')}><span className="template-dot" />人物素材库</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('素材相册')}><span className="template-dot" />素材相册</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('提示词模板')}><span className="template-dot" />提示词模板</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('素材来源')}><span className="template-dot" />素材来源</button>
            <button className="template-link" disabled={busy} onClick={() => focusWorkflow('画图实验室')}><span className="template-dot" />画图实验室</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('项目素材迁移')}><span className="template-dot" />素材与项目迁移</button>
      <div className="sidebar-section">声音与输出</div>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('声音与输出')}><span className="template-dot" />声音与混音</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('配音实验室')}><span className="template-dot" />配音实验室</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('字幕时间轴')}><span className="template-dot" />字幕时间轴</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('素材统一检查')}><span className="template-dot" />素材检查与导出</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('标题封面与片头片尾')}><span className="template-dot" />封面与片头片尾</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('发布辅助元数据')}><span className="template-dot" />发布辅助元数据</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('完整成片播放预览')}><span className="template-dot" />成片预览</button>
      <button className="nav-item" disabled={busy} onClick={() => setSettingsOpen('text')}><Icon name="save" />文本模型设置</button>
      <button className="nav-item" disabled={busy} onClick={() => setSettingsOpen('image')}><Icon name="image" />图片模型设置</button>
      <button className="nav-item" disabled={busy} onClick={() => setSettingsOpen('speech')}><Icon name="music" />配音模型设置</button>
      <div className="sidebar-section">工作流模板</div>
      {(Object.entries(categories) as [Project['category'], string][]).map(([key, label]) => <button key={key} disabled={busy} className={`template-link ${project.category === key ? 'selected' : ''}`} onClick={() => update({ category: key })}><span className="template-dot" />{label}</button>)}
      <div className="sidebar-section">其他工作流</div>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('音乐MV')}><span className="template-dot" />音乐 MV</button>
      <button className="template-link" disabled={busy} onClick={() => focusWorkflow('HTML模板动画')}><span className="template-dot" />HTML 动画</button>
      <div className="local-badge"><span className="status-dot" /><div>本地优先<span>Intel Mac · MP4 工作流</span></div></div>
      <div className="sidebar-version">开发版 v0.6.0 · 自动保存／恢复</div>
    </aside>

    <div className="workspace">
      <header className="topbar"><div className="breadcrumb">创作空间 <span>/</span> 视频工作台</div><div className="topbar-right"><span className="privacy-tag"><span className="status-dot" />AI 仅在确认后发送文字</span><span className="avatar">映</span></div></header>
      <main>
        <div className="page-heading"><div><div className="eyebrow">MAKE YOUR STORY VISIBLE</div><h1>让灵感，有画面。</h1><p>从文案到分镜，把故事变成一支视频。</p></div><div className="heading-actions"><button className="button ghost" disabled={busy} onClick={() => void newProject()}><Icon name="plus" />新建</button><button className="button" disabled={busy} onClick={() => void desktopAction(async (api) => { const saved = await api.saveProject(project); if (saved) { await recovery.saved(saved); setDirty(false); setNotice(`项目已保存：${fileName(saved)}`); await recovery.refresh(); } })}><Icon name="save" />保存项目</button><button className="button primary" disabled={busy} onClick={() => void startExport()}><Icon name="export" />导出 MP4</button></div></div>

        {!window.desktop && <div className="browser-banner">浏览器仅预览界面；文件导入及视频导出需要桌面客户端。</div>}
        {window.desktop && <ProjectCatalog disabled={busy} revision={catalogRevision} onBusyChange={setAiBusy} onOpen={async (id) => {
          if (!canReplace()) return;
          await desktopAction(async (api) => {
            const opened = await api.openCatalogProject(id);
            await recovery.leave(); recovery.switchWorkspace(opened.filePath);
            setProject(opened.project); setPreviews(opened.previews); setSelected(0); setDirty(false); setProgress(null);
            setProjectEpoch((value) => value + 1); setCatalogRevision((value) => value + 1);
            setNotice(`已打开：${fileName(opened.filePath)}`);
          });
        }} />}
        {window.desktop && <RecoveryWorkspace key={`recovery-${projectEpoch}`} project={project} workspaceId={recovery.workspaceId} onBusyChange={setAiBusy} onRepair={() => { if (project.production) navigateProduction(productionRepairStep(project)); else focusProduction('export'); setNotice('已定位局部修复入口；先核对素材与审核，再明确发起导出，未自动续渲染。'); }} onLink={async (taskId, artifactId, sceneId, cacheSize) => {
          await desktopAction(async (api) => {
            const target = project.scenes.find((item) => item.id === sceneId);
            if (!target) throw new Error('目标分镜已删除，未关联。');
            const prepared = cacheSize ? await api.prepareCachedArtifact(taskId, artifactId, project, sceneId, cacheSize) : await api.prepareArtifact(taskId, artifactId, target);
            if (prepared.kind === 'image') {
              update({ scenes: project.scenes.map((item) => item.id === sceneId ? selectSceneImage(item, prepared.candidate) : item) });
              setPreviews((old) => ({ ...old, [prepared.candidate.path]: prepared.candidate.preview }));
            } else update({ narrationMode: 'scenes', scenes: project.scenes.map((item) => item.id === sceneId ? adoptSceneSpeech(item, prepared.clip) : item) });
            setProgress(null); setNotice('已显式关联任务产物，请保存项目；未调用模型或删除旧文件。');
          });
        }} overview={{ ...recovery.overview, drafts: recovery.overview.drafts.filter((draft) => draft.id !== recovery.workspaceId) }} status={recovery.status} error={recovery.error} disabled={busy} onRefresh={recovery.refresh}
          onRestore={async (draft) => {
            if (!canReplace()) return;
            await desktopAction(async (api) => {
              const restored = await api.loadDraft(draft.id, draft.repair?.digest);
              await recovery.leave(); recovery.switchWorkspace(restored.draft.sourceFilePath, restored.draft);
              setProject(restored.draft.project); setPreviews(restored.previews); setSelected(0); setDirty(true); setProgress(null); setProjectEpoch((value) => value + 1);
              setNotice(draft.repair ? '已跳过受损对话并恢复到独立草稿。原文件和损坏副本已保留，请核对后另存项目。' : '已恢复自动草稿和原有审核；未重发 AI、未续渲染、未把历史成片标为当前完成。请核对待重审步骤并重新检查素材。');
            });
          }}
          onDiscard={async (draft) => { await desktopAction(async (api) => { await api.dismissDraft(draft.id, draft.revision); await recovery.refresh(); }); }} />}
        <div className="pipeline"><div className="pipeline-step current"><b>01</b><span>文案与分镜</span></div><Icon name="arrow" size={15} /><div className={`pipeline-step ${ready ? 'current' : ''}`}><b>02</b><span>画面与声音</span></div><Icon name="arrow" size={15} /><div className={`pipeline-step ${progress?.state === 'done' && !outputStale ? 'current' : ''}`}><b>03</b><span>合成与导出</span></div><span className="pipeline-note">本地编辑 · 无需登录</span></div>

        <ProductionWorkspace key={`production-${projectEpoch}`} onPrompts={scenes => update({ scenes })} onBusyChange={setAiBusy} project={project} disabled={busy} reviewing={reviewing} onSetup={() => setProductionOpen(true)} onNavigate={navigateProduction} onReview={(stage) => void approveProduction(stage)}
          onLocateScene={index => {
            setSelected(index);
            requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[aria-label="当前分镜字幕"]')?.focus());
          }}
          onRestart={stage => {
            const next = restartProductionReview(project, stage, crypto.randomUUID(), new Date().toISOString());
            generation.current.pause(); update({ production: next.production }); setProgress(null);
            setNotice('已从' + productionStepLabels[stage] + '新建运行，原队列快照保持。');
          }}
          onReturn={(stage, reason) => {
            const next = returnProductionReview(project, stage, reason, new Date().toISOString());
            update({ production: next.production }); setProgress(null);
            setNotice(productionStepLabels[stage] + '已退回修改，请核对退回原因并重新审核。');
          }} onExport={() => void startExport('production')} onRun={controlProduction} onQueue={queueProductionRun} />
        {window.desktop && <ModelQueueWorkspace project={project} workspaceId={recovery.workspaceId} disabled={busy} open={openModelItem} checkpoint={() => recovery.flush(true)} onActive={setModelQueueActive} />}

        <div className="editor-grid">
          <section className="editor-column">
            <section className="panel script-panel"><div className="panel-heading"><h2><span className="section-number">01</span>文案创作</h2><span className="tag">{categories[project.category]}</span></div><div className="project-title-row"><input aria-label="作品名称" className="title-input" maxLength={100} value={project.title} disabled={busy} onChange={(event) => update({ title: event.target.value })} /><span className="save-state">{dirty ? '有未保存更改' : '本地项目'}</span></div><textarea className="script-input" aria-label="视频文案" placeholder="粘贴你的故事或解说文案，每一句都可以成为一个画面……" maxLength={30000} disabled={busy} value={project.script} onChange={(event) => update({ script: event.target.value })} /><div className="script-footer"><span>{project.script.length} 字 <i>·</i> 当前为本地规则拆分</span><div><button className="text-button" disabled={busy} onClick={() => update({ script: examples[project.category] })}>填入示例文案</button><button className="button small" disabled={busy} onClick={generateScenes}>拆分分镜<Icon name="arrow" size={15} /></button></div></div></section>

            <ScriptDesk key={"desk-" + projectEpoch} project={project} disabled={busy} onChange={update}
              onPlan={item => setProductionOpen(item)}
              onBusyChange={setAiBusy} onBeforeTask={() => recovery.flush(true)} onSettings={() => setSettingsOpen('text')} />
            <AIWorkspace key={`text-${projectEpoch}`} project={project} disabled={busy} settingsRevision={settingsRevision} onOpenSettings={() => setSettingsOpen('text')} onBusyChange={setAiBusy} onBeforeTask={() => recovery.flush(true)}
              onWork={(textWork) => update({ textWork })} onCheckpoint={async (textWork) => { update({ textWork }); return recovery.flush(true, { ...project, textWork }); }}
              onKeepScript={() => update({ production: recordScriptCheck(project, 'manual', project.script, new Date().toISOString()) })}
              onRewrite={(original, rewritten, instructions, model, source) => {
                const production = recordScriptCheck(project, source ?? 'rewrite', rewritten, new Date().toISOString());
                update({ production, script: rewritten, rewriteHistory: [...(project.rewriteHistory ?? []).slice(-99), { id: crypto.randomUUID(), createdAt: new Date().toISOString(), original, rewritten, instructions, model, source }] });
              }}
              onStoryboard={(scenes) => {
                replaceScenes(scenes.map((item) => ({ ...item, motion: project.production?.setup.motion ?? item.motion, id: crypto.randomUUID(), imagePath: null })));
              }} />
            <BatchTextWorkspace key={projectEpoch} project={project} disabled={busy} onBusyChange={setAiBusy} onApply={(changes, source) => {
              update(changes);
              setNotice('已从「' + source + '」更新文案' + (changes.narrationPath ? '和全片配音' : '') + '，请重新核对计划和分镜。');
            }} />
            <BookSelectionWorkspace project={project} disabled={busy} onChange={update} onUseInScript={useBookInScript} onUseInBenchmark={useBookInBenchmark} />
            <BenchmarkWorkspace project={project} disabled={busy} seed={benchmarkSeed} onSeedConsumed={() => setBenchmarkSeed(null)} onChange={update} onUseInScript={useBenchmarkInScript} />
            <ShowcaseLedgerWorkspace project={project} disabled={busy} onChange={update} />
            <MarketWorkspace project={project} disabled={busy} onChange={update} />
            <PodcastWorkspace key={`podcast-${projectEpoch}`} project={project} disabled={busy} onChange={update} />
            <ScenePlanWorkspace key={`scene-plan-${projectEpoch}`} project={project} disabled={busy} onBusyChange={setAiBusy} onMerge={(scenes) => { replaceScenes(scenes); setNotice('已采用分镜修改，请复核图片、配音和字幕。'); }} onReplace={(scenes, script) => { replaceScenes(scenes, script); setNotice(`已按协作 JSON 替换为 ${scenes.length} 个分镜；未调用模型，请保存并重新审核。`); }} onPrompts={(scenes) => { const changed = scenes.filter((scene, index) => scene.prompt !== project.scenes[index].prompt).length; update({ scenes }); setNotice(`已按协作 JSON 覆盖 ${changed} 个绘图提示词；图片与其他编辑保持。`); }} />
            <SpeechWorkspace key={`speech-${projectEpoch}`} project={project} selected={selected} disabled={busy} view={speechWorkspaceView} onView={setSpeechWorkspaceView} settingsRevision={settingsRevision} onOpenSettings={() => setSettingsOpen('speech')} onBusyChange={setAiBusy} onChange={update} onBeforeTask={() => recovery.flush(true)}
              onUse={(sceneId, clip) => {
                update({ narrationMode: 'scenes', scenes: project.scenes.map((item) => item.id === sceneId ? adoptSceneSpeech(item, clip) : item) });
                setProgress(null);
              }} />
            <AudioEditor key={`audio-${projectEpoch}`} project={project} disabled={busy} onChange={update} onBusyChange={setAiBusy} />
            <PreferencesWorkspace project={project} disabled={busy} onBusyChange={setAiBusy} onApplyTemplate={(next) => { setProject(next); setDirty(true); setProgress(null); setNotice('已应用工作流模板；当前分镜和素材保持，请重新核对制作审核。'); }} onApplyMigration={(next) => { setProject(next); setDirty(true); setProgress(null); setNotice('已合并本地配置迁移包；请保存项目并重新核对制作审核。'); }} />
            <FileCLIWorkspace disabled={busy} onBusyChange={setAiBusy} />
            <BrandingWorkspace key={`branding-${projectEpoch}`} project={project} selected={selected} disabled={busy} onBusyChange={setAiBusy} onChange={update} onInsert={(image, placement, duration) => {
              const next = insertTitleCard(project, image, placement, duration);
              update({ scenes: next.scenes }); setPreviews((old) => ({ ...old, [image.path]: image.preview })); setSelected(placement === 'intro' ? 0 : next.scenes.length - 1); setProgress(null);
            }} />
            <PublishMetadataWorkspace key={`publish-meta-${projectEpoch}`} project={project} disabled={busy} onChange={update} />
            <ImageWorkspace previews={previews} key={`image-${projectEpoch}`} project={project} selected={selected} disabled={busy} view={imageWorkspaceView} onView={setImageWorkspaceView} settingsRevision={settingsRevision} onOpenSettings={() => setSettingsOpen('image')} onBusyChange={setAiBusy} onChange={update} onBeforeTask={() => recovery.flush(true)}
              onUse={(sceneId, version, imagePreview) => {
                update({ scenes: project.scenes.map((item) => item.id === sceneId ? selectSceneImage(item, version) : item) });
                setPreviews((old) => ({ ...old, [version.path]: imagePreview }));
                setProgress(null);
              }} />
            {sceneBackup?.epoch === projectEpoch && <div className="ai-actions"><button className="button small" disabled={busy} onClick={undoSceneReplacement}>撤销最近一次分镜替换</button><span className="field-help">仅保留本次会话的上一次替换快照，不随项目保存。</span></div>}
            <section className="panel storyboard-panel"><div className="panel-heading"><h2><span className="section-number">02</span>分镜工作台 <span className="count">{project.scenes.length}</span></h2><button className="text-button" disabled={busy} onClick={() => void importImages()}><Icon name="image" size={15} />批量导入图片</button></div>
              <div className="storyboard-help">选择分镜编辑内容，可拖动卡片排序。单镜导入始终按选择顺序填充。</div>
              <label className="storyboard-import-mode">批量图片填充方式（仅批量导入）
                <select aria-label="批量图片填充方式" value={imageImportMode} disabled={busy} onChange={event => setImageImportMode(event.target.value as typeof imageImportMode)}>
                  <option value="one-to-one">一图一镜（按选择顺序）</option>
                  <option value="loop">循环铺图（填满现有分镜）</option>
                  <option value="numbered">外部出图（按镜号补缺）</option>
                </select>
              </label>
              {imageImportMode === 'numbered'
                ? <div className="storyboard-help" role="status">按全片镜号命名，如 001.png、分镜2.jpg、scene-03.webp。跳过重复镜号与已有画面。当前待补 {project.scenes.filter(item => !sceneMedia(item)).length} 镜。</div>
                : <div className="storyboard-help">从当前分镜开始填充，已有画面将被替换。</div>}
              <div className="scene-list">{project.scenes.map((item, index) => <SceneCard key={item.id} scene={item} index={index} preview={previews[sceneMedia(item) ?? '']} selected={selected === index} disabled={busy} dragging={draggedScene === index} dropTarget={dropTargetScene === index && draggedScene !== index} onSelect={() => setSelected(index)} onDragStart={() => { setDraggedScene(index); setDropTargetScene(null); }} onDragOver={(event) => { event.preventDefault(); if (draggedScene !== null && draggedScene !== index) setDropTargetScene(index); }} onDrop={(event) => { event.preventDefault(); if (draggedScene !== null) reorderScene(draggedScene, index); }} onDragEnd={() => { setDraggedScene(null); setDropTargetScene(null); }} onPointerDown={() => { if (!busy) setDraggedScene(index); }} onPointerEnter={() => { if (draggedScene !== null && draggedScene !== index) setDropTargetScene(index); }} onPointerUp={() => { if (draggedScene !== null) reorderScene(draggedScene, index); }} onPointerCancel={() => { setDraggedScene(null); setDropTargetScene(null); }} />)}</div><button className="add-scene" disabled={busy || project.scenes.length >= 100} onClick={addScene}><Icon name="plus" size={16} />添加分镜</button></section>
          </section>

          <aside className="preview-column"><section className="panel preview-panel"><div className="panel-heading"><h2>画面预览</h2><span className="tag">{project.aspect === 'portrait' ? '9:16' : '16:9'}</span></div><div className={`preview-stage ${project.aspect}`}><div className="preview-frame">{preview ? <ScenePicture key={scene.id} preview={preview} scene={scene} frame={previewFrame} onCrop={busy ? undefined : (imageCrop) => updateScene({ imageCrop })} /> : <div className="empty-preview"><span><Icon name="image" size={32} /></span><strong>故事的第一帧</strong><p>导入图片，让画面在这里出现</p><button className="button small" disabled={busy} onClick={() => void importImages('one-to-one')}>选择图片</button></div>}{preview && previewCaptionSvg && <img style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewCaptionSvg)}`} alt="字幕静态样式预览" />}<span className="preview-label">分镜预览 · 非成片</span></div></div><div className="preview-footer"><span><Icon name="film" size={14} />分镜 {selected + 1} / {project.scenes.length}</span><span>{scene.duration.toFixed(1)}s</span></div><label className="caption-preview-control">字幕／运镜预览游标 · 第 {previewFrame} 帧 · {(previewFrame / 30).toFixed(3)} 秒<input aria-label="字幕预览帧" type="range" min={0} max={sceneFrameCount(scene.duration) - 1} step={1} value={previewFrame} onChange={(event) => setCaptionCursor({ sceneId: scene.id, frame: Number(event.target.value) })} /></label>
            {preview && !scene.video && <ImageCropEditor value={scene.imageCrop} disabled={busy} onChange={(imageCrop) => updateScene({ imageCrop })} />}
            <SceneImageActions key={scene.id} scene={scene} scenes={project.scenes} previews={previews} disabled={busy} onChange={(scenes) => {
              update({ scenes }); setProgress(null); setNotice('画面编排已更新，请核对图片和下游审核。');
            }} />
          </section>

          <CaptionWorkspace key={`${projectEpoch}-${scene.id}`} scene={scene} project={project} disabled={busy} onChange={(subtitleTimeline) => updateScene({ subtitleTimeline })} />
          <CaptionStyleEditor value={project.captionStyle} disabled={busy} onChange={(captionStyle) => update({ captionStyle })} />
          <CameraEditor scene={scene} disabled={busy} onChange={(camera) => updateScene({ camera })} />
          <VideoClipEditor scene={scene} disabled={busy} onBusyChange={setAiBusy} onChange={updateScene} onPreviews={mergePreviews} onImport={(file) => {
            setPreviews((old) => ({ ...old, [file.path]: file.preview })); const next = selectSceneVideo(scene, { path: file.path, start: 0, volume: 0, speed: 1 }); updateScene({ video: next.video, videoVersions: next.videoVersions, duration: Math.min(60, Math.floor(file.duration * 30) / 30), motion: 'still', camera: undefined });
          }} />
          <SceneSoundEffectsEditor scene={scene} disabled={busy} onBusyChange={setAiBusy} onChange={updateScene} />
          <VisualLibraryWorkspace key={projectEpoch} project={project} scene={scene} disabled={busy} view={visualLibraryView} onChange={update} onScene={updateScene} onBusyChange={setAiBusy} onView={setVisualLibraryView} onPreviews={mergePreviews} />
          {captionLayoutError && <p className="ai-error" role="alert">{captionLayoutError}</p>}
          <SubtitleFiles project={project} disabled={busy} onBusyChange={setAiBusy} onApply={(imported) => update({ scenes: imported.scenes })} onExportAss={() => void desktopAction(async (api) => {
            const workspaceId = await recovery.flush(true); const saved = await api.exportSubtitles(project, workspaceId, 'ass'); if (saved) setNotice(`字幕已导出：${fileName(saved)}`);
          })} />
          <section className="panel ai-workspace" aria-label="项目素材迁移"><div className="panel-heading"><h2>项目素材迁移</h2></div><div className="ai-workspace-content">
            <p className="field-help">打包会复制当前和历史画面、音轨、音效、角色参考图、素材相册、图书图片、画图实验室参考图和产物，以及配音实验室样本和历史音频。请在分享前核对这些内容。缺失文件会阻止打包，最多 2500 个文件、共 2 GiB。迁移整个目录后，用「打开本地项目」选择包内 JSON 并重新核对审核。来源台账和历史审核可能保留原路径文字。</p>
            <button className="button small" disabled={busy} onClick={() => { void desktopAction(async (api) => {
              if (!api.packageProject) throw new Error('请启动包含项目打包功能的新桌面入口。'); setPackaging(true);
              try { await recovery.flush(true); const file = await api.packageProject(project); setNotice(file ? `项目包已核验并保存：${file}` : '已取消项目包目标选择。'); }
              finally { setPackaging(false); }
            }); }}>打包项目与引用素材</button>
            {packaging && <><p role="status">正在复制并核验引用素材，请等待……</p><button className="button" onClick={() => void window.desktop?.cancelProjectPackage().catch(() => setError('取消尚未确认，请等待打包结果。'))}>取消项目打包</button></>}
          </div></section>
          <section className="panel detail-panel"><div className="panel-heading"><h2>分镜设置</h2><div className="mini-actions"><button disabled={busy || selected === 0} onClick={() => moveScene(-1)} aria-label="上移分镜">↑</button><button disabled={busy || selected === project.scenes.length - 1} onClick={() => moveScene(1)} aria-label="下移分镜">↓</button><button disabled={busy || project.scenes.length >= 100} onClick={duplicateScene} aria-label="复制分镜">复制</button><button className="delete-button" disabled={busy || project.scenes.length === 1} onClick={() => { update(deleteNumberedScene(project, selected)); setSelected(Math.max(0, selected - 1)); }}>删除</button></div></div><fieldset disabled={busy}><label>配音稿／旧模式整镜字幕<textarea aria-label="当前分镜字幕" maxLength={180} value={scene.text} onChange={(event) => updateScene({ text: event.target.value })} /></label>
            <div className="scene-prompt-fields"><label>画面描述<textarea aria-label="当前分镜画面描述" maxLength={2000} value={scene.description ?? ''} onChange={(event) => updateScene({ description: event.target.value })} /></label><label>绘图提示词<textarea aria-label="当前分镜绘图提示词" maxLength={2000} value={scene.prompt} onChange={(event) => updateScene({ prompt: event.target.value })} /></label></div>
            <div className="form-row"><label>时长（秒）<input type="number" min={1} max={60} step={0.001} value={Number(scene.duration.toFixed(3))} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value)) updateScene({ duration: Math.min(60, Math.max(1, value)) }); }} /></label><label>画面运镜<select aria-label="画面运镜" value={scene.motion} onChange={(event) => updateScene({ motion: event.target.value as Scene['motion'] })}><option value="zoom">缓慢推进</option><option value="still">静态画面</option></select></label></div><button className="button full-width" onClick={() => void importImages('one-to-one')}><Icon name="image" size={15} />{scene.imagePath ? '替换当前图片' : '导入分镜图片'}</button></fieldset></section></aside>
        </div>

        <MediaWorkspace report={mediaCheck?.epoch === projectEpoch ? mediaCheck.report : null} stale={mediaCheck?.epoch === projectEpoch && mediaCheck.project !== project} disabled={busy || !window.desktop} onCheck={() => void checkMedia()} onSelect={(sceneId) => { const index = project.scenes.findIndex((item) => item.id === sceneId); if (index >= 0) { setSelected(index); document.querySelector('.detail-panel')?.scrollIntoView({ block: 'center' }); } }} />
        <DraftPreview key={`preview-${projectEpoch}`} project={project} reuseCache={reuseCache} disabled={busy} onBusyChange={setAiBusy} />
        <RenderQueueWorkspace project={project} disabled={busy} reuseCache={reuseCache} onBusyChange={setAiBusy} />
        <LocalASRWorkspace key={`asr-${projectEpoch}`} project={project} disabled={busy} onBusyChange={setAiBusy} onAdopt={(next) => update(next)} />
        <ForcedAlignmentWorkspace key={`alignment-${projectEpoch}`} project={project} disabled={busy} onBusyChange={setAiBusy} onAdopt={(next) => update(next)} />
        <MusicVideoWorkspace key={projectEpoch} project={project} disabled={busy} onBusyChange={setAiBusy} onAdopt={(next) => { update(next); setSelected(0); setSceneBackup(null); setNotice('已采用 LRC 时间戳分镜，请补齐画面并用整片低清预览核对歌词与音乐。'); }} />
        <HTMLAnimationWorkspace key={`html-${projectEpoch}-${project.aspect}`} aspect={project.aspect} saved={project.animationDraft}
          onSave={animationDraft => { update({ animationDraft }); setNotice('模板已写入当前项目，请保存项目以便下次使用。'); }}
          disabled={busy || project.scenes.length >= 100} onBusyChange={setAiBusy} onAdopt={(file) => {
          setPreviews((old) => ({ ...old, [file.path]: file.preview }));
          update({ scenes: insertNumberedScene(project, { id: crypto.randomUUID(), text: '', prompt: '', description: '本地 HTML 固定模板动画', imagePath: null, duration: file.duration, motion: 'still', video: { path: file.path, start: 0, volume: 0, speed: 1 } }) }); setSelected(project.scenes.length);
        }} />
        <section className="panel production-panel" aria-label="声音与输出">
          <div className="panel-heading"><h2><span className="section-number">03</span>声音与输出</h2><span className="muted">H.264 / AAC · 30 FPS</span></div>
          <fieldset className="production-controls" disabled={busy}>
            <div className="audio-settings">
              <div className="audio-field"><span className="audio-icon"><Icon name="music" /></span><div><strong>全片配音{project.narrationMode === 'scenes' ? '（当前不启用）' : ''}</strong><span title={project.narrationPath ?? ''}>{fileName(project.narrationPath)}</span></div><button className="text-button" onClick={() => void desktopAction(async (api) => { const audio = await api.importAudio(); if (audio) update({ narrationPath: audio }); })}>导入</button>{project.narrationPath && <button className="clear-button" aria-label="移除配音" onClick={() => update({ narrationPath: null })}>×</button>}</div>
              <div className="audio-field"><span className="audio-icon"><Icon name="music" /></span><div><strong>背景音乐</strong><span title={project.bgmPath ?? ''}>{fileName(project.bgmPath)}</span></div><button className="text-button" onClick={() => void desktopAction(async (api) => { const audio = await api.importAudio(); if (audio) update({ bgmPath: audio }); })}>导入</button>{project.bgmPath && <button className="clear-button" aria-label="移除背景音乐" onClick={() => update({ bgmPath: null })}>×</button>}</div>
              <label className="volume-control">音乐音量<input aria-label="背景音乐音量" type="range" min="0" max="1" step="0.01" value={project.bgmVolume} onChange={(event) => update({ bgmVolume: Number(event.target.value) })} /><span>{Math.round(project.bgmVolume * 100)}%</span></label>
            </div>
            <div className="output-settings"><div className="form-row"><label>画面比例<select aria-label="画面比例" value={project.aspect} onChange={(event) => update({ aspect: event.target.value as Project['aspect'] })}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label><label>输出分辨率<select aria-label="输出分辨率" value={project.resolution} onChange={(event) => update({ resolution: event.target.value as Project['resolution'] })}><option value="720p">720p · 更快</option><option value="1080p">1080p · 高清</option></select></label></div><div className="form-row"><label>转场<select aria-label="转场" value={project.transition} onChange={(event) => update({ transition: event.target.value as Project['transition'] })}><option value="fade">淡入淡出</option><option value="cut">直接切换</option><option value="dissolve">尾帧叠化 · 保持时间轴</option></select></label><label className="checkbox-label"><input type="checkbox" checked={project.captions} onChange={(event) => update({ captions: event.target.checked })} />烧录字幕</label></div></div>
          </fieldset>
          <label><input type="checkbox" checked={reuseCache} disabled={busy} onChange={(event) => setReuseCache(event.target.checked)} />保留并复用有效镜头缓存</label>
          <p className="field-help">开启后保留完整镜头，下次明确导出时校验并复用；修改的镜头重新渲染，音轨重新合成。缓存最多 2 GiB／1024 个文件，空间不足时跳过保存；不会自动续跑或删除历史文件。</p>
          <div className="ai-actions"><button className="button small" disabled={busy} onClick={() => void desktopAction(async (api) => { const workspaceId = await recovery.flush(true); const saved = await api.exportSubtitles(project, workspaceId); if (saved) setNotice(`字幕已导出：${fileName(saved)}`); })}>导出 SRT 字幕</button>{project.production && <button className="text-button" disabled={busy} onClick={() => void startExport('manual')}>手动导出 MP4（跳过制作审核）</button>}</div>
          <p className="audio-note">{project.narrationMode === 'scenes' ? '当前按镜配音：不使用全片配音引用，缺配音镜头静音；镜头短于配音或配音文字过期将阻止导出。' : '当前全片配音：从片头播放，过短补静音，过长截断；已采用按镜配音不参与导出。'}可在「AI 按镜配音」面板切换模式。背景音乐循环。字幕支持手动时间轴；估算不是语音对齐。关闭烧录不影响独立 SRT 导出，SRT 始终校验时间轴。</p>
        </section>

        {error && <div className="error-box" role="alert"><strong>操作未完成</strong><pre>{error}</pre><button className="text-button" onClick={() => setError('')}>关闭提示</button></div>}
        {progress && <section className={`export-status ${progress.state}`} aria-live="polite"><div><strong>{progress.state === 'running' ? `正在导出 ${progress.percent}%` : progress.state === 'done' ? outputStale ? '历史视频已导出，当前编辑已改变' : '视频已准备就绪' : progress.state === 'cancelled' ? '导出已取消' : '导出失败'}</strong><span>{progress.message.split('\n')[0]}</span>{progress.state !== 'running' && progress.state !== 'done' && <button className="text-button" disabled={busy} onClick={() => project.production ? navigateProduction(productionRepairStep(project)) : focusProduction('export')}>定位局部修复／重新预检</button>}</div><progress value={progress.percent} max={100} />{exporting && <button className="button small" onClick={() => void desktopAction(async (api) => api.cancelExport())}>取消导出</button>}{progress.state === 'done' && progress.outputPath && <button className="button small" onClick={() => void desktopAction(async (api) => api.revealOutput(progress.outputPath!))}>在 Finder 中查看</button>}</section>}
        {progress?.state === 'done' && progress.outputPath && <VideoPlayer source={progress.outputPath} stale={outputStale} />}
        <div className="bottom-bar">
          <span className="notice" role="status">{notice}</span>
          <div className="ai-actions">
            <details className="notice-history" aria-label="操作通知">
              <summary>通知（{notifications.length}）</summary>
              <div className="notice-history-body">
                {notifications.length ? <ol>{notifications.map((entry) => <li key={entry.id} className={entry.kind === 'error' ? 'notice-error' : undefined}><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleTimeString()}</time> · {entry.message}</li>)}</ol> : <p className="field-help">尚无操作通知。</p>}
                <button className="text-button" disabled={!notifications.length} onClick={() => setNotifications([])}>清空通知</button>
              </div>
            </details>
            <button className="text-button" disabled={busy} onClick={() => void loadProject(true)}>载入演示项目<Icon name="arrow" size={14} /></button>
          </div>
        </div>
      </main>
      <footer className="statusbar"><span><span className="status-dot" />本地渲染引擎</span><span>{ready}/{project.scenes.length} 个画面就绪 <i>·</i> 总时长 {total.toFixed(1)}s <i>·</i> {project.resolution}</span></footer>
    </div>
    {settingsOpen && <ModelSettings kind={settingsOpen} onClose={() => setSettingsOpen(null)} onSaved={() => setSettingsRevision((value) => value + 1)} onBusyChange={setAiBusy} />}
    {productionOpen && <ProductionSetup project={project} manuscript={planDraft} onClose={() => setProductionOpen(false)} onConfirm={confirmProduction} />}
  </div></ProductionGenerationContext.Provider></TaskCancellationContext.Provider>;
}
