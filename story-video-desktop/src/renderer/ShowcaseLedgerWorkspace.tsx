import { useState } from 'react';
import { createShowcaseLedgerEntry, ledgerDelta, type ShowcaseLedgerEntry } from '../shared/showcase-ledger';
import type { Project } from '../shared/project';

type Draft = { name: string; date: string; action: '在售' | '换品' | '下架'; workTitle: string; sales: string; notes: string };
const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (): Draft => ({ name: '', date: today(), action: '在售', workTitle: '', sales: '0', notes: '' });

export default function ShowcaseLedgerWorkspace({ project, disabled, onChange }: { project: Project; disabled: boolean; onChange(changes: Partial<Project>): void }) {
  const entries = project.showcaseLedger?.entries ?? [];
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'全部' | '在售' | '换品' | '下架'>('全部');
  const [sortMode, setSortMode] = useState<'date' | 'growth'>('date');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const filtered = entries.filter((entry) => (!query.trim() || `${entry.name}\n${entry.workTitle}\n${entry.notes}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) && (actionFilter === '全部' || entry.action === actionFilter));
  const totals = entries.reduce((sum, entry) => sum + entry.sales, 0);

  function reset() { setDraft(emptyDraft()); setEditingId(null); setError(''); }
  function save() {
    setError(''); setNotice('');
    try {
      const sales = Number(draft.sales);
      if (!Number.isInteger(sales) || sales < 0) throw new Error('累计销量必须是零或更大的整数。');
      const old = editingId ? entries.find((entry) => entry.id === editingId) : undefined;
      const entry = createShowcaseLedgerEntry({ ...draft, sales, id: old?.id, createdAt: old?.createdAt });
      const next = editingId ? entries.map((item) => item.id === editingId ? entry : item) : [entry, ...entries];
      if (next.length > 200) throw new Error('本地台账最多保存 200 条记录。');
      onChange({ showcaseLedger: { entries: next } });
      setNotice(editingId ? '已更新手工销量记录。' : '已加入手工销量记录。');
      reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '销量记录无效。'); }
  }
  function edit(entry: ShowcaseLedgerEntry) { setEditingId(entry.id); setDraft({ name: entry.name, date: entry.date, action: entry.action, workTitle: entry.workTitle, sales: String(entry.sales), notes: entry.notes }); setError(''); }
  function remove(entry: ShowcaseLedgerEntry) {
    if (!window.confirm(`确定移除「${entry.name}」的 ${entry.date} 销量记录吗？不会影响外部平台或项目素材。`)) return;
    onChange({ showcaseLedger: { entries: entries.filter((item) => item.id !== entry.id) } });
    if (editingId === entry.id) reset();
    setNotice('已移除手工销量记录。');
  }
  async function copyTable() {
    const rows = filtered.slice().sort((a, b) => b.date.localeCompare(a.date)).map((entry) => { const metric = ledgerDelta(entries, entry); return [entry.date, entry.name, entry.action, entry.workTitle, entry.sales, metric.delta, metric.daily?.toFixed(2) ?? ''].join('\t'); });
    const table = ['日期\t商品／作品\t状态\t关联作品\t累计销量\t相邻增量\t日均', ...rows].join('\n');
    try { await navigator.clipboard.writeText(table); setNotice(`已复制当前 ${filtered.length} 条台账记录。`); } catch { setError('复制台账失败；请检查当前页面的剪贴板权限。'); }
  }

  return <section className="panel ai-workspace" aria-label="橱窗销量台账">
    <div className="panel-heading"><h2>橱窗销量台账</h2><span className="tag">本地手工记录</span></div>
    <div className="ai-workspace-content">
      <p className="field-help">按日期填写商品或作品的累计销量和在售状态。系统根据相邻记录计算增量和日均销量。数据来自手动录入。</p>
      <div className="form-row"><label>搜索记录<input aria-label="搜索销量台账" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="商品、关联作品或备注" /></label><label>状态筛选<select aria-label="销量状态筛选" value={actionFilter} onChange={(event) => setActionFilter(event.target.value as typeof actionFilter)}><option value="全部">全部状态</option><option value="在售">在售</option><option value="换品">换品</option><option value="下架">下架</option></select></label><label>排序<select aria-label="销量台账排序" value={sortMode} onChange={(event) => setSortMode(event.target.value as typeof sortMode)}><option value="date">按日期</option><option value="growth">按相邻增量</option></select></label><span className="field-help">共 {entries.length} 条 · 当前显示 {filtered.length} 条 · 累计记录值 {totals}</span><button className="button small" disabled={!filtered.length} onClick={() => void copyTable()}>复制当前表格</button></div>
      <fieldset disabled={disabled}>
        <div className="form-row"><label>商品／作品名称<input aria-label="销量商品名称" maxLength={200} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label><label>记录日期<input aria-label="销量记录日期" type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label><label>记录状态<select aria-label="销量记录状态" value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value as Draft['action'] })}><option value="在售">在售</option><option value="换品">换品</option><option value="下架">下架</option></select></label><label>累计销量<input aria-label="累计销量" type="number" min="0" step="1" value={draft.sales} onChange={(event) => setDraft({ ...draft, sales: event.target.value })} /></label></div>
        <label>关联作品<input aria-label="销量关联作品" maxLength={200} value={draft.workTitle} onChange={(event) => setDraft({ ...draft, workTitle: event.target.value })} placeholder="可填写已创作视频或项目名称" /></label>
        <label>备注<textarea aria-label="销量记录备注" maxLength={1000} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
        <div className="ai-actions"><button className="button primary" onClick={save}>{editingId ? '保存销量修改' : '加入销量记录'}</button>{editingId && <button className="button" onClick={reset}>取消编辑</button>}</div>
      </fieldset>
      {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
      <div className="image-candidates" aria-label="销量台账结果">
        {filtered.length ? filtered.slice().sort((a, b) => sortMode === 'growth' ? ledgerDelta(entries, b).delta - ledgerDelta(entries, a).delta : b.date.localeCompare(a.date)).map((entry) => { const metric = ledgerDelta(entries, entry); return <article className="ai-candidate" key={entry.id}>
          <h3>{entry.name}</h3><p>{entry.date} · {entry.action} · 累计销量 {entry.sales}</p>{entry.workTitle && <p className="field-help">关联作品：{entry.workTitle}</p>}<p className="field-help">相邻增量：{metric.delta} · {metric.days === null ? '暂无上一条记录' : `${metric.days} 天，日均 ${metric.daily?.toFixed(2)}`}</p>{entry.notes && <p>{entry.notes}</p>}
          <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => edit(entry)}>编辑</button><button className="button small" disabled={disabled} onClick={() => remove(entry)}>移除</button></div>
        </article>; }) : <p className="field-help">暂无手工销量记录。外部采集和自动识别保持关闭。</p>}
      </div>
    </div>
  </section>;
}
