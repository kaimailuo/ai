import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AISettingsView } from '../shared/ai';
import { imageBatchScope, imageSizes, type ImageItem, type ImageProgress, type ImageRequest, type ImageVersion } from '../shared/images';
import type { Project, Scene } from '../shared/project';
import { appendPlaygroundJob, attachPlaygroundAsset, cancelPlaygroundJob, playgroundJobSchema, queryPlaygroundTask, queuePlaygroundJob, retryPlaygroundJob, type PlaygroundAssetKind, type PlaygroundMode, type PlaygroundJob, type PlaygroundStyle } from '../shared/playground';
import { mergeCandidateItems, PreparedTask } from '../shared/task-control';
import { sceneImageInput, sceneImageMatches } from '../shared/visual-library';
import { TaskCancellationContext } from './TaskCancellationContext';
import { useProductionGenerator } from './ProductionGenerationContext';
import ImageVersionList from './ImageVersionList';

interface Props {
  previews: Record<string, string>;
  project: Project;
  selected: number;
  disabled: boolean;
  view?: ImageWorkspaceView;
  onView?(view: ImageWorkspaceView): void;
  settingsRevision: number;
  onOpenSettings(): void;
  onBusyChange(busy: boolean): void;
  onChange(changes: Partial<Project>): void;
  onBeforeTask(): Promise<string>;
  onUse(sceneId: string, version: ImageVersion, preview: string): void;
}

export type ImageWorkspaceView = 'scenes' | 'lab';
type ImageLabMode = 'text' | 'reference' | 'plan' | 'cover' | 'style-transfer';

const imageLabModeLabels: Record<ImageLabMode, string> = {
  text: '文生图', reference: '参考图', plan: '智能规划', cover: '封面海报', 'style-transfer': '风格化转绘',
};

const imageLabStyleLabels: Record<PlaygroundStyle, string> = {
  cinematic: '电影感', documentary: '纪实', neon: '霓虹', ink: '水墨', sketch: '素描', gongbi: '工笔',
};

const playgroundTaskStateLabels = {
  submitted: '已提交', processing: '处理中', succeeded: '已完成', failed: '失败', unknown: '未知',
} as const;

export default function ImageWorkspace(props: Props) {
  const view = props.view ?? 'scenes';
  const cancellation = useContext(TaskCancellationContext);
  const [settings, setSettings] = useState<AISettingsView | null>(null);
  const [size, setSize] = useState<ImageRequest['size']>(props.project.production?.setup.imageSize ?? '1024x1024');
  const [items, setItems] = useState<ImageItem[]>([]);
  const [selectedSceneIds, setSelectedSceneIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<ImageProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [labMode, setLabMode] = useState<ImageLabMode>('text');
  const [labStyle, setLabStyle] = useState<PlaygroundStyle>('cinematic');
  const [labCustomStyle, setLabCustomStyle] = useState('');
  const [labStyleStrength, setLabStyleStrength] = useState(0.7);
  const [labAspect, setLabAspect] = useState<Project['aspect']>(props.project.aspect);
  const [labReferencePaths, setLabReferencePaths] = useState<string[]>([]);
  const [labPromptOverride, setLabPromptOverride] = useState<string | null>(null);
  const pendingReferenceEdit = useRef<{ paths: string[]; prompt: string } | null>(null);
  const activeTask = useRef<PreparedTask | null>(null);
  const imagePlatform = settings?.settings.imagePlatform ?? 'openai_compatible';
  const configured = Boolean(settings?.hasKey && settings.encryptionAvailable && imagePlatform === 'openai_compatible');
  const scene = props.project.scenes[props.selected] ?? props.project.scenes[0];
  const planId = props.project.production?.plan.id;
  const lastPlanId = useRef(planId);
  const projectImageSize = props.project.production?.setup.imageSize;
  const plannedSize = projectImageSize ?? settings?.settings.imageDefaultSize ?? '1024x1024';
  const { stills, missing, selected: selectedScenes } = imageBatchScope(props.project.scenes, selectedSceneIds);
  const needed = stills.filter((item) => {
    const version = item.imageVersions?.find((entry) => entry.path === item.imagePath);
    return !item.imagePath || (version?.source === 'generated' && !sceneImageMatches(props.project, item, version));
  });
  const pendingCandidates = needed.some((item) => items.some((candidate) => candidate.ok && candidate.sceneId === item.id && sceneImageMatches(props.project, item, candidate.candidate) && candidate.candidate.size === size));
  const labPreviews = useMemo(() => props.project.playgroundJobs ?? [], [props.project.playgroundJobs]);
  useProductionGenerator('images', { project: props.project, pendingCandidates, blocked: props.disabled || running ? '当前工具正在处理任务，请等待或停止。' : settings && imagePlatform !== 'openai_compatible' ? '当前图片平台尚未接入请求协议，请在图片模型设置中选择全能绘图 · OpenAI 兼容。' : !configured ? '请先配置图片模型。' : size !== plannedSize ? '工具生图尺寸与制作计划不同，请先更新计划或恢复计划尺寸。' : pendingCandidates ? '待修复范围已有有效图片候选，请先逐张采用或丢弃，未重复生成。' : !needed.length ? '当前图片引用已齐全；请预览审核，文件损坏或其他修复请到原工具明确选镜处理。' : '', run: () => generate(needed) });
  let effectivePrompt = ''; let promptProblem = '';
  try { effectivePrompt = sceneImageInput(props.project, scene).prompt; }
  catch (cause) { promptProblem = cause instanceof Error ? cause.message : '组合提示词无效。'; }

  useEffect(() => {
    if (lastPlanId.current !== planId) { lastPlanId.current = planId; setSize(plannedSize); }
  }, [planId, plannedSize]);

  useEffect(() => { setLabAspect(props.project.aspect); }, [props.project.aspect]);

  useEffect(() => {
    setSelectedSceneIds((old) => {
      const next = old.filter((id) => props.project.scenes.some((item) => item.id === id && !item.video));
      return next.length === old.length ? old : next;
    });
  }, [props.project.scenes]);

  useEffect(() => {
    if (!['reference', 'style-transfer'].includes(labMode)) return;
    const pending = pendingReferenceEdit.current;
    if (pending) {
      pendingReferenceEdit.current = null;
      setLabReferencePaths(pending.paths);
      setLabPromptOverride(pending.prompt);
      return;
    }
    const latest = [...labPreviews].reverse().find((item) => item.mode === labMode);
    if (latest) {
      setLabReferencePaths(latest.referencePaths);
      setLabPromptOverride(latest.prompt);
    }
  }, [labMode, labPreviews]);

  useEffect(() => {
    let disposed = false;
    const api = window.desktop;
    if (!api?.getImageSettings) return;
    void api.getImageSettings().then((view) => { if (!disposed) { setSettings(view); if (!projectImageSize && view.settings.imageDefaultSize) setSize(view.settings.imageDefaultSize); } }).catch(() => { if (!disposed) setError('无法读取图片模型设置，请重启客户端或检查配置。'); });
    return () => { disposed = true; };
  }, [projectImageSize, props.settingsRevision]);

  useEffect(() => {
    const unsubscribe = window.desktop?.onImageProgress?.((event) => { if (event.jobId === activeTask.current?.id) setProgress(event); });
    return () => { unsubscribe?.(); void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => undefined); };
  }, []);

  function cancel() {
    void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => setError('取消请求未确认，请检查任务状态；不要重复生成。'));
  }

  function localLabPrompt(): string {
    if (labPromptOverride) return labPromptOverride;
    const aspect = labAspect === 'portrait' ? '9:16' : '16:9';
    if (labMode === 'cover') return `封面海报：${props.project.title || '未命名作品'}，风格 ${imageLabStyleLabels[labStyle]}，比例 ${aspect}`;
    if (labMode === 'style-transfer') return `风格化转绘：源图 ${labReferencePaths[0]?.split(/[\\/]/u).pop() ?? '未选择'}；风格 ${imageLabStyleLabels[labStyle]}${labCustomStyle.trim() ? `（${labCustomStyle.trim()}）` : ''}；强度 ${Math.round(labStyleStrength * 100)}%；比例 ${aspect}；仅在本机生成固定预览`;
    if (labMode === 'reference') return `${effectivePrompt || '当前分镜尚未填写绘图提示词'}；风格 ${imageLabStyleLabels[labStyle]}；目标比例 ${aspect}；已选择本地参考图 ${labReferencePaths.length} 张；参考当前角色档案与本地参考图，不上传到外部服务`;
    if (labMode === 'plan') return `本地智能规划预览：风格 ${imageLabStyleLabels[labStyle]}；目标比例 ${aspect}；根据当前分镜生成构图建议；${effectivePrompt || '请先填写绘图提示词'}`;
    return `${effectivePrompt || '当前分镜尚未填写绘图提示词'}；风格 ${imageLabStyleLabels[labStyle]}；目标比例 ${aspect}`;
  }

  async function chooseLocalLabReferences() {
    setError('');
    props.onBusyChange(true);
    try {
      if (!window.desktop?.importImages) throw new Error('请使用桌面入口选择参考图。');
      const images = await window.desktop.importImages();
      const paths = [...new Set([...labReferencePaths, ...images.map((entry) => entry.path)])];
      const limit = labMode === 'style-transfer' ? 1 : 3;
      if (paths.length > limit) throw new Error(`当前模式最多保留 ${limit} 张本地参考图，本次未添加。`);
      setLabReferencePaths(paths);
      if (images.length) setMessage(`已选择 ${images.length} 张本地参考图；仅记录路径，不上传或复制文件。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '参考图选择失败。');
    } finally {
      props.onBusyChange(false);
    }
  }

  function removeLocalLabReference(path: string) {
    setLabReferencePaths((current) => current.filter((item) => item !== path));
    setMessage('已解除一张本地参考图；原文件保持不变。');
  }

  function continueCurrentImageEdit() {
    if (!scene?.imagePath) {
      setError('当前分镜没有已采用图片，请先导入或采用一张图片。');
      return;
    }
    const prompt = scene.prompt.trim() || effectivePrompt;
    pendingReferenceEdit.current = { paths: [scene.imagePath], prompt };
    setLabReferencePaths([scene.imagePath]);
    setLabPromptOverride(prompt);
    setLabMode('reference');
    setLabAspect(props.project.aspect);
    setError('');
    setMessage('已带入当前分镜图片到参考图编辑；请继续调整并明确记录本地候选。');
    props.onView?.('lab');
  }

  function addLocalLabPreview() {
    try {
      const prompt = localLabPrompt();
      const job = playgroundJobSchema.parse({ id: crypto.randomUUID(), mode: labMode as PlaygroundMode, style: labStyle, customStyle: labCustomStyle, styleStrength: labStyleStrength, prompt, aspect: labAspect, referencePaths: ['reference', 'style-transfer'].includes(labMode) ? labReferencePaths : [], sourceSceneId: scene?.id ?? null, createdAt: new Date().toISOString(), status: 'local-preview' });
      props.onChange({ playgroundJobs: appendPlaygroundJob(labPreviews, job) });
      setError(''); setMessage(`已加入「${imageLabModeLabels[labMode]}」本地候选预览并写入当前项目；未调用模型、未上传参考图。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '参考图数量超过当前上限，未加入候选。');
    }
  }

  function addLocalLabQueue() {
    try {
      const prompt = localLabPrompt();
      const job = playgroundJobSchema.parse({ id: crypto.randomUUID(), mode: labMode as PlaygroundMode, style: labStyle, customStyle: labCustomStyle, styleStrength: labStyleStrength, prompt, aspect: labAspect, referencePaths: ['reference', 'style-transfer'].includes(labMode) ? labReferencePaths : [], sourceSceneId: scene?.id ?? null, createdAt: new Date().toISOString(), status: 'queued', attempt: 0 });
      props.onChange({ playgroundJobs: queuePlaygroundJob(labPreviews, job) });
      setError(''); setMessage(`已加入本地绘图队列（${imageLabModeLabels[labMode]}）；仅保存参数，不调用模型或下载图片。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法加入本地绘图队列。');
    }
  }

  function clearLocalLabPreviews() {
    props.onChange({ playgroundJobs: [] });
    setMessage('已清空当前项目的画图实验室预览历史；未删除任何媒体文件。');
  }

  function removeLocalLabPreview(id: string) {
    props.onChange({ playgroundJobs: labPreviews.filter((item) => item.id !== id) });
    setMessage('已移除一条本地预览记录；未删除任何媒体文件。');
  }

  function cancelLocalLabJob(id: string) {
    props.onChange({ playgroundJobs: cancelPlaygroundJob(labPreviews, id) });
    setMessage('已取消本地绘图队列项；参数记录仍保留，可复用或重试。');
  }

  function retryLocalLabJob(id: string) {
    try {
      props.onChange({ playgroundJobs: retryPlaygroundJob(labPreviews, id) });
      setMessage('已重新排队本地绘图参数；仍不会调用模型或生成文件。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地绘图参数重试失败。'); }
  }

  function queryLocalLabTask(id: string) {
    try {
      const next = queryPlaygroundTask(labPreviews, id);
      props.onChange({ playgroundJobs: next });
      const task = next.find((item) => item.id === id)?.task;
      setError('');
      setMessage(task?.state === 'succeeded' ? '固定本地任务已完成；未查询 RunningHub 或其他远端服务。' : '固定本地任务仍在处理中；未连接远端服务。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地任务状态查询失败。'); }
  }

  async function saveLocalLabAsset(job: PlaygroundJob, kind: PlaygroundAssetKind) {
    if (!window.desktop?.savePlaygroundAsset || props.disabled) return;
    props.onBusyChange(true); setError('');
    try {
      const asset = await window.desktop.savePlaygroundAsset(job, kind);
      if (!asset) return;
      props.onChange({ playgroundJobs: attachPlaygroundAsset(labPreviews, job.id, asset) });
      const transferHint = asset.transfer?.cacheHit ? '已复用转绘缓存' : asset.transfer?.fallback ? '转绘失败，已回退保存源图' : '';
      setMessage(`已保存本地预览${kind === 'image' ? '图片' : '视频'}并登记到实验记录${transferHint ? `（${transferHint}）` : ''}；未调用模型或远端任务。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '画图实验室本地产物保存失败。'); }
    finally { props.onBusyChange(false); }
  }

  async function saveLocalLabAssets() {
    if (!window.desktop?.savePlaygroundAssets || props.disabled || !labPreviews.length) return;
    props.onBusyChange(true); setError('');
    try {
      const batches = await window.desktop.savePlaygroundAssets(labPreviews);
      if (!batches) return;
      let next = labPreviews;
      let count = 0;
      for (const batch of batches) for (const asset of batch.assets) { next = attachPlaygroundAsset(next, batch.jobId, asset); count += 1; }
      props.onChange({ playgroundJobs: next });
      const cacheHits = batches.flatMap((batch) => batch.assets).filter((asset) => asset.transfer?.cacheHit).length;
      const fallbacks = batches.flatMap((batch) => batch.assets).filter((asset) => asset.transfer?.fallback).length;
      const detail = [cacheHits ? `复用缓存 ${cacheHits} 个` : '', fallbacks ? `源图回退 ${fallbacks} 个` : ''].filter(Boolean).join('，');
      setMessage(`已批量保存 ${count} 份本地预览并登记到实验记录${detail ? `（${detail}）` : ''}；未调用模型或远端任务。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '画图实验室批量保存失败。'); }
    finally { props.onBusyChange(false); }
  }

  function reuseLocalLabJob(job: PlaygroundJob, continueReferenceEdit = false) {
    setLabMode(continueReferenceEdit ? (job.mode === 'style-transfer' ? 'style-transfer' : 'reference') : job.mode);
    setLabStyle(job.style);
    setLabCustomStyle(job.customStyle);
    setLabStyleStrength(job.styleStrength);
    setLabAspect(job.aspect);
    setLabReferencePaths(job.referencePaths);
    setLabPromptOverride(job.prompt);
    setMessage(continueReferenceEdit ? '已带入源图参数，可继续编辑本地参考图；未修改项目。' : '已复用本地绘图参数；未修改项目。');
  }

  async function generate(scenes: Scene[]) {
    if (activeTask.current || !window.desktop?.generateImages || !settings || !scenes.length) return;
    let inputs: ImageRequest['scenes'];
    try {
      inputs = scenes.map((item) => ({ sceneId: item.id, ...sceneImageInput(props.project, item) }));
      if (inputs.some((item) => !item.prompt)) throw new Error('本次范围内有空提示词，请先填写。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '组合提示词无效。'); return; }
    if (!window.confirm(`将向 ${settings.settings.baseUrl} 使用模型 ${settings.settings.model}，逐镜发送最多 ${scenes.length} 次生图请求，每次 1 张，尺寸 ${size}。发送已选择的角色文字、模板与绘图提示词，不上传参考图；可能计费，不自动重试。结果需逐张确认采用，是否继续？`)) return;
    const id = crypto.randomUUID();
    const task = new PreparedTask(id); activeTask.current = task;
    const release = cancellation?.track(() => task.cancel((taskId) => window.desktop!.cancelAI(taskId)));
    setRunning(true); props.onBusyChange(true); setError(''); setMessage('正在生成候选，不会自动替换图片……');
    setProgress({ jobId: id, completed: 0, total: scenes.length, message: '准备生图' });
    try {
      const outcome = await task.run(props.onBeforeTask, (workspaceId) => window.desktop!.generateImages({ id, workspaceId, size, scenes: inputs }, settings.activeProfileRevision));
      if (!outcome) { setMessage('生图任务已取消，尚未发送生成请求。'); return; }
      if (!outcome.ok) { setError(outcome.error.message); setMessage(''); return; }
      const batch = outcome.batch;
      if (batch.warning) setError(batch.warning);
      setItems((old) => mergeCandidateItems(old, batch.items));
      const success = batch.items.filter((item) => item.ok).length;
      setMessage(`${batch.state === 'cancelled' ? '生图已取消' : batch.state === 'stopped' ? '生图已停止' : '生图已完成'}：成功 ${success}，失败 ${batch.items.length - success}，未执行 ${batch.total - batch.items.length}。成功候选已保留，请逐张确认。取消／超时不保证服务端停止计费。`);
    } catch {
      if (task.isCancelled) setMessage('生图任务已取消；请核对草稿状态，未自动重发。');
      else { setError('生图任务未完成，请检查客户端状态；不要盲目重复调用。'); setMessage(''); }
    } finally { release?.(); activeTask.current = null; setRunning(false); props.onBusyChange(false); }
  }

  function adopt(item: ImageItem & { ok: true }) {
    const current = props.project.scenes.find((entry) => entry.id === item.sceneId);
    if (!current || !sceneImageMatches(props.project, current, item.candidate) || (item.candidate.size && item.candidate.size !== size)) return;
    if (current.video && !window.confirm('采用静图后，此镜将停用视频并把片段保留在视频历史中。确认切换？')) return;
    props.onUse(item.sceneId, item.candidate, item.candidate.preview);
    setItems((old) => old.filter((entry) => entry !== item));
    setMessage('已采用图片并保留旧图版本引用；请保存项目。');
  }

  function retry(item: ImageItem & { ok: false }) {
    const current = props.project.scenes.find((entry) => entry.id === item.sceneId);
    if (!current || props.disabled) return;
    void generate([current]);
  }

  async function restore(version: ImageVersion) {
    if (!window.desktop || props.disabled) return;
    props.onBusyChange(true); setError('');
    try {
      const preview = await window.desktop.previewImage(version.path);
      props.onUse(scene.id, version, preview);
      setMessage('已切换图片版本，未发起生图请求；请保存项目。');
    } catch { setError('该版本素材已缺失或无法读取，当前图片保持不变。'); }
    finally { props.onBusyChange(false); }
  }

  return <section className="panel ai-workspace" aria-label="AI 分镜生图" data-image-workspace-view={view}>
    <div className="panel-heading"><h2>{view === 'lab' ? '画图实验室' : 'AI 分镜生图'}</h2><button className="text-button" disabled={props.disabled} onClick={props.onOpenSettings}>图片模型设置</button></div>
    <div className="ai-workspace-content">
      <div className="workspace-tabs" role="tablist" aria-label="画图工作台">
        <button className={`text-button${view === 'scenes' ? ' selected' : ''}`} role="tab" aria-selected={view === 'scenes'} onClick={() => props.onView?.('scenes')}>AI 分镜生图</button>
        <button className={`text-button${view === 'lab' ? ' selected' : ''}`} role="tab" aria-selected={view === 'lab'} onClick={() => props.onView?.('lab')}>画图实验室</button>
      </div>
      {view === 'lab' && <>
        <p className="field-help">选择风格和比例，记录本地预览或加入队列。普通模式保存含提示词的样图或预览视频，风格化转绘对原图应用本地滤镜，失败时保留原图副本。这里的任务状态仅供演示。要调用图片模型，请切换到「AI 分镜生图」。</p>
        <div className="form-row">
          <label>实验室模式<select aria-label="画图实验室模式" disabled={props.disabled} value={labMode} onChange={(event) => { setLabPromptOverride(null); setLabMode(event.target.value as ImageLabMode); }}>{(Object.keys(imageLabModeLabels) as ImageLabMode[]).map((mode) => <option key={mode} value={mode}>{imageLabModeLabels[mode]}</option>)}</select></label>
          <label>画图风格<select aria-label="画图实验室风格" disabled={props.disabled} value={labStyle} onChange={(event) => { setLabPromptOverride(null); setLabStyle(event.target.value as PlaygroundStyle); }}>{(Object.keys(imageLabStyleLabels) as PlaygroundStyle[]).map((style) => <option key={style} value={style}>{imageLabStyleLabels[style]}</option>)}</select></label>
          <label>画布比例<select aria-label="画图实验室画布比例" disabled={props.disabled} value={labAspect} onChange={(event) => { setLabPromptOverride(null); setLabAspect(event.target.value as Project['aspect']); }}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label>
          {labMode === 'style-transfer' && <><label>自定义风格<input aria-label="风格化转绘自定义风格" maxLength={120} disabled={props.disabled} value={labCustomStyle} onChange={(event) => { setLabPromptOverride(null); setLabCustomStyle(event.target.value); }} placeholder="例如：暖色工笔人物" /></label><label>转绘强度<input aria-label="风格化转绘强度" type="range" min={0} max={1} step={0.05} disabled={props.disabled} value={labStyleStrength} onChange={(event) => setLabStyleStrength(event.target.valueAsNumber)} /><span>{Math.round(labStyleStrength * 100)}%</span></label></>}
        </div>
        {['reference', 'style-transfer'].includes(labMode) && <div className="lab-reference-picker"><button className="button small" disabled={props.disabled || labReferencePaths.length >= (labMode === 'style-transfer' ? 1 : 3)} onClick={() => void chooseLocalLabReferences()}>{labMode === 'style-transfer' ? '选择转绘源图' : '选择本地参考图'}</button><span className="field-help">{labReferencePaths.length > (labMode === 'style-transfer' ? 1 : 3) ? `已选 ${labReferencePaths.length} 张（旧项目历史资料）` : `已选 ${labReferencePaths.length}／${labMode === 'style-transfer' ? 1 : 3} 张`}；仅记录路径，不上传或复制文件。</span>{labReferencePaths.map((file) => <p key={file}>{file.split(/[\\/]/u).pop()} <button className="text-button" disabled={props.disabled} onClick={() => removeLocalLabReference(file)}>解除参考图</button></p>)}</div>}
        <details open><summary>当前本地实验输入</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{localLabPrompt()}</pre></details>
        <div className="ai-actions"><button className="button" disabled={props.disabled} onClick={addLocalLabQueue}>加入本地绘图队列</button><button className="button" disabled={props.disabled} onClick={addLocalLabPreview}>直接记录候选预览</button><button className="button" disabled={props.disabled || !labPreviews.length} onClick={() => void saveLocalLabAssets()}>批量保存本地产物</button><button className="text-button" disabled={props.disabled || !labPreviews.length} onClick={clearLocalLabPreviews}>清空实验室记录</button></div>
        {message && <p className="ai-status" role="status">{message}</p>}
        {error && <div className="ai-error" role="alert">{error}</div>}
        {labPreviews.length > 0 && <div className="image-candidates" aria-label="画图实验室候选">
          <h3>本地绘图队列与候选（{labPreviews.length}）</h3>
          {labPreviews.map((item) => <article className="ai-candidate" key={item.id}>
            <h3>{imageLabModeLabels[item.mode]} · {imageLabStyleLabels[item.style]} · {item.aspect === 'portrait' ? '9:16' : '16:9'} · {item.status === 'queued' ? '排队中' : item.status === 'cancelled' ? '已取消' : item.status === 'failed' ? '失败' : '已记录'}</h3>
            <p>{item.prompt}</p>
            {item.referencePaths.length > 0 && <p className="field-help">本地参考图：{item.referencePaths.map((file) => file.split(/[\\/]/u).pop()).join('、')}</p>}
            <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
            <p className="field-help">尝试 {item.attempt + 1} 次；本地产物需明确点击保存，转绘会在目标目录保留隐藏缓存作为断点，变换失败时回退为源图 PNG；删除记录不会删除已保存文件。若要真实生图，请回到 AI 分镜生图并在确认后主动发送。</p>
            {item.task && <p className="field-help">本地任务 ID：<code>{item.task.taskId}</code> · 状态：{playgroundTaskStateLabels[item.task.state]} · 已查询 {item.task.pollCount} 次 · {new Date(item.task.queriedAt).toLocaleString()}</p>}
            {item.assets && item.assets.length > 0 && <ul className="field-help">{item.assets.map((asset) => <li key={asset.kind}>{asset.kind === 'image' ? '图片' : '视频'}：{asset.path}</li>)}</ul>}
            <div className="ai-actions">
              {item.status === 'queued' && <button className="text-button" disabled={props.disabled} onClick={() => cancelLocalLabJob(item.id)}>取消排队</button>}
              {(item.status === 'cancelled' || item.status === 'failed') && <button className="text-button" disabled={props.disabled} onClick={() => retryLocalLabJob(item.id)}>重试</button>}
              <button className="text-button" disabled={props.disabled} onClick={() => queryLocalLabTask(item.id)}>{item.task ? '刷新本地任务状态' : '查询本地任务状态'}</button>
              <button className="text-button" disabled={props.disabled} onClick={() => reuseLocalLabJob(item)}>复用参数</button>
              {['reference', 'style-transfer'].includes(item.mode) && <button className="text-button" disabled={props.disabled} onClick={() => reuseLocalLabJob(item, true)}>继续参考图编辑</button>}
              <button className="text-button" disabled={props.disabled || item.assets?.some((asset) => asset.kind === 'image')} onClick={() => void saveLocalLabAsset(item, 'image')}>保存本地图片</button>
              {item.mode !== 'style-transfer' && <button className="text-button" disabled={props.disabled || item.assets?.some((asset) => asset.kind === 'video')} onClick={() => void saveLocalLabAsset(item, 'video')}>保存本地视频</button>}
              <button className="text-button" disabled={props.disabled} onClick={() => removeLocalLabPreview(item.id)}>移除记录</button>
            </div>
          </article>)}
        </div>}
      </>}
      {view === 'scenes' && <>
      <p className="ai-provider">{configured ? `${settings!.settings.model} · ${settings!.settings.baseUrl} · ${imagePlatform === 'openai_compatible' ? '全能绘图 · OpenAI 兼容' : imagePlatform === 'modao' ? '魔搭（待接入）' : 'RunningHub（待接入）'}` : settings && imagePlatform !== 'openai_compatible' ? '当前图片平台尚未接入请求协议；请在图片模型设置中选择全能绘图 · OpenAI 兼容。' : '尚未配置图片模型；与文本模型独立保存，不会自动复用文本 Key。'}</p>
      <label>生成尺寸<select aria-label="生图尺寸" disabled={props.disabled} value={size} onChange={(event) => setSize(event.target.value as ImageRequest['size'])}>{imageSizes.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      <details><summary>当前分镜实际发送提示词（{effectivePrompt.length}／2000）</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{effectivePrompt}</pre></details>
      {promptProblem && <p className="ai-error" role="alert">{promptProblem}</p>}
      <p className="field-help">批量范围 {stills.length} 镜，缺图 {missing.length} 镜，跳过视频 {props.project.scenes.length - stills.length} 镜。{scene.video && '单镜生成仍可用，采用静图前会确认是否停用视频。'}</p>
      <details className="batch-scene-picker"><summary>勾选分镜批量重画（已选 {selectedScenes.length}）</summary><div className="batch-scene-picker-list">{props.project.scenes.map((item, index) => <label key={item.id}><input type="checkbox" aria-label={`选择批量重画分镜 ${index + 1}`} disabled={props.disabled || Boolean(item.video)} checked={selectedSceneIds.includes(item.id)} onChange={() => setSelectedSceneIds((old) => old.includes(item.id) ? old.filter((id) => id !== item.id) : [...old, item.id])} />分镜 {index + 1}{item.video ? '（视频素材）' : item.imagePath ? '（已有图片）' : '（缺图）'}</label>)}</div><div className="ai-actions"><button className="button small" disabled={props.disabled || !configured || !selectedScenes.length} onClick={() => void generate(selectedScenes)}>生成选中分镜</button><button className="text-button" disabled={props.disabled || !selectedSceneIds.length} onClick={() => setSelectedSceneIds([])}>清空选择</button></div></details>
      <div className="ai-actions"><button className="button" disabled={props.disabled || !configured || !scene.prompt.trim()} onClick={() => void generate([scene])}>生成当前分镜图片</button><button className="button" disabled={props.disabled || !configured || !missing.length} onClick={() => void generate(missing)}>批量生成缺图分镜</button><button className="button" disabled={props.disabled || !configured || !stills.length} onClick={() => void generate(stills)}>重新生成全部分镜图片</button><button className="button" disabled={props.disabled || !scene.imagePath} onClick={continueCurrentImageEdit}>继续参考图编辑</button>{running && <button className="button" onClick={cancel}>取消生图任务</button>}</div>
      <p className="field-help">先编辑右侧绘图提示词。每镜一次请求、串行执行；尺寸需模型支持，导出时再按画布裁切。认证失败、限流或落盘失败停止后续调用，不自动重试；失败项可由你明确点击“重试此镜”再次发送单镜请求。每镜保留最新成功候选，后续失败单独显示，不覆盖成功候选。版本只保存最近 20 个引用；丢弃候选不会删除本机文件，未采用候选不随项目恢复。并发、代理和多 Token 回退暂未接入。</p>
      {running && progress && <div className="image-progress" role="status"><span>{progress.message}</span><progress max={progress.total} value={progress.completed} /></div>}
      {message && <p className="ai-status" role="status">{message}</p>}
      {error && <div className="ai-error" role="alert">{error}</div>}
      <div className="image-candidates">{items.map((item) => {
        const index = props.project.scenes.findIndex((entry) => entry.id === item.sceneId);
        const stale = index < 0 || (item.ok ? !sceneImageMatches(props.project, props.project.scenes[index], item.candidate) : sceneImageInputSafe(props.project, props.project.scenes[index]) !== item.prompt) || (item.ok && item.candidate.size !== undefined && item.candidate.size !== size);
        return <article className="ai-candidate image-candidate" key={`${item.sceneId}-${item.ok ? 'success' : 'error'}`} aria-label={`分镜 ${index < 0 ? '已移除' : index + 1} 图片候选`}>
          <h3>分镜 {index < 0 ? '已移除' : index + 1} · {item.ok ? '图片候选' : '生成失败'}</h3>
          {props.project.scenes[index]?.video && <p className="field-help">此镜正在使用视频，采用静图时将确认是否切换。</p>}
          {item.ok ? <><img src={item.candidate.preview} alt={`分镜 ${index + 1} 生图候选`} /><p className="field-help">{item.prompt} · 尺寸 {item.candidate.size ?? '旧候选未记录'}</p>{stale && <p className="ai-error">提示词、角色／模板版本、尺寸已改变或分镜已删除，不能采用此候选；候选仍保留。</p>}<div className="ai-actions"><button className="button primary" disabled={props.disabled || stale} onClick={() => adopt(item)}>采用此图片</button><button className="button" disabled={props.disabled} onClick={() => setItems((old) => old.filter((entry) => entry !== item))}>丢弃此候选</button></div></> : <><p className="ai-error">{item.error.message}</p><button className="button small" disabled={props.disabled || !configured || index < 0} onClick={() => retry(item)}>重试此镜</button></>}
        </article>;
      })}</div>
      <ImageVersionList key={scene.id} scene={scene} previews={props.previews} disabled={props.disabled} onRestore={restore} />
      </>}
    </div>
  </section>;
}

function sceneImageInputSafe(project: Project, scene: Scene): string | null {
  try { return sceneImageInput(project, scene).prompt; } catch { return null; }
}
