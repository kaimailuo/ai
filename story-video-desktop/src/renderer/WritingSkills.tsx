import { useState } from 'react';
import { builtinSkills, manuscriptSkillsSchema, type WritingSkill } from '../shared/manuscript-skills';

export function WritingSkills({ skills, selected, onSelect, onChange }: {
  skills: WritingSkill[]; selected?: WritingSkill; onSelect(id: string): void; onChange(skills: WritingSkill[]): void;
}) {
  const [draft, setDraft] = useState<WritingSkill>();
  const [error, setError] = useState('');
  const full = skills.length >= 20;
  const custom = selected && skills.some(row => row.id === selected.id);
  function edit(value?: WritingSkill) { setDraft(value); setError(''); }
  function save() {
    if (!draft) return;
    const title = draft.title.trim();
    if ([...builtinSkills, ...skills].some(row => row.id !== draft.id && row.title === title)) {
      setError('技能名称已使用，请换一个名称。'); return;
    }
    const checked = manuscriptSkillsSchema.safeParse(skills.some(row => row.id === draft.id)
      ? skills.map(row => row.id === draft.id ? draft : row) : [...skills, draft]);
    if (!checked.success) { setError('请核对名称和正文，每个项目最多 20 个自定义技能。'); return; }
    onChange(checked.data); onSelect(draft.id); edit();
  }
  return <div>
    <label>写作技能<select aria-label="写作技能" value={selected?.id ?? ''} disabled={!!draft} onChange={event => onSelect(event.target.value)}>
      <option value="">不使用技能</option>
      {builtinSkills.map(row => <option key={row.id} value={row.id}>内置 · {row.title}</option>)}
      {skills.map(row => <option key={row.id} value={row.id}>自定义 · {row.title}</option>)}
    </select></label>
    <details><summary>管理写作技能 · {skills.length} / 20</summary>
      {draft ? <>
        <label>技能名称<input aria-label="技能名称" value={draft.title} maxLength={60} onChange={event => edit({ ...draft, title: event.target.value })} /></label>
        <label>技能 Markdown<textarea aria-label="技能 Markdown" value={draft.markdown} maxLength={8000} rows={5} onChange={event => edit({ ...draft, markdown: event.target.value })} /></label>
        <p className="field-help">保存后选用此技能。切换稿件会丢弃未保存的内容。</p>
        <div className="ai-actions"><button className="button small" disabled={!draft.title.trim() || !draft.markdown.trim()} onClick={save}>保存技能</button>
          <button className="text-button" onClick={() => edit()}>取消编辑技能</button></div>
        {error && <p role="alert" className="ai-error">{error}</p>}
      </> : <>
        {selected && <><p className="field-help">{custom ? '当前项目' : '内置只读'}</p><pre>{selected.markdown}</pre></>}
        <div className="ai-actions">
          <button className="text-button" disabled={full} onClick={() => edit({ id: crypto.randomUUID(), title: '', markdown: '' })}>新建技能</button>
          {selected && <button className="text-button" disabled={full} onClick={() => edit({ ...selected, id: crypto.randomUUID(), title: selected.title.slice(0, 57) + ' 副本' })}>复制技能</button>}
          {custom && <><button className="text-button" onClick={() => edit(selected)}>编辑技能</button>
            <button className="text-button" onClick={() => {
              if (window.confirm('删除技能「' + selected.title + '」？已保存的对话仍保留当时的技能内容。')) {
                onChange(skills.filter(row => row.id !== selected.id)); onSelect('');
              }
            }}>删除技能</button></>}
        </div>
      </>}
    </details>
  </div>;
}
