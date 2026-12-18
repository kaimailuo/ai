import { useState } from 'react';
import { changeFolder, foldersFor } from '../shared/manuscript-folders';
import { scriptDeskSchema, type Manuscript } from '../shared/script-desk';
import type { Project } from '../shared/project';

export default function ManuscriptTree({ items, folders, current, pending, disabled, onSelect, onChange, onCreate }: {
  items: Manuscript[]; folders: string[]; current?: Manuscript; pending: string[]; disabled: boolean;
  onSelect(id: string): void; onChange(changes: Partial<Project>): void;
  onCreate(folder: string): void;
}) {
  const [base, setBase] = useState('');
  const [path, setPath] = useState('');
  const [error, setError] = useState('');
  const paths = foldersFor(items, folders);
  const options = paths.map(name => <option key={name} value={name}>{name}</option>);
  function modify(from: string, to: string) {
    try {
      const changed = changeFolder(items, folders, from, to);
      const parsed = scriptDeskSchema.safeParse(changed.scriptDesk);
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      onChange(changed); setPath(''); setBase(to); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '目录修改失败。'); }
  }
  function move(item: Manuscript, to: string) {
    if (disabled || (item.folder ?? '') === to) return;
    if (items.some(row => row.title === item.title && (row.folder ?? '') === to)) { setError('目标文件夹有同名稿件，请先改名。'); return; }
    const checked = scriptDeskSchema.safeParse(items.map(row => row.id === item.id ? { ...row, folder: to || undefined } : row));
    if (!checked.success) { setError(checked.error.issues[0].message); return; }
    onChange({ scriptDesk: checked.data, manuscriptFolders: paths }); setError('');
  }
  function target(folder: string) {
    return {
      onDragOver(event: React.DragEvent) { if (event.dataTransfer.types.includes('application/x-manuscript-id')) event.preventDefault(); },
      onDrop(event: React.DragEvent) {
        const item = items.find(row => row.id === event.dataTransfer.getData('application/x-manuscript-id'));
        if (!item) return;
        event.preventDefault(); event.stopPropagation(); move(item, folder);
      },
    };
  }
  function tree(folder: string): React.ReactNode {
    return <>
      {items.map((row, index) => (row.folder ?? '') === folder && <button className="text-part" disabled={disabled} key={row.id}
        draggable={!disabled} onDragStart={event => event.dataTransfer.setData('application/x-manuscript-id', row.id)}
        onKeyDown={event => {
          if (event.key === 'F2' && current?.id === row.id) {
            event.preventDefault(); document.querySelector<HTMLInputElement>('[aria-label="稿件名称"]')?.select();
          }
        }} aria-current={row === current ? 'true' : undefined} onClick={() => onSelect(row.id)}>
        {index + 1}. {row.title}{pending.includes(row.id) && ' · 回复待存'}</button>)}
      {paths.filter(name => name.split('/').slice(0, -1).join('/') === folder).map(name =>
        <details key={name} open><summary {...target(name)}>{name.split('/').at(-1)}</summary>
          <button className="text-button" aria-label={'在' + name + '中新建稿件'} disabled={disabled || items.length >= 30} onClick={() => onCreate(name)}>＋ 新建稿件</button>
          {tree(name)}</details>)}
    </>;
  }
  return <div className="manuscript-tree">
    <nav aria-label="项目稿件">
      {paths.length > 0 && <strong {...target('')}>二创稿</strong>}
      {tree('')}
    </nav>
    <fieldset disabled={disabled}>
      {current && paths.length > 0 && <label>移动稿件到<select aria-label="移动稿件到" value={current.folder ?? ''} onChange={event => move(current, event.target.value)}>
        <option value="">二创稿根目录</option>{options}</select></label>}
      <details><summary>管理稿件文件夹</summary>
        <label>文件夹路径<input aria-label="文件夹路径" value={path} maxLength={500} placeholder="系列/第一季" onChange={event => setPath(event.target.value)} /></label>
        <button className="text-button" disabled={!path.trim()} onClick={() => modify('', path.trim())}>新建文件夹</button>
        {paths.length > 0 && <>
          <label>选择文件夹<select aria-label="选择文件夹" value={base} onChange={event => { setBase(event.target.value); setPath(event.target.value); }}>
            <option value="">请选择</option>{options}</select></label>
          <button className="text-button" disabled={!base || !path.trim() || base === path.trim()} onClick={() => modify(base, path.trim())}>重命名或移动</button>
          <button className="text-button" disabled={!base} onClick={() => modify(base, '')}>删除空文件夹</button>
        </>}
      </details>
    </fieldset>
    {error && <p role="alert" className="ai-error">{error}</p>}
  </div>;
}
