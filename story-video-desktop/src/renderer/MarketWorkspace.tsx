import { useMemo, useState } from 'react';
import type { Project } from '../shared/project';
import { addMarketTemplate, marketCategorySchema, searchMarketCatalog, type MarketItem } from '../shared/market';

export default function MarketWorkspace({ project, disabled, onChange }: { project: Project; disabled: boolean; onChange(changes: Partial<Project>): void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MarketItem['category'] | '全部'>('全部');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const results = useMemo(() => searchMarketCatalog(query, category), [category, query]);
  const selected = results.find((item) => item.id === selectedId) ?? results[0] ?? null;
  const templateCount = project.visualLibrary?.templates.length ?? 0;

  function addSelected(item: MarketItem) {
    setError('');
    try {
      onChange({ visualLibrary: addMarketTemplate(project.visualLibrary, item) });
      setNotice(`已将「${item.title}」添加为独立提示词模板副本；未购买、未联网，请保存项目。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '添加市场模板失败。');
    }
  }

  return <section className="panel ai-workspace" aria-label="创作市场">
    <div className="panel-heading"><h2>创作市场</h2><span className="tag">本地目录</span></div>
    <div className="ai-workspace-content">
      <p className="field-help">浏览固定的本地样例模板，搜索和筛选后可预览并添加到当前项目。不会联网、登录、购买、扣除积分或上传内容。</p>
      <div className="workspace-tabs" role="search" aria-label="创作市场筛选">
        <label>搜索市场<input aria-label="市场搜索" value={query} disabled={disabled} onChange={(event) => { setQuery(event.target.value); setSelectedId(null); }} placeholder="搜索标题、标签或类别" /></label>
        <label>类别<select aria-label="市场类别" value={category} disabled={disabled} onChange={(event) => { setCategory(event.target.value as MarketItem['category'] | '全部'); setSelectedId(null); }}><option value="全部">全部类别</option>{marketCategorySchema.options.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      <p className="field-help" role="status">{results.length ? `找到 ${results.length} 个本地模板；当前项目模板 ${templateCount}／30。` : '没有匹配条目。请尝试更短的关键词或选择“全部类别”。'}</p>
      {results.length > 0 && <div className="market-grid" role="list" aria-label="市场条目">{results.map((item) => <button key={item.id} type="button" className={`market-card ${selected?.id === item.id ? 'selected' : ''}`} disabled={disabled} role="listitem" onClick={() => setSelectedId(item.id)}><strong>{item.title}</strong><span>{item.category} · {item.creator}</span><small>{item.tags.join(' · ')}</small></button>)}</div>}
      {selected && <article className="ai-candidate" aria-label={`市场模板预览：${selected.title}`}><h3>{selected.title}</h3><p>{selected.description}</p><p className="field-help">标签：{selected.tags.join('、')}；许可：{selected.license}</p><label>提示词预览<textarea aria-label="市场提示词预览" readOnly value={selected.prompt} rows={4} /></label><button className="button primary small" disabled={disabled || templateCount >= 30} onClick={() => addSelected(selected)}>{templateCount >= 30 ? '模板库已满' : '添加到当前项目'}</button></article>}
      {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
    </div>
  </section>;
}
