import { useRef, useState } from 'react';
import type { Scene } from '../shared/project';

export default function SentenceEditor({ scenes, disabled, onApply }: {
  scenes: Scene[]; disabled: boolean; onApply(scenes: Scene[]): void;
}) {
  const [draft, setDraft] = useState<{ original: string; rows: Scene[] }>();
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  if (!draft) return <button className="button small" disabled={disabled} onClick={() => setDraft({ original: JSON.stringify(scenes), rows: scenes })}>逐句编辑</button>;
  const { rows } = draft;
  const stale = draft.original !== JSON.stringify(scenes);
  const valid = rows.filter(row => row.text.trim());
  const removed = scenes.filter(scene => !valid.some(row => row.id === scene.id)).length;
  const changed = JSON.stringify(rows) !== draft.original;
  const full = rows.length >= 100;
  function insert(index: number, cursor?: number) {
    if (full) return;
    const current = rows[index];
    const speaker = cursor === undefined && current.speaker ? (current.speaker === 'host' ? 'guest' : 'host') : current.speaker;
    const row: Scene = { id: crypto.randomUUID(), text: cursor === undefined ? '' : current.text.slice(cursor),
      speaker, duration: 5, motion: current.motion, imagePath: null, prompt: '', description: '' };
    const next = [...rows];
    if (cursor !== undefined) next[index] = { ...current, text: current.text.slice(0, cursor) };
    next.splice(index + 1, 0, row);
    setDraft({ original: draft!.original, rows: next });
    requestAnimationFrame(() => {
      const input = fields.current.get(row.id);
      input?.focus(); input?.setSelectionRange(0, 0);
    });
  }
  return <fieldset className="sentence-editor" aria-label="逐句编辑" disabled={disabled}>
    <legend>逐句编辑 · {rows.length} / 100</legend>
    <p className="field-help">回车从光标拆句，Shift + 回车在句内换行。确认时忽略空句，协作编号从 1 重排。新镜头不带素材，请重新导出协作文件。</p>
    <div className="sentence-rows">{rows.map((row, index) => <div key={row.id} className="sentence-row">
      <span>{index + 1}{row.speaker && (row.speaker === 'host' ? ' 主持' : ' 嘉宾')}<br />{row.text.length} 字</span>
      <textarea aria-label={`分句 ${index + 1}`} maxLength={180} rows={2} value={row.text}
        ref={node => { if (node) fields.current.set(row.id, node); else fields.current.delete(row.id); }}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault(); insert(index, event.currentTarget.selectionStart);
        }} onChange={event => {
          const next = [...rows]; next[index] = { ...row, text: event.target.value }; setDraft({ ...draft, rows: next });
        }} />
      <button className="text-button" disabled={full} aria-label={`在第 ${index + 1} 句下方插入`} onClick={() => insert(index)}>插入</button>
      <button className="text-button" disabled={rows.length === 1} aria-label={`删除第 ${index + 1} 句`}
        onClick={() => setDraft({ ...draft, rows: rows.filter(item => item !== row) })}>删除</button>
    </div>)}</div>
    {stale && <p role="alert" className="ai-error">分镜已在别处改变，请取消后重新编辑。</p>}
    {full && <p className="field-help">已达 100 镜，删除一条后才能拆句或插入。</p>}
    <div className="ai-actions">
      <button className="button small" disabled={full} onClick={() => insert(rows.length - 1)}>末尾新增</button>
      <button className="button small primary" disabled={stale || !changed || !valid.length} onClick={() => {
        if (!window.confirm(`采用 ${valid.length} 条分句并重新编号？删除或清空的 ${removed} 个原镜头会移除素材关联，磁盘文件保留。请核对配音、字幕和审核。可撤销最近一次替换。`)) return;
        onApply(valid.map((row, index) => ({ ...row, collaborationId: index + 1 }))); setDraft(undefined);
      }}>采用分句</button>
      <button className="text-button" onClick={() => setDraft(undefined)}>取消逐句编辑</button>
    </div>
  </fieldset>;
}
