import { useState } from 'react';
import type { Project, Scene } from '../shared/project';
import { numberScenes, parseScenePlanText, previewScenePrompts, sentenceFile, type ScenePlanFile } from '../shared/scene-plan';

export default function PromptReview({ project, disabled, onBusyChange, onApply, onPending }: {
  project: Project; disabled: boolean; onBusyChange(value: boolean): void;
  onApply(scenes: Scene[]): void; onPending(value: boolean): void;
}) {
  const [draft, setDraft] = useState<{ original: string; prompts: string[] }>();
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const scenes = numberScenes(project.scenes);
  const snapshot = JSON.stringify(scenes.map(({ id, collaborationId, text, prompt }) => [id, collaborationId, text, prompt]));
  const stale = !!draft && draft.original !== snapshot;
  const prompts = draft?.prompts ?? scenes.map(scene => scene.prompt);
  const changed = prompts.filter((value, index) => value !== scenes[index]?.prompt).length;
  const rows = scenes.map((scene, index) => ({ ...scene, prompt: prompts[index] }));
  function stage(values: string[]) {
    setDraft({ original: snapshot, prompts: values });
    onPending(values.some((value, index) => value !== scenes[index].prompt));
  }
  function discard() {
    setDraft(undefined); onPending(false); setInput(''); setNotice(''); setError('');
  }
  function read(file: ScenePlanFile) {
    if (!Array.isArray(file)) throw new Error('审核时请使用分句／提示词数组。映序格式可在分镜 JSON 协作中导入。');
    const preview = previewScenePrompts(scenes, file);
    if (!preview.canOverwrite) throw new Error('请保持分句数量和编号不变，审核时只能改提示词。');
    if (changed && !window.confirm('用导入的提示词覆盖尚未采用的编辑？')) return;
    stage(preview.rows.map(row => row.prompt));
    const ignored = preview.rows.filter(row => row.textMismatch).length;
    setNotice(`已预览 ${file.length} 镜，忽略 ${ignored} 处文案差异。请核对后采用。`);
    setInput(''); setError('');
  }
  async function exchange(mode: 'import' | 'export') {
    const api = window.desktop;
    if (!api) return;
    onBusyChange(true); setError('');
    try {
      if (mode === 'import') {
        const file = await api.importScenePlan();
        if (file) read(file);
      } else if (await api.exportScenePlan(sentenceFile(rows), project.title)) setNotice('已导出本页提示词，修改后请保留编号。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '提示词文件操作失败。'); }
    finally { onBusyChange(false); }
  }
  return <details className="production-review">
    <summary>逐镜核对并编辑提示词{changed > 0 && !stale ? ` · ${changed} 镜待采用` : ''}</summary>
    <p className="field-help">按分句编号匹配。导入只改提示词，文案与素材保留。采用后再勾选分镜审核。</p>
    <fieldset disabled={disabled || stale}>
      <div className="ai-actions">
        <button className="button small" disabled={!window.desktop} onClick={() => void exchange('export')}>导出提示词</button>
        <button className="button small" disabled={!window.desktop} onClick={() => void exchange('import')}>导入提示词</button>
      </div>
      <details><summary>粘贴分句数组</summary>
        <textarea aria-label="审核提示词 JSON" rows={3} value={input} onChange={event => { setInput(event.target.value); setError(''); }} />
        <button className="button small" disabled={!input.trim()} onClick={() => {
          try { read(parseScenePlanText(input)); } catch (cause) { setError(cause instanceof Error ? cause.message : '请核对提示词。'); }
        }}>预览导入提示词</button>
      </details>
      {notice && <p role="status">{notice}</p>}
      {error && <p className="ai-error" role="alert">{error}</p>}
      <div className="sentence-rows">{!stale && rows.map((scene, index) => <label key={scene.id}>
        编号 {scene.collaborationId} · {scene.text || '空分镜'}
        <textarea aria-label={`审核第 ${index + 1} 镜提示词`} rows={2} maxLength={2000} value={scene.prompt} onChange={event => {
          const next = [...prompts]; next[index] = event.target.value; stage(next);
        }} />
      </label>)}</div>
      <button className="button small primary" disabled={!changed || !!input.trim()} onClick={() => {
        const cleared = rows.filter((scene, i) => !scene.prompt.trim() && scenes[i].prompt.trim()).length;
        if (cleared && !window.confirm(`将清空 ${cleared} 镜提示词，是否继续？`)) return;
        onApply(rows); discard(); setNotice(`已采用 ${changed} 镜提示词，请核对后审核。`);
      }}>采用提示词修改</button>
    </fieldset>
    {stale && <p role="alert">分镜已改变，请丢弃旧预览后重试。</p>}
    {(draft || input) && <button className="text-button" disabled={disabled} onClick={discard}>丢弃提示词预览</button>}
  </details>;
}
