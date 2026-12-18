import ManuscriptTree from './ManuscriptTree';
import { useState } from 'react';
import { applyManuscript, manuscriptDifference, narrationBody, newManuscript, restoreManuscript, saveManuscriptVersion, scriptDeskSchema, switchConversation, type Manuscript } from '../shared/script-desk';
import type { Project } from '../shared/project';
import { adoptManuscriptEdits } from '../shared/manuscript-edits';
import { readMarkdown } from '../shared/manuscript-file';
import type { ManuscriptTurn } from '../shared/manuscript-chat';
import ManuscriptChanges from './ManuscriptChanges';
import type { ManuscriptTools } from './ManuscriptChat';
import './script-desk.css';

const reasons = { manual: '手动保存', apply: '写回前的文案', restore: '回退前的稿件', edit: '落稿前的正文' };
const origins = { script: '视频文案', benchmark: '对标草稿', paste: '粘贴文字', blank: '空白稿', markdown: 'Markdown 文件' };

export default function ScriptDesk({ project, disabled, onChange, onPlan, ...tools }: ManuscriptTools & {
  onPlan?(item: Manuscript): void;
  project: Project; onChange(changes: Partial<Project>): void;
}) {
  const items = project.scriptDesk ?? [];
  const [selected, setSelected] = useState('');
  const [version, setVersion] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [replies, setReplies] = useState<Record<string, ManuscriptTurn | undefined>>({});
  const benchmarks = project.benchmark?.drafts ?? [];
  const benchmark = benchmarks.find(row => row.id === sourceId);
  const benchmarkText = benchmark ? [benchmark.query, benchmark.sourceBookTitle, benchmark.notes].filter(Boolean).join('\n') : '';
  const item = items.find(entry => entry.id === selected) ?? items[0];
  const spoken = narrationBody(item?.text ?? '');
  const prior = item?.versions.find(entry => entry.id === version);
  const previous = item?.versions.slice().reverse().find(entry => entry.reason !== 'apply' && entry.text !== item.text);
  const conflict = item && !!project.script && project.script !== (item.lastApplied ?? item.source) && project.script !== item.text;
  const diff = item && manuscriptDifference(prior?.text ?? item.source, item.text);
  const siblings = items.filter(row => row.folder === item?.folder);
  const index = siblings.indexOf(item);

  function select(id: string) {
    setSelected(id); setVersion(''); setStatus(''); setError('');
  }
  function change(next: Manuscript[], script?: string) {
    const checked = scriptDeskSchema.safeParse(next);
    if (!checked.success) { setError(checked.error.issues[0].message); return false; }
    onChange({ scriptDesk: checked.data, ...(script === undefined ? {} : { script }) });
    setStatus(''); setError(''); return true;
  }
  function create(source: string, title: string, origin: Manuscript['origin'] = 'script', folder?: string) {
    const entry = newManuscript(title, source, origin);
    if (folder) entry.folder = folder;
    for (let n = 2; items.some(row => row.folder === folder && row.title === entry.title); n++) {
      entry.title = title.slice(0, 96) + ' ' + n;
    }
    if (change([entry, ...items])) {
      select(entry.id);
      if (origin === 'paste') setPaste('');
    }
  }
  function edit(transform: (current: Manuscript) => Manuscript, message = '', apply = false) {
    try {
      const updated = transform(item);
      if (change(items.map(row => row === item ? updated : row), apply ? updated.lastApplied : undefined)) setStatus(message);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '稿件修改失败。'); }
  }
  function move(offset: number) {
    const other = siblings[index + offset];
    if (!other) return;
    const next = items.map(row => row === item ? other : row === other ? item : row);
    if (change(next)) setSelected(item.id);
  }
  async function exchange(file?: File) {
    if (disabled) return;
    tools.onBusyChange(true); setError(''); setStatus('');
    try {
      if (file) {
        const imported = await readMarkdown(file);
        create(imported.text, imported.title, 'markdown');
      } else if (item && window.desktop) {
        const saved = await window.desktop.exportMarkdown(item.title, item.text);
        if (saved) setStatus('已另存稿件正文到 ' + saved);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : '稿件文件操作失败。'); }
    finally { tools.onBusyChange(false); }
  }
  return <section aria-label="文案工作台" className="panel ai-workspace script-desk">
    <div className="panel-heading"><h2>文案工作台</h2><span className="tag">{items.length} / 30 份稿件</span></div>
    <fieldset disabled={disabled} className="ai-workspace-content">
      <p className="field-help">稿件与版本随项目保存。编辑稿件时，视频文案和分镜保持原样。</p>
      <div className="ai-actions">
        <button className="button small" disabled={items.length >= 30 || !project.script.trim()} onClick={() => create(project.script, project.title)}>从视频文案建稿</button>
        <button className="button small" disabled={items.length >= 30} onClick={() => create('', '新稿件', 'blank')}>新建空白稿</button>
        <label>导入 Markdown 建稿<input aria-label="导入 Markdown 建稿" type="file" accept=".md,.markdown" disabled={items.length >= 30} onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ''; if (file) void exchange(file);
        }} /></label>
      </div>
      <details>
        <summary>从粘贴文字或对标草稿建稿</summary>
        <p className="field-help">建稿后会保存只读来源。下方临时输入在建稿前不会保存。</p>
        <label>粘贴来源文字<textarea rows={4} maxLength={30000} value={paste} onChange={event => setPaste(event.target.value)} /></label>
        <button className="button small" disabled={items.length >= 30 || !paste.trim()} onClick={() => create(paste, '粘贴稿件', 'paste')}>从粘贴文字建稿</button>
        <label>选择对标草稿<select value={benchmark?.id ?? ''} onChange={event => setSourceId(event.target.value)}>
          <option value="">{benchmarks.length ? '请选择对标草稿' : '请先在关键词对标中保存草稿'}</option>
          {benchmarks.map(row => <option key={row.id} value={row.id}>{row.query}</option>)}
        </select></label>
        {benchmark && <pre className="batch-text-preview">{benchmarkText}</pre>}
        <button className="button small" disabled={items.length >= 30 || !benchmark} onClick={() => {
          if (benchmark) create(benchmarkText, '对标稿件', 'benchmark');
        }}>从对标草稿建稿</button>
      </details>
    </fieldset>
    <div className="manuscript-grid">
        <ManuscriptTree items={items} current={item} folders={project.manuscriptFolders ?? []} pending={items.filter(row => replies[row.id]).map(row => row.id)}
          disabled={disabled} onSelect={select} onChange={onChange} onCreate={folder => create('', '新稿件', 'blank', folder)} />
        {item && <>
        <fieldset disabled={disabled}>
          {item.folder && <p className="field-help">二创稿/{item.folder}/{item.title}.md</p>}
          <label>稿件名称<input aria-label="稿件名称" key={item.id + item.title} defaultValue={item.title} maxLength={100} onBlur={event => {
            const title = event.target.value.trim();
            if (title && title !== item.title && siblings.some(row => row.title === title)) {
              event.target.value = item.title; setError('当前文件夹中已有同名稿件。');
            } else if (title && title !== item.title) edit(current => ({ ...current, title }));
            else event.target.value = item.title;
          }} /></label>
          <div className="ai-actions">
            <button className="text-button" disabled={!index} onClick={() => move(-1)}>上移稿件</button>
            <button className="text-button" disabled={index === siblings.length - 1} onClick={() => move(1)}>下移稿件</button>
            <button className="text-button" disabled={!!replies[item.id]} onClick={() => {
              if (window.confirm('从项目移除「' + item.title + '」及其来源、版本和对话？视频文案将保留。') && change(items.filter(row => row !== item))) select('');
            }}>移除稿件</button>
          </div>
          <label>Markdown 正文 · {item.text.length} 字<textarea aria-label="稿件正文" value={item.text} rows={10} maxLength={30000} onChange={event => edit(current => ({ ...current, text: event.target.value }))} /></label>
          {spoken.sections.length > 0 && <details><summary>口播正文 {spoken.body.length} 字 · 跳过 {spoken.sections.length} 个附属区块</summary>
            <p className="field-help">应用到视频文案及设置制作计划时跳过 {spoken.sections.join('、')}。可在制作设置中改用全文。</p><pre>{spoken.body}</pre>
          </details>}
          <div className="ai-actions">
            <button className="button small" disabled={!item.text.trim() || !window.desktop?.exportMarkdown} onClick={() => void exchange()}>另存 Markdown 新文件</button>
            <button className="button small" disabled={!previous} onClick={() => {
              if (previous) setVersion(previous.id);
            }}>对比上一版</button>
            <button className="button small" disabled={item.text === item.versions.at(-1)?.text} onClick={() => edit(current => saveManuscriptVersion(current), '已将当前稿件存为新版本。')}>存为新版本</button>
            <button className="button primary small" disabled={!spoken.body || spoken.body === project.script} onClick={() => {
              const note = spoken.sections.length ? '仅应用口播正文，跳过 ' + spoken.sections.length + ' 个附属区块。' : '';
              if (window.confirm((conflict ? '视频文案已另行编辑。' : '') + note + '用稿件正文替换视频文案？原文会保留在来源或版本中，分镜和素材保持原样。')) edit(current => applyManuscript(current, project.script), '已更新视频文案，请核对分镜和制作计划。', true);
            }}>应用到视频文案</button>
            {onPlan && <button className="button small" disabled={!item.text.trim()} onClick={() => onPlan(item)}>用此稿设置制作计划</button>}
          </div>
          {conflict && <p className="ai-error">视频文案与稿件来源或上次写回的正文不同。请核对后再应用。</p>}
          <label>来源与版本<select aria-label="稿件对照版本" value={prior?.id ?? ''} onChange={event => setVersion(event.target.value)}>
            <option value="">只读来源</option>
            {item.versions.map((entry, i) => <option key={entry.id} value={entry.id}>版本 {i + 1} · {reasons[entry.reason]}</option>)}
          </select></label>
          {prior && <p className="field-help">{new Date(prior.at).toLocaleString()}</p>}
          {!prior && item.origin && <p className="field-help">来源 · {origins[item.origin]}</p>}
          <pre aria-label="对照原文">{prior?.text ?? item.source}</pre>
          {(diff.before || diff.after) ? <details key={prior?.id ?? 'source'} open><summary>第 {diff.start + 1} 字起的变化</summary>
            <pre><del>{diff.before}</del></pre><pre><ins>{diff.after}</ins></pre>
          </details> : <p className="field-help">正文一致</p>}
          {prior && <div className="ai-actions">
            <button className="text-button" disabled={item.text === prior.text} onClick={() => edit(current => restoreManuscript(current, prior.id), '已恢复所选版本，回退前的正文已保留。')}>恢复此版本</button>
            <button className="text-button" onClick={() => { if (window.confirm('移除所选历史版本？当前稿件保持原样。')) {
              edit(current => ({ ...current, versions: current.versions.filter(entry => entry !== prior) })); setVersion('');
            } }}>移除版本</button>
          </div>}
        </fieldset>
        <div className="manuscript-assistant">
        <fieldset disabled={disabled || !!replies[item.id]}>
          <div className="ai-actions"><button className="button small" disabled={!item.turns?.length} onClick={() => edit(row => switchConversation(row))}>新会话</button>
            <span className="field-help">{item.turns?.[0]?.question.slice(0, 32) || '尚无提问'}</span></div>
          {!!item.otherSessions?.length && <details><summary>其他会话 · {item.otherSessions.length}</summary>
            {item.otherSessions.map(session => <div className="ai-actions" key={session.id}>
              <button className="text-button" onClick={() => edit(row => switchConversation(row, session.id))}>
                {session.turns[0]?.question.slice(0, 32) || '新会话'} · {session.turns.length} 轮</button>
              <span className="field-help">{session.turns.at(-1)?.skill?.title} {session.turns.length > 0 && new Date(session.turns.at(-1)!.at).toLocaleString()}</span>
              <button className="text-button" onClick={() => {
                if (window.confirm('删除此会话及其中的历史对话？稿件、版本和磁盘图片保留。')) edit(row => ({ ...row, otherSessions: row.otherSessions?.filter(entry => entry.id !== session.id) }));
              }}>删除会话</button>
            </div>)}
          </details>}
        </fieldset>
        <ManuscriptChanges key={item.sessionId ?? item.id} item={item} manuscripts={items} disabled={disabled} {...tools}
        skills={project.manuscriptSkills ?? []} onSkills={manuscriptSkills => onChange({ manuscriptSkills })}
        unsaved={replies[item.id]} onUnsaved={turn => setReplies(old => ({ ...old, [item.id]: turn }))}
        onSave={turns => change(items.map(row => row === item ? { ...item, turns } : row))} onAdopt={proposal => {
        if (proposal.newTitle) {
          if (items.some(row => row.title === proposal.newTitle && row.folder === proposal.newFolder)) throw new Error('同名稿件已存在，请打开该稿件后重新预览。');
          const entry = { ...newManuscript(proposal.newTitle, proposal.result, 'paste'), folder: proposal.newFolder };
          if (!change([entry, ...items])) return false;
          select(entry.id); setStatus('已采用并新建稿件，原稿保留。'); return true;
        }
        const updated = adoptManuscriptEdits(item, proposal);
        if (!change(items.map(row => row === item ? updated : row))) return false;
        setStatus('已更新稿件，修改前的正文已保留。'); return true;
      }} />
        </div>
        </>}
    </div>
      {status && <p role="status">{status}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
  </section>;
}
