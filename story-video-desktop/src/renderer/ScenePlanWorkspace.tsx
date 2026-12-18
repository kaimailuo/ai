import { useState } from 'react';
import SentenceEditor from './SentenceEditor';
import type { Project, Scene } from '../shared/project';
import { parseScenePlanText, scenePlanDraft, scenePlanFromProject, previewScenePrompts, scenePlanScript, scenesFromPlan, overwriteScenePrompts, displayPlan, mergeSentences, sentenceFile, type ScenePlanFile } from '../shared/scene-plan';

export default function ScenePlanWorkspace({ project, disabled, onBusyChange, onReplace, onMerge, onPrompts }: {
  project: Project;
  disabled: boolean;
  onBusyChange(value: boolean): void;
  onReplace(scenes: Scene[], script: string): void;
  onMerge(scenes: Scene[]): void;
  onPrompts(scenes: Scene[]): void;
}) {
  const [edited, setEdited] = useState<string | null>(null);
  const raw = edited ?? JSON.stringify(scenePlanDraft(project), null, 2);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [file, setIncoming] = useState<ScenePlanFile | null>(null);
  const incoming = file && displayPlan(file);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [validatedAgainst, setValidatedAgainst] = useState<string | null>(null);

  const fingerprint = () => JSON.stringify([project.title, project.script, project.scenes]);
  const incomingStale = incoming !== null && validatedAgainst !== fingerprint();

  function validate(value: string) {
    const plan = parseScenePlanText(value);
    const { rows } = previewScenePrompts(project.scenes, plan);
    setSelected(new Set(rows.filter(row => row.changed && !row.idMismatch).map(row => row.scene.id)));
    setIncoming(plan); setEdited(JSON.stringify(plan, null, 2)); setValidatedAgainst(fingerprint()); setError('');
    const { scenes } = displayPlan(plan);
    setNotice(`已通过格式校验：${scenes.length} 个分镜，${scenes.filter(scene => scene.prompt?.trim()).length} 个绘图提示词。`);

  }
  function action(run: () => void) {
    setError('');
    try { run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '分镜协作操作失败。'); }
  }
  async function native(run: () => Promise<void>) {
    setError(''); onBusyChange(true);
    try { await run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '文件操作失败。'); }
    finally { onBusyChange(false); }
  }
  function importNative() {
    void native(async () => {
      if (!window.desktop?.importScenePlan) throw new Error('请启动包含分镜协作功能的新桌面入口。');
      const plan = await window.desktop.importScenePlan();
      if (plan) validate(JSON.stringify(plan));
    });
  }
  function exportCurrent(asArray = false) {
    void native(async () => {
      if (!window.desktop?.exportScenePlan) throw new Error('请启动包含分镜协作功能的新桌面入口。');
      const file = await window.desktop.exportScenePlan(asArray ? sentenceFile(project.scenes) : scenePlanFromProject(project), project.title);
      if (file) setNotice(`已导出 ${project.scenes.length} 个分镜的协作 JSON：${file.split(/[\\/]/u).pop()}`);
    });
  }
  function applyReplace() {
    action(() => {
      if (!incoming || !file) throw new Error('请先校验或导入分镜协作 JSON。');
      if (incomingStale) throw new Error('当前项目在协作内容校验后发生变化，请重新校验 JSON 后再采用。');
      if (!window.confirm(`将替换当前 ${project.scenes.length} 个分镜为 ${incoming.scenes.length} 个分镜，并同步视频文案。当前分镜的图片、配音和字幕关联将被清理，原审核过期。磁盘文件保留，可撤销最近一次替换。是否继续？`)) return;
      onReplace(scenesFromPlan(file), scenePlanScript(incoming));
      setNotice(`已替换为 ${incoming.scenes.length} 个协作分镜；当前文案已同步，请保存项目并重新核对。`); setIncoming(null); setEdited(null); setValidatedAgainst(null);
    });
  }
  function applyMerge() {
    action(() => {
      if (!Array.isArray(file) || !preview?.canOverwrite || incomingStale) return;
      if (!window.confirm(`按编号更新全部 ${file.length} 镜的分句和提示词？保留视频文案、图片、配音和字幕关联。请重新核对素材和审核。`)) return;
      onMerge(mergeSentences(project.scenes, file));
      setNotice('分句和提示词已更新，可撤销最近一次分镜替换。');
      setIncoming(null); setEdited(null); setValidatedAgainst(null);
    });
  }
  function applyPrompts() {
    action(() => {
      if (!incoming || !file) throw new Error('请先校验或导入分镜协作 JSON。');
      if (incomingStale) throw new Error('当前项目在协作内容校验后发生变化，请重新校验 JSON 后再采用。');
      if (!preview?.canOverwrite || !changes.length) return;
      if (mismatchCount || cleared || conflictingIds) {
        const match = preview.mode === 'id' ? '分镜编号' : '当前顺序';
        const warning = [conflictingIds && ('编号不同 ' + conflictingIds + ' 镜'), mismatchCount && ('文字不同 ' + mismatchCount + ' 镜'), cleared && ('将清空提示词 ' + cleared + ' 镜')].filter(Boolean);
        if (!window.confirm(warning.join('，') + '。是否按' + match + '覆盖 ' + changes.length + ' 镜提示词？')) return;
      }
      onPrompts(overwriteScenePrompts(project.scenes, file, selected));
      setNotice(`已覆盖 ${changes.length} 个分镜的绘图提示词；其他编辑保持，请保存项目。`); setIncoming(null); setEdited(null); setValidatedAgainst(null);
    });
  }
  const preview = file && previewScenePrompts(project.scenes, file);
  const showReplace = !Array.isArray(file) || !preview?.canOverwrite;
  const available = preview?.rows.filter(row => row.changed) ?? [];
  const changes = available.filter(row => selected.has(row.scene.id));
  const conflictingIds = changes.filter(row => row.idMismatch).length;
  const cleared = changes.filter(row => !row.prompt.trim()).length;
  const mismatchCount = changes.filter(row => row.textMismatch).length;
  return <section className="panel ai-workspace" aria-label="分镜 JSON 协作"><div className="panel-heading"><h2>分镜 JSON 协作</h2></div><div className="ai-workspace-content">
    <p className="field-help">用于和外部编剧或提示词工具交换分句、画面描述、绘图提示词、时长和运镜。导入先校验并预览；替换分句会生成新分镜身份并清理本地媒体关联，只覆盖提示词会保留当前素材。双方保留同一组分镜编号时，覆盖会按编号匹配，文件重排也不会错配；映序格式编号不一致时可按顺序处理。分句／提示词数组按数字 id 匹配，编号不同只能整体替换。</p>
    <SentenceEditor scenes={project.scenes} disabled={disabled} onApply={onMerge} />
    <div className="ai-actions"><button className="button small" disabled={disabled} onClick={importNative}>导入分镜 JSON</button><button className="button small" disabled={disabled} onClick={() => exportCurrent()}>导出当前分镜 JSON</button>
      <button className="button small" disabled={disabled} onClick={() => exportCurrent(true)}>导出分句／提示词 JSON</button></div>
    <p className="field-help">分句数组仅导出 id、cap 和 desc_prompt。可导出空提示词供补写，导入前请填完整并另存新文件。</p>
    <label>粘贴或编辑协作 JSON<textarea aria-label="分镜协作 JSON" rows={8} disabled={disabled} value={raw} onChange={(event) => { setEdited(event.target.value); setIncoming(null); setNotice(''); setError(''); }} /></label>
    <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => action(() => { validate(raw); })}>校验并预览</button>{incoming && <>
      {showReplace ? <button className="button primary small" disabled={disabled || incomingStale} onClick={applyReplace}>替换分句并清理媒体</button>
        : <button className="button primary small" disabled={disabled || incomingStale} onClick={applyMerge}>按编号更新分句和提示词</button>}<button className="button small" disabled={disabled || incomingStale || !preview?.canOverwrite || !changes.length} onClick={applyPrompts}>只覆盖提示词</button></>}</div>
    {incoming && preview && <div className="ai-candidate">
      <h3>待采用协作内容</h3>
      <p>{incoming.title} · {incoming.scenes.length} 个分镜</p>
      {showReplace && <details>
        <summary>按文件顺序预览替换结果</summary>
        <div className="scene-plan-comparison">
          <strong>同步后的视频文案</strong>
          <p style={{ whiteSpace: 'pre-wrap' }}>{scenePlanScript(incoming) || '将清空文案'}</p>
          <ol>{incoming.scenes.map((item, index) => <li key={index}>
            <strong>{item.text || '空分镜'}</strong> · {item.duration} 秒 · {item.motion === 'zoom' ? '缓慢推进' : '静态画面'}
            {item.speaker && <span> · {item.speaker === 'host' ? '主持人' : '嘉宾'}</span>}
            {item.description && <p>画面描述 · {item.description}</p>}
            <p>绘图提示词 · {item.prompt || '空'}</p>
          </li>)}</ol>
        </div>
      </details>}
      {!showReplace && <p>按编号更新会采用全部分句和提示词，保留视频文案及素材关联。只覆盖提示词会忽略分句变动。</p>}
      {preview.canOverwrite ? <>
        <p>{preview.mode === 'id' ? '分镜编号一致，覆盖提示词时将按编号匹配。' : '按当前顺序匹配。'}
          提示词变更 {available.length} 镜，已选 {changes.length} 镜，其中清空 {cleared} 镜。选中文字差异 {mismatchCount} 镜。</p>
        {available.some(row => row.idMismatch) && <p className="ai-error">部分编号与当前顺序不符，已默认取消勾选对应变更。请逐镜核对，勾选后会按顺序覆盖。</p>}
        {!!available.length && <div className="ai-actions">
          <button className="text-button" disabled={disabled || incomingStale || changes.length === available.length} onClick={() => setSelected(new Set(available.map(row => row.scene.id)))}>全选提示词变更</button>
          <button className="text-button" disabled={disabled || incomingStale || !changes.length} onClick={() => setSelected(new Set())}>取消全选</button>
          <span className="field-help">勾选仅影响「只覆盖提示词」。</span>
        </div>}
        <details open={!showReplace || (available.length > 0 && available.length <= 5)}>
          <summary>逐镜核对提示词</summary>
          <ol className="scene-plan-comparison">{preview.rows.map(({ scene, index, item, prompt, textMismatch, changed, idMismatch }) =>
            <li key={scene.id}>
              {changed && <label><input aria-label={`采用分镜 ${index + 1} 的提示词`} type="checkbox" disabled={disabled || incomingStale} checked={selected.has(scene.id)} onChange={event => {
                const next = new Set(selected);
                if (event.target.checked) next.add(scene.id); else next.delete(scene.id);
                setSelected(next);
              }} />采用此提示词</label>}
              {Array.isArray(file) && <span>编号 {item?.id} · </span>}<strong>{scene.text || '空分镜'}</strong>
              {idMismatch && <p className="ai-error">编号不符 · 文件 {item?.id ?? '未提供'} → 当前 {scene.id}</p>}
              {textMismatch && <p>导入文字 · {item?.text || '空分镜'}</p>}
              {changed ? <><p>原提示词 · {scene.prompt || '空'}</p><p>新提示词 · {prompt.trim() ? prompt : '将清空'}</p></>
                : <p>{item?.prompt === undefined ? '未提供提示词，保留原值' : '提示词相同'}</p>}
            </li>)}</ol>
        </details>
      </> : <p>当前有 {project.scenes.length} 镜，{preview.sameCount ? '编号不同' : '镜数不同'}，只能替换分句。</p>}
      {incomingStale && <p className="ai-error" role="alert">当前项目在校验后已改变，请重新校验。</p>}
      {showReplace && <p className="field-help">替换分句将同步文案、移除现有分镜的媒体和字幕关联，并使原审核过期。原文件保留。</p>}
      <button className="button" disabled={disabled} onClick={() => {
        setIncoming(null); setValidatedAgainst(null); setEdited(null); setNotice('已丢弃待采用协作内容，当前项目未改变。');
      }}>丢弃导入内容</button>
    </div>}
    {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
  </div></section>;
}
