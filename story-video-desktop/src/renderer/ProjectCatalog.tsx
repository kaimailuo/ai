import { useEffect, useState } from 'react';
import type { CatalogOverview } from '../shared/project-catalog';

export default function ProjectCatalog({ disabled, revision, onOpen, onBusyChange }: {
  disabled: boolean; revision: number; onOpen(id: string): Promise<void>; onBusyChange(busy: boolean): void;
}) {
  const [overview, setOverview] = useState<CatalogOverview>({ entries: [], warnings: [] });
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    if (!window.desktop?.getProjectCatalog) { setError('最近项目需要新版桌面入口。'); return; }
    void window.desktop.getProjectCatalog().then((value) => { if (!disposed) { setOverview(value); setError(''); } })
      .catch(() => { if (!disposed) setError('项目目录读取失败；请检查档案目录权限，仍可通过文件选择器打开。'); });
    return () => { disposed = true; };
  }, [revision]);
  async function run(action: () => Promise<void>) {
    if (pending || disabled) return;
    setPending(true); onBusyChange(true); setError('');
    try { await action(); setOverview(await window.desktop!.getProjectCatalog()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '项目目录操作失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  const text = query.trim().toLocaleLowerCase();
  const entries = overview.entries.filter((entry) => entry.archived === archived && (!text || `${entry.title}\n${entry.path}`.toLocaleLowerCase().includes(text)));
  return <section className="panel ai-workspace" aria-label="最近项目">
    <div className="panel-heading"><h2>最近项目</h2><button className="button small" disabled={disabled || pending} onClick={() => void run(async () => undefined)}>刷新项目目录</button></div>
    <div className="ai-workspace-content">
      <p className="field-help">仅登记本机明确打开或保存过的项目，最多 500 项；归档只隐藏列表记录。文件移动后请重新打开，原文件和素材均保留。</p>
      <label>搜索项目<input aria-label="搜索项目" type="search" maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />显示归档项目</label>
      {overview.warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
      {error && <p role="alert">{error}</p>}
      {entries.length ? <ul>{entries.map((entry) => <li key={entry.id}>
        <strong>{entry.title}</strong><p className="field-help">{entry.path} · {new Date(entry.lastUsedAt).toLocaleString()}</p>
        <button className="button small" disabled={disabled || pending} onClick={() => void run(() => onOpen(entry.id))}>打开项目 {entry.title}</button>{' '}
        <button className="button small" disabled={disabled || pending} onClick={() => void run(() => window.desktop!.archiveCatalogProject(entry.id, !entry.archived))}>{entry.archived ? '取消归档' : '归档项目'} {entry.title}</button>
      </li>)}</ul> : <p className="field-help">{text ? '没有匹配项目。' : archived ? '尚无归档项目。' : '尚无最近项目，请先打开或保存本地项目。'}</p>}
    </div>
  </section>;
}
