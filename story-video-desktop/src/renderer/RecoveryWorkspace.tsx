import { useState } from 'react';
import type { DraftSummary, RecoveryOverview, RecoveryTask } from '../shared/recovery';
import type { Project } from '../shared/project';
import ArtifactRelink from './ArtifactRelink';
import VideoPlayer from './VideoPlayer';
import { exportRecoveryMessage } from '../shared/recovery';
import type { ResourceSummary } from '../shared/resources';
import type { ImageRequest } from '../shared/images';
import type { LocalDiagnosticSnapshot } from '../shared/local-diagnostics';

const names: Record<RecoveryTask['kind'], string> = { test: '连接测试', manuscript: '稿件对话', rewrite: '文案改写', review: '文案审核', storyboard: 'AI 分镜', image: '生图', speech: '配音', mp4: 'MP4 导出', srt: 'SRT 导出', ass: 'ASS 导出' };
const states: Record<RecoveryTask['state'], string> = { running: '执行中／状态待确认', done: '已完成', partial: '部分完成', cancelled: '已取消', failed: '失败', interrupted: '异常中断' };
const phases: Record<RecoveryTask['phase'], string> = { requesting: '提交请求', downloading: '下载图片', validating: '检查内容', rendering: '渲染分镜', assembling: '合成音轨与视频', writing: '写入文件', finished: '结束', interrupted: '识别异常中断' };
const eventNames = { started: '任务建立', phase: '阶段变更', item: '处理结果', finished: '任务结束', interrupted: '启动恢复' };
export default function RecoveryWorkspace({ overview, status, error, disabled, onRefresh, onRestore, onDiscard, project, workspaceId, onBusyChange, onLink, onRepair }: {
  overview: RecoveryOverview; status: string; error: string; disabled: boolean;
  onRefresh: () => Promise<void>; onRestore: (draft: DraftSummary) => Promise<void>; onDiscard: (draft: DraftSummary) => Promise<void>;
  project: Project; workspaceId: string; onBusyChange(value: boolean): void;
  onLink(taskId: string, artifactId: string, sceneId: string, cacheSize?: ImageRequest['size']): Promise<void>;
  onRepair(): void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const [taskChecks, setTaskChecks] = useState<Record<string, string>>({});
  const [taskQuery, setTaskQuery] = useState('');
  const [taskState, setTaskState] = useState<'all' | RecoveryTask['state']>('all');
  const [diagnosticStatus, setDiagnosticStatus] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [resources, setResources] = useState<ResourceSummary | null>(null);
  const [diagnostics, setDiagnostics] = useState<LocalDiagnosticSnapshot | null>(null);
  async function checkTaskArtifacts(task: RecoveryTask) {
    if (checking || disabled) return;
    setChecking(true); setTaskChecks((old) => ({ ...old, [task.id]: '' }));
    try {
      if (!task.artifacts.length) { setTaskChecks((old) => ({ ...old, [task.id]: '本任务没有登记产物，不能据此续跑。' })); return; }
      let valid = 0; let invalid = 0;
      for (const artifact of task.artifacts) {
        const result = await window.desktop!.checkArtifact(task.id, artifact.id);
        if (result.valid) valid += 1; else invalid += 1;
        setChecks((old) => ({ ...old, [artifact.id]: result.message }));
      }
      setTaskChecks((old) => ({ ...old, [task.id]: invalid ? `已核验 ${task.artifacts.length} 个产物：${valid} 个可读，${invalid} 个缺失、改变或格式无效；不会自动续跑。` : `已核验 ${valid} 个产物：文件、SHA-256 和已支持格式检查通过；不会自动续跑。` }));
    } catch { setTaskChecks((old) => ({ ...old, [task.id]: '批量核验中断；已保留原记录，未复用或重发。' })); }
    finally { setChecking(false); }
  }
  const normalizedTaskQuery = taskQuery.trim().toLocaleLowerCase();
  const visibleTasks = overview.tasks.filter((task) => {
    if (taskState !== 'all' && task.state !== taskState) return false;
    if (!normalizedTaskQuery) return true;
    return `${names[task.kind]} ${states[task.state]} ${phases[task.phase]} ${task.id} ${task.workspaceId ?? ''}`.toLocaleLowerCase().includes(normalizedTaskQuery);
  });
  async function runLocalDiagnostics() {
    if (checking || disabled || !window.desktop?.getDiagnosticChecks) return;
    setChecking(true); setDiagnosticStatus('');
    try { setDiagnostics(await window.desktop.getDiagnosticChecks()); setDiagnosticStatus('本地诊断完成；未探测凭据、服务端、账户或 sidecar。'); }
    catch { setDiagnosticStatus('本地诊断失败；原记录和项目文件保持。'); }
    finally { setChecking(false); }
  }
  async function cleanupDismissedDrafts() {
    if (checking || disabled || !window.desktop?.cleanupDismissedDrafts) return;
    setChecking(true); setDiagnosticStatus('');
    try {
      const result = await window.desktop.cleanupDismissedDrafts();
      setDiagnosticStatus(`已清理 ${result.removedDrafts} 个已放弃自动草稿索引；任务记录、项目、素材、成片和产物文件保持。`);
      setDiagnostics(await window.desktop.getDiagnosticChecks()); await onRefresh();
    } catch { setDiagnosticStatus('清理失败；原记录和磁盘产物保持。'); }
    finally { setChecking(false); }
  }
  return <section className="panel ai-workspace recovery-workspace" aria-label="自动保存与恢复">
    <div className="panel-heading"><h2>自动保存与恢复</h2><div className="ai-actions"><button className="text-button" disabled={disabled || checking || !window.desktop?.exportDiagnostics} onClick={() => {
      setChecking(true); setDiagnosticStatus('');
      void window.desktop?.exportDiagnostics().then((file) => setDiagnosticStatus(file ? `诊断报告已保存：${file}` : '已取消导出诊断报告。')).catch(() => setDiagnosticStatus('诊断报告导出失败，请检查目标位置和磁盘空间。')).finally(() => setChecking(false));
    }}>导出诊断报告</button><button className="text-button" disabled={disabled || checking} onClick={() => void onRefresh()}>刷新恢复记录</button></div></div>
    <div className="ai-workspace-content"><p className="ai-status" role="status">{status}</p>
      <p className="field-help">编辑后约 0.6 秒保存独立草稿，不覆盖手动项目文件。强制退出可能丢失尚未写入的最后编辑；只恢复本地数据，不自动联网、不自动采用候选，也不是断点续渲染。</p>
      <p className="field-help">诊断报告仅含版本、平台、任务身份、阶段、计数及产物哈希，不包含项目正文、素材路径、服务配置或密钥。保存后由你决定是否分享。</p>
      {diagnosticStatus && <p className="ai-status" role="status">{diagnosticStatus}</p>}
      <button className="button small" disabled={disabled || checking || !window.desktop?.resourceSummary} onClick={() => {
        setChecking(true); setDiagnosticStatus('');
        void window.desktop?.resourceSummary().then(setResources).catch(() => setDiagnosticStatus('资源信息读取失败。')).finally(() => setChecking(false));
      }}>检查本机资源</button>
      {resources && <p role="status" aria-label="本机资源">应用数据磁盘可用 {resources.freeDiskMiB} MiB；系统空闲内存 {resources.freeMemoryMiB} MiB；主进程内存 {resources.processMemoryMiB} MiB；可用逻辑处理器 {resources.cpuCount}。导出会另行检查目标磁盘，数值为检查时快照。</p>}
      <div className="ai-actions"><button className="button small" disabled={disabled || checking || !window.desktop?.getDiagnosticChecks} onClick={() => void runLocalDiagnostics()}>运行本地诊断</button>{diagnostics?.cleanup.dismissedDrafts ? <button className="text-button" disabled={disabled || checking || !window.desktop?.cleanupDismissedDrafts} onClick={() => { if (window.confirm(`清理 ${diagnostics.cleanup.dismissedDrafts} 个已放弃自动草稿索引？不会删除任务记录、项目、素材、成片或产物文件。`)) void cleanupDismissedDrafts(); }}>清理已放弃草稿索引</button> : null}</div>
      {diagnostics && <div className="ai-candidate" aria-label="本地诊断结果"><strong>本地诊断结果</strong>{diagnostics.checks.map((check) => <p className="field-help" key={check.id}>{check.status === 'pass' ? '通过' : check.status === 'warn' ? '警告' : '未探测'} · {check.detail}</p>)}<p className="field-help">可清理已放弃自动草稿索引 {diagnostics.cleanup.dismissedDrafts} 个；保留任务记录 {diagnostics.cleanup.taskRecordsKept} 个及所有磁盘产物。</p></div>}
      {error && <p className="ai-error" role="alert">{error}</p>}
      {overview.warnings.map((warning) => <p className="ai-error" role="alert" key={warning}>{warning}</p>)}
      {overview.drafts.length > 0 && <div className="recovery-drafts"><h3>发现可恢复草稿</h3>{overview.drafts.map((draft) => <article className="ai-candidate" key={draft.id} aria-label={`草稿 ${draft.title}`}>
        <strong>{draft.title}</strong><p className="field-help">{new Date(draft.updatedAt).toLocaleString()} · {draft.sceneCount} 镜 · 版本 {draft.revision}</p>
        {selected === draft.id && <div><p className="field-help">原手动文件：{draft.sourceFilePath ?? '尚未保存为项目文件'}</p><pre>{draft.excerpt || '无全文文案；恢复后可查看分镜及字幕。'}</pre></div>}
        {draft.repair && <p className="ai-error">{draft.repair.count} 个会话损坏。恢复为新草稿时只跳过这些会话，保留原文件和其他对话。</p>}
        <div className="ai-actions">
          <button className="button small" disabled={disabled} onClick={() => setSelected(selected === draft.id ? null : draft.id)}>查看草稿摘要</button>
          <button className="button small" disabled={disabled} onClick={() => {
            if (!draft.repair || window.confirm('跳过损坏的对话并恢复为新草稿？原文件和一份损坏副本将保留。')) void onRestore(draft);
          }}>{draft.repair ? '恢复为新草稿' : '恢复此草稿'}</button>
          {!draft.repair && <button className="text-button" disabled={disabled} onClick={() => { if (window.confirm('放弃此自动草稿？不会删除手动项目或素材文件。')) void onDiscard(draft); }}>放弃此草稿</button>}
        </div>
      </article>)}</div>}
      <details className="recovery-tasks"><summary>任务记录（显示 {visibleTasks.length}/{overview.tasks.length} 条）</summary>
        <p className="field-help">中断仅表示本地状态，不能据此判断服务端是否计费。已完成文件按大小和 SHA-256 核验；图片／WAV 额外检查格式，MP4 不完整解码。图片／有原稿元数据的配音可预览、选择目标并确认关联；旧配音不能安全关联。文本结果为 JSON。不会自动回填或重发。</p>
        <div className="form-row"><label>搜索任务<input aria-label="搜索任务记录" type="search" maxLength={200} value={taskQuery} onChange={(event) => setTaskQuery(event.target.value)} placeholder="名称、状态、任务或工作区 ID" /></label><label>任务状态<select aria-label="任务状态筛选" value={taskState} onChange={(event) => setTaskState(event.target.value as typeof taskState)}><option value="all">全部状态</option>{(Object.keys(states) as RecoveryTask['state'][]).map((state) => <option key={state} value={state}>{states[state]}</option>)}</select></label></div>
        {visibleTasks.length === 0 && <p className="field-help">没有匹配的任务记录；原记录保持不变。</p>}
        {visibleTasks.map((task) => <article className="ai-candidate" key={task.id} aria-label={`任务 ${task.kind}`}>
          <h3>{names[task.kind]} · {states[task.state]}</h3><p className="field-help">{new Date(task.createdAt).toLocaleString()} · 成功 {task.succeeded}，失败 {task.failed}，未登记／未处理 {task.total - task.processed}<br />工作区：{task.workspaceId ?? '未关联项目（如连接测试）'}<br />任务：{task.id}</p><button className="button small" disabled={disabled || checking || !window.desktop?.checkArtifact} onClick={() => void checkTaskArtifacts(task)}>核验本任务产物</button>{taskChecks[task.id] && <p className="ai-status" role="status">{taskChecks[task.id]}</p>}
          {task.requestId && <p className="field-help">调用确认：{task.requestId}</p>}
          {task.parameters && <p className="field-help">已登记生成参数指纹；不是账号身份、供应商去重或费用保证。短文改写／分镜／审核可到「AI 文案与分镜」的「恢复历史文本候选」核对并预览，再明确采用。</p>}
          {task.usage && <p className="field-help">已记录用量：{task.usage.promptTokens !== undefined && `输入 ${task.usage.promptTokens} Token；`}{task.usage.completionTokens !== undefined && `输出 ${task.usage.completionTokens} Token；`}{task.usage.totalTokens !== undefined && `合计 ${task.usage.totalTokens} Token；`}{task.usage.generatedImages !== undefined && `本地成功图片 ${task.usage.generatedImages} 张；`}{task.usage.speechSeconds !== undefined && `本地成功音频 ${task.usage.speechSeconds.toFixed(3)} 秒；`}费用未知。Token 来自服务响应；本地成功数不包括服务端可能已计费的失败或取消。</p>}
          <details><summary>事件记录（{task.events?.length ?? 0} 条）</summary>{task.events?.length ? <ol>{task.events.map((entry) => <li className="field-help" key={entry.sequence}>{new Date(entry.at).toLocaleString()} · {eventNames[entry.type]} · {phases[entry.phase]} · 已处理 {entry.processed}／{task.total}，成功 {entry.succeeded}，失败 {entry.failed}</li>)}</ol> : <p className="field-help">旧任务没有事件时间线，保留原记录，不补造历史事件。</p>}</details>
          {task.kind === 'mp4' && <><p className="field-help">{exportRecoveryMessage(task, project, workspaceId)}</p>{task.workspaceId === workspaceId && <button className="button small" disabled={disabled || checking} onClick={onRepair}>定位当前项目待修复／重审步骤</button>}</>}
          {task.artifacts.map((artifact) => <div className="recovery-artifact" key={artifact.id}><p className="field-help">{artifact.kind}{artifact.sceneId ? ` · 分镜 ${artifact.sceneId}` : ''}<br />{artifact.path}</p>
            <button className="button small" disabled={disabled || checking} onClick={() => {
              setChecking(true);
              void window.desktop?.checkArtifact(task.id, artifact.id).then((result) => setChecks((old) => ({ ...old, [artifact.id]: result.message }))).catch(() => setChecks((old) => ({ ...old, [artifact.id]: '记录读取失败，未复用或重发。' }))).finally(() => setChecking(false));
            }}>核验文件</button>{checks[artifact.id] && <p className="ai-status" role="status">{checks[artifact.id]}</p>}
            <ArtifactRelink task={task} artifact={artifact} project={project} workspaceId={workspaceId} disabled={disabled || checking} onBusyChange={onBusyChange} onLink={onLink} />
            {artifact.kind === 'mp4' && <><button className="button small" disabled={disabled || checking || !window.desktop?.previewVideo} onClick={() => setPlaying(playing === artifact.id ? null : artifact.id)}>{playing === artifact.id ? '关闭成片预览' : '播放此成片'}</button>{playing === artifact.id && <VideoPlayer taskId={task.id} artifactId={artifact.id} stale />}</>}
          </div>)}
        </article>)}
      </details>
    </div>
  </section>;
}
