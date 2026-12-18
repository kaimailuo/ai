import { useEffect, useState } from 'react';
import type { CatalogOverview, CatalogScanResult } from '../shared/project-catalog';

export default function ProjectCatalog({ disabled, revision, onOpen, onBusyChange }: {
  disabled: boolean; revision: number; onOpen(id: string): Promise<void>; onBusyChange(busy: boolean): void;
}) {
  const [overview, setOverview] = useState<CatalogOverview>({ entries: [], warnings: [] });
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [scan, setScan] = useState<CatalogScanResult | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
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
  async function scanDirectory() {
    if (pending || disabled) return;
    setPending(true); onBusyChange(true); setError('');
    try { const result = await window.desktop!.scanProjectCatalog(); setScan(result); setSelected([]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '项目目录扫描失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  async function registerSelected() {
    if (!selected.length) return;
    await run(async () => { await window.desktop!.registerCatalogProjects(selected); setScan(null); setSelected([]); });
  }
  const text = query.trim().toLocaleLowerCase();
  const entries = overview.entries.filter((entry) => entry.archived === archived && (!text || `${entry.title}\n${entry.path}`.toLocaleLowerCase().includes(text)));
  return <section className="panel ai-workspace" aria-label="最近项目">
    <div className="panel-heading"><h2>最近项目</h2><div className="mini-actions"><button className="button small" disabled={disabled || pending} onClick={() => void run(async () => undefined)}>刷新项目目录</button><button className="button small" disabled={disabled || pending} onClick={() => void scanDirectory()}>扫描未登记项目</button></div></div>
    <div className="ai-workspace-content">
      <p className="field-help">仅登记本机明确打开或保存过的项目，最多 500 项；归档只隐藏列表记录。文件移动后请重新打开，原文件和素材均保留。</p>
      <label>搜索项目<input aria-label="搜索项目" type="search" maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />显示归档项目</label>
      {overview.warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
      {error && <p role="alert">{error}</p>}
      {scan && <div className="catalog-scan" aria-label="未登记项目扫描结果">
        <p className="field-help">已扫描 {scan.scannedFiles} 个 JSON 文件，发现 {scan.entries.filter((entry) => entry.status === 'unregistered').length} 个未登记项目；扫描只读，不会自动打开或移动文件。</p>
        {scan.truncated && <p role="status">目录内容超过本次扫描上限，已停止继续深入；可以选择更小的目录再次扫描。</p>}
        {scan.warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
        {scan.entries.filter((entry) => entry.status === 'unregistered').map((entry) => <label key={entry.path} className="checkbox-label"><input type="checkbox" checked={selected.includes(entry.path)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, entry.path] : current.filter((item) => item !== entry.path))} /><span><strong>{entry.title}</strong><br /><small>{entry.path}</small></span></label>)}
        {scan.entries.filter((entry) => entry.status === 'invalid').length > 0 && <p className="field-help">已跳过 {scan.entries.filter((entry) => entry.status === 'invalid').length} 个无效或非映序项目 JSON；原文件保持不变。</p>}
        <div className="mini-actions"><button className="button small" disabled={disabled || pending || !selected.length} onClick={() => void registerSelected()}>登记选中项目（{selected.length}）</button><button className="button small" disabled={pending} onClick={() => { setScan(null); setSelected([]); }}>关闭扫描结果</button></div>
      </div>}
      {entries.length ? <ul>{entries.map((entry) => <li key={entry.id}>
        <strong>{entry.title}</strong><p className="field-help">{entry.path} · {new Date(entry.lastUsedAt).toLocaleString()}</p>
        <button className="button small" disabled={disabled || pending} onClick={() => void run(() => onOpen(entry.id))}>打开项目 {entry.title}</button>{' '}
        <button className="button small" disabled={disabled || pending} onClick={() => void run(() => window.desktop!.archiveCatalogProject(entry.id, !entry.archived))}>{entry.archived ? '取消归档' : '归档项目'} {entry.title}</button>
      </li>)}</ul> : <p className="field-help">{text ? '没有匹配项目。' : archived ? '尚无归档项目。' : '尚无最近项目，请先打开或保存本地项目。'}</p>}
    </div>
  </section>;
}
