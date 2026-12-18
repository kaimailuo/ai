import { useMemo, useState } from 'react';
import type { Project } from '../shared/project';
import { bookDoubanReferenceSchema, bookSelectionEntrySchema, type BookDoubanReference, type BookSelectionEntry } from '../shared/book-selection';
import { createLocalBookAnalysis, type BookAnalysis } from '../shared/book-analysis';
import { bookSearchQuickTracks, createLocalBookSearchPlan, type BookSearchPlan } from '../shared/book-search-plan';
import { createLocalBookExactAddPlan, type BookExactAddPlan } from '../shared/book-exact-add';

type Draft = Pick<BookSelectionEntry, 'title' | 'author' | 'category' | 'sourceUrl' | 'notes'> & { commission: string };
type ReferenceDraft = { rating: string; ratingCount: string; sourceUrl: string; note: string };
type SelectionFilter = 'all' | 'favorite' | 'created' | 'uncreated';
const emptyDraft: Draft = { title: '', author: '', category: '', sourceUrl: '', notes: '', commission: '0' };

function toDraft(entry: BookSelectionEntry): Draft {
  return { title: entry.title, author: entry.author, category: entry.category, sourceUrl: entry.sourceUrl, notes: entry.notes, commission: String(entry.commission) };
}
function toReferenceDraft(entry: BookSelectionEntry): ReferenceDraft {
  const reference = entry.doubanReference;
  return { rating: reference ? String(reference.rating) : '', ratingCount: reference ? String(reference.ratingCount) : '', sourceUrl: reference?.sourceUrl ?? '', note: reference?.note ?? '' };
}
function pathName(value: string): string { return value.split(/[\\/]/u).pop() ?? value; }

export default function BookSelectionWorkspace({ project, disabled, onChange, onUseInScript, onUseInBenchmark }: { project: Project; disabled: boolean; onChange(changes: Partial<Project>): void; onUseInScript(entry: BookSelectionEntry): void; onUseInBenchmark(entry: BookSelectionEntry): void }) {
  const books = project.bookSelection;
  const bookEntries = books ?? [];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SelectionFilter>('all');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [analysisCandidate, setAnalysisCandidate] = useState<{ entryId: string; result: BookAnalysis } | null>(null);
  const [referenceDrafts, setReferenceDrafts] = useState<Record<string, ReferenceDraft>>({});
  const [searchTopic, setSearchTopic] = useState('');
  const [searchCategory, setSearchCategory] = useState('');
  const [searchQuickTrack, setSearchQuickTrack] = useState('');
  const [searchPages, setSearchPages] = useState('1');
  const [searchCandidate, setSearchCandidate] = useState<BookSearchPlan | null>(null);
  const [exactTitle, setExactTitle] = useState('');
  const [exactMobileUrl, setExactMobileUrl] = useState('');
  const [exactDesktopUrl, setExactDesktopUrl] = useState('');
  const [exactCandidate, setExactCandidate] = useState<BookExactAddPlan | null>(null);
  const filtered = useMemo(() => {
    const entries = books ?? [];
    const value = query.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      const matchesText = !value || [entry.title, entry.author, entry.category, entry.notes].join('\n').toLocaleLowerCase().includes(value);
      const matchesFilter = filter === 'all' || (filter === 'favorite' ? entry.favorite : filter === 'created' ? entry.created : !entry.created);
      return matchesText && matchesFilter;
    });
  }, [books, filter, query]);

  function reset() {
    setDraft(emptyDraft); setEditingId(null); setError('');
  }

  function save() {
    setError(''); setNotice('');
    try {
      const commission = Number(draft.commission || 0);
      if (!Number.isFinite(commission) || commission < 0) throw new Error('佣金必须是零或更大的数字。');
      const existing = editingId ? bookEntries.find((entry) => entry.id === editingId) : undefined;
      const baseChanged = Boolean(existing && [existing.title, existing.author, existing.category, existing.notes].some((value, index) => value !== [draft.title, draft.author, draft.category, draft.notes][index]));
      const entry = bookSelectionEntrySchema.parse({
        id: editingId ?? crypto.randomUUID(), ...draft, commission,
        favorite: existing?.favorite ?? false,
        created: existing?.created ?? false,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        analysis: baseChanged ? null : (existing?.analysis ?? null),
        doubanReference: baseChanged ? null : (existing?.doubanReference ?? null),
      });
      const next = editingId ? bookEntries.map((item) => item.id === editingId ? entry : item) : [...bookEntries, entry];
      onChange({ bookSelection: next });
      setNotice(baseChanged ? '已更新本地书目；基础字段变化，旧增强建议和手工参考已清除。' : editingId ? '已更新本地书目并写入当前项目。' : '已加入本地书单并写入当前项目。');
      reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '书目字段无效。'); }
  }

  function toggleFavorite(entry: BookSelectionEntry) {
    onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, favorite: !item.favorite } : item) });
    setNotice(entry.favorite ? '已取消收藏。' : '已收藏该书目。');
  }

  function toggleCreated(entry: BookSelectionEntry) {
    onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, created: !item.created } : item) });
    setNotice(entry.created ? '已取消“已创作”标记。' : '已标记为已创作。');
  }

  function generateAnalysis(entry: BookSelectionEntry) {
    try {
      setError('');
      setAnalysisCandidate({ entryId: entry.id, result: createLocalBookAnalysis(entry) });
      setNotice('已生成书目建议，确认采用后写入书目。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地增强候选生成失败。'); }
  }

  function adoptAnalysis(entry: BookSelectionEntry, result: BookAnalysis) {
    onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, analysis: result } : item) });
    setAnalysisCandidate(null);
    setNotice('已采用本地增强建议并写入当前项目。');
  }

  function beginReference(entry: BookSelectionEntry) {
    setReferenceDrafts((current) => ({ ...current, [entry.id]: toReferenceDraft(entry) }));
    setError('');
  }

  function updateReferenceDraft(entry: BookSelectionEntry, changes: Partial<ReferenceDraft>) {
    setReferenceDrafts((current) => ({ ...current, [entry.id]: { ...(current[entry.id] ?? toReferenceDraft(entry)), ...changes } }));
  }

  function clearReferenceDraft(entryId: string) {
    setReferenceDrafts((current) => {
      const next = { ...current };
      delete next[entryId];
      return next;
    });
  }

  function saveReference(entry: BookSelectionEntry) {
    const draftValue = referenceDrafts[entry.id];
    if (!draftValue) return;
    try {
      if (!draftValue.rating.trim() || !draftValue.ratingCount.trim()) throw new Error('豆瓣评分和人数都必须填写；这里只保存用户手工输入。');
      const reference: BookDoubanReference = bookDoubanReferenceSchema.parse({
        source: 'manual-douban',
        rating: Number(draftValue.rating),
        ratingCount: Number(draftValue.ratingCount),
        sourceUrl: draftValue.sourceUrl,
        note: draftValue.note,
        capturedAt: new Date().toISOString(),
      });
      onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, doubanReference: reference } : item) });
      clearReferenceDraft(entry.id);
      setNotice('已保存本地手工豆瓣参考；未读取或验证平台数据。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地豆瓣参考字段无效。'); }
  }

  function removeReference(entry: BookSelectionEntry) {
    if (!entry.doubanReference || !window.confirm(`确定移除「${entry.title}」的本地豆瓣参考吗？原始平台记录不会被访问或修改。`)) return;
    onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, doubanReference: null } : item) });
    setNotice('已移除本地手工豆瓣参考。');
  }

  function generateSearchPlan() {
    try {
      setError('');
      const topics = searchTopic.split(/[\n,，、;；]+/u).map((value) => value.trim()).filter(Boolean);
      setSearchCandidate(createLocalBookSearchPlan({ topics, category: searchCategory, quickTrack: searchQuickTrack, pages: Number(searchPages) }));
      setNotice('已生成本地搜书计划候选；确认保存后才会写入当前项目。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地搜书计划生成失败。'); }
  }

  function saveSearchPlan() {
    if (!searchCandidate) return;
    onChange({ bookSearchPlan: searchCandidate });
    setSearchCandidate(null);
    setNotice('已保存本地搜书计划；模板 URL 尚未访问。');
  }

  function clearSearchPlan() {
    if (!project.bookSearchPlan || !window.confirm('确定清除当前项目的本地搜书计划吗？模板 URL 和原始外部页面不会被访问或修改。')) return;
    onChange({ bookSearchPlan: null });
    setNotice('已清除本地搜书计划。');
  }

  function generateExactAddPlan() {
    try {
      setError('');
      setExactCandidate(createLocalBookExactAddPlan({ title: exactTitle, mobileUrl: exactMobileUrl, desktopUrl: exactDesktopUrl }));
      setNotice('已生成本地精准添加候选；确认带入后仍需手动保存书目。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地精准添加候选生成失败。'); }
  }

  function adoptExactAddPlan() {
    if (!exactCandidate) return;
    setEditingId(null);
    setDraft({ ...emptyDraft, title: exactCandidate.title, sourceUrl: exactCandidate.mobileUrl ?? exactCandidate.desktopUrl ?? '' });
    setExactCandidate(null);
    setNotice('已带入新增书目表单；移动端优先，电脑版仅作回退，未访问或验证链接。');
  }

  async function importBookImages(entry: BookSelectionEntry, kind: 'cover' | 'details') {
    if (disabled) return;
    if (!window.desktop?.importImages) { setError('请使用桌面入口选择本地图书图片。'); return; }
    setError(''); setNotice('');
    try {
      const selected = await window.desktop.importImages();
      if (!selected.length) return;
      const current = bookEntries.find((item) => item.id === entry.id);
      if (!current) throw new Error('目标书目已不存在。');
      if (kind === 'cover') {
        onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, coverPath: selected[0].path } : item) });
        setNotice(`已登记「${entry.title}」的封面图片：${pathName(selected[0].path)}。`);
        return;
      }
      const paths = [...new Set([...current.detailPaths, ...selected.map((item) => item.path)])];
      const next = paths.slice(0, 10);
      onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? { ...item, detailPaths: next } : item) });
      setNotice(paths.length > 10 ? `详情图最多保留 10 张，已登记前 10 张；原文件未复制或删除。` : `已登记 ${next.length} 张详情图片；原文件未复制或删除。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '图书图片登记失败。'); }
  }

  function clearBookImages(entry: BookSelectionEntry, kind: 'cover' | 'details') {
    const message = kind === 'cover' ? `确定移除「${entry.title}」的封面登记吗？原始文件不会被删除。` : `确定清空「${entry.title}」的详情图登记吗？原始文件不会被删除。`;
    if (!window.confirm(message)) return;
    onChange({ bookSelection: bookEntries.map((item) => item.id === entry.id ? kind === 'cover' ? { ...item, coverPath: null } : { ...item, detailPaths: [] } : item) });
    setNotice(kind === 'cover' ? '已移除封面登记，原文件保持不变。' : '已清空详情图登记，原文件保持不变。');
  }

  function remove(entry: BookSelectionEntry) {
    if (!window.confirm(`确定从当前项目移除「${entry.title}」吗？原始网页或文件不会被删除。`)) return;
    onChange({ bookSelection: bookEntries.filter((item) => item.id !== entry.id) });
    if (editingId === entry.id) reset();
    setNotice('已从当前项目移除书目。');
  }

  async function exportAll() {
    if (exporting || disabled) return;
    if (!window.desktop?.exportBookSelection) { setError('当前桌面版本不支持书单 XLSX 导出，请启动新版客户端。'); return; }
    setExporting(true); setError(''); setNotice('');
    try {
      const output = await window.desktop.exportBookSelection(bookEntries);
      setNotice(output ? '完整书单 XLSX 已导出。' : '已取消书单导出。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '书单 XLSX 导出失败。'); }
    finally { setExporting(false); }
  }

  return <section className="panel ai-workspace" aria-label="图书选品助手">
    <div className="panel-heading"><h2>图书选品助手</h2><span className="tag">本地书单</span></div>
    <div className="ai-workspace-content">
      <p className="field-help">填写书名、作者、赛道、来源和佣金，可在当前项目中搜索或收藏。增强建议由本地规则生成，评分等参考数据需手工录入。</p>
      <div className="form-row"><label>搜索书单<input aria-label="搜索本地书单" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="书名、作者、赛道或备注" /></label><label>筛选<select aria-label="书单筛选" value={filter} onChange={(event) => setFilter(event.target.value as SelectionFilter)}><option value="all">全部书目</option><option value="favorite">仅收藏</option><option value="created">仅已创作</option><option value="uncreated">仅未创作</option></select></label><span className="field-help">共 {bookEntries.length} 项 · 当前显示 {filtered.length} 项</span><button className="button small" disabled={disabled || exporting || !bookEntries.length} onClick={() => void exportAll()}>{exporting ? '导出中……' : '导出完整书单 XLSX'}</button></div>
      <div role="region" className="ai-candidate" aria-label="本地搜书计划">
        <h3>本地搜书计划</h3>
        <p className="field-help">选择赛道或输入主题，每个关键词生成 1 至 3 页按销量降序排列的搜索链接。先预览，再去重保存。生成链接不会访问网站。</p>
        <fieldset disabled={disabled}>
          <div className="form-row"><label>快捷赛道<select aria-label="快捷搜书赛道" value={searchQuickTrack} onChange={(event) => setSearchQuickTrack(event.target.value)}><option value="">不使用</option>{bookSearchQuickTracks.map((track) => <option key={track} value={track}>{track}</option>)}</select></label><label>自定义搜书主题<input aria-label="搜书主题" maxLength={240} value={searchTopic} onChange={(event) => setSearchTopic(event.target.value)} placeholder="可用逗号分隔多个主题" /></label><label>搜书赛道<input aria-label="搜书赛道" maxLength={80} value={searchCategory} onChange={(event) => setSearchCategory(event.target.value)} placeholder="可选附加赛道" /></label><label>搜书页数<select aria-label="搜书页数" value={searchPages} onChange={(event) => setSearchPages(event.target.value)}><option value="1">每关键词 1 页</option><option value="2">每关键词 2 页</option><option value="3">每关键词 3 页</option></select></label></div>
          <button className="button small" onClick={generateSearchPlan}>生成本地搜书计划</button>
        </fieldset>
        {searchCandidate && <div role="region" className="ai-candidate" aria-label="本地搜书计划候选"><h4>搜书计划候选</h4><p>关键词：{searchCandidate.queries?.join('、') ?? searchCandidate.query} · 每关键词 {searchCandidate.pages} 页 · 已合并 {searchCandidate.urls.length} 个 URL · 排序：销量降序模板</p><ul>{searchCandidate.urls.map((url) => <li key={url}><code>{url}</code></li>)}</ul><p className="field-help">以上是模板 URL，尚未访问外部站点；重复关键词和重复 URL 已合并，保存只记录计划参数和 URL。</p><div className="ai-actions"><button className="button small" disabled={disabled} onClick={saveSearchPlan}>保存本地搜书计划</button><button className="button small" disabled={disabled} onClick={() => setSearchCandidate(null)}>丢弃搜书计划</button></div></div>}
        {project.bookSearchPlan && <div role="region" className="field-help" aria-label="已保存的本地搜书计划"><strong>已保存本地搜书计划</strong><p>关键词：{project.bookSearchPlan.queries?.join('、') ?? project.bookSearchPlan.query} · 每关键词 {project.bookSearchPlan.pages} 页 · URL {project.bookSearchPlan.urls.length} 个 · 排序：销量降序模板</p><ul>{project.bookSearchPlan.urls.map((url) => <li key={url}><code>{url}</code></li>)}</ul><p>只保存本地计划，未访问外部站点，也不代表销量或排名事实。</p><button className="button small" disabled={disabled} onClick={clearSearchPlan}>清除本地搜书计划</button></div>}
      </div>
      <div role="region" className="ai-candidate" aria-label="本地精准添加"><h3>精准添加图书</h3><p className="field-help">填写移动端商品页和备用的电脑版链接，预览后带入新增书目表单。请自行核对链接。</p><fieldset disabled={disabled}><div className="form-row"><label>具体书名<input aria-label="精准添加书名" maxLength={200} value={exactTitle} onChange={(event) => setExactTitle(event.target.value)} placeholder="例如：夜港来信" /></label><label>移动端商品页<input aria-label="移动端商品页" maxLength={2000} value={exactMobileUrl} onChange={(event) => setExactMobileUrl(event.target.value)} placeholder="https://m.example.com/book" /></label><label>电脑版回退链接<input aria-label="电脑版回退链接" maxLength={2000} value={exactDesktopUrl} onChange={(event) => setExactDesktopUrl(event.target.value)} placeholder="https://example.com/book" /></label></div><button className="button small" onClick={generateExactAddPlan}>生成精准添加预览</button></fieldset>
        {exactCandidate && <div role="region" className="ai-candidate" aria-label="本地精准添加候选"><h4>精准添加候选</h4><p>书名：{exactCandidate.title} · 首选：{exactCandidate.preferredUrl === 'mobile' ? '移动端商品页' : '电脑版回退链接'}</p>{exactCandidate.mobileUrl && <p>移动端：<code>{exactCandidate.mobileUrl}</code></p>}{exactCandidate.desktopUrl && <p>电脑版回退：<code>{exactCandidate.desktopUrl}</code></p>}<p className="field-help">仅保存用户提供的链接文本；点击带入后仍需在新增书目表单中明确保存，应用不会打开或验证页面。</p><div className="ai-actions"><button className="button small" disabled={disabled} onClick={adoptExactAddPlan}>带入新增书目表单</button><button className="button small" disabled={disabled} onClick={() => setExactCandidate(null)}>丢弃精准添加候选</button></div></div>}
      </div>
      <details open>
        <summary>{editingId ? '编辑本地书目' : '新增本地书目'}</summary>
        <fieldset disabled={disabled}>
          <div className="form-row"><label>书名<input aria-label="书目名称" maxLength={200} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label><label>作者<input aria-label="书目作者" maxLength={120} value={draft.author} onChange={(event) => setDraft({ ...draft, author: event.target.value })} /></label></div>
          <div className="form-row"><label>赛道／主题<input aria-label="书目赛道" maxLength={80} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label><label>人工佣金<input aria-label="书目佣金" type="number" min="0" step="0.01" value={draft.commission} onChange={(event) => setDraft({ ...draft, commission: event.target.value })} /></label></div>
          <label>来源链接（可选）<input aria-label="书目来源链接" maxLength={2000} value={draft.sourceUrl} onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })} /></label>
          <label>备注<textarea aria-label="书目备注" maxLength={1000} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
          <div className="ai-actions"><button className="button primary" onClick={save}>{editingId ? '保存书目修改' : '加入本地书单'}</button>{editingId && <button className="button" onClick={reset}>取消编辑</button>}</div>
        </fieldset>
      </details>
      {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
      <div className="image-candidates" aria-label="本地书单结果">
        {filtered.length ? filtered.map((entry) => <article className="ai-candidate" key={entry.id}>
          <h3>{entry.favorite ? '★ ' : ''}{entry.title}</h3>
          <p>{entry.author || '未填写作者'} · {entry.category || '未分类'} · 佣金 {entry.commission}</p>
          {entry.sourceUrl && <p className="field-help">来源：{entry.sourceUrl}</p>}
          {entry.notes && <p>{entry.notes}</p>}
          {entry.analysis && <div role="region" className="field-help" aria-label={`已保存的本地增强-${entry.title}`}><strong>本地增强建议 · {entry.analysis.stars}／5</strong><p>平台适配：{entry.analysis.platformFit}</p><p>目标人群：{entry.analysis.audience}</p><p>关键词：{entry.analysis.keywords.join('、')}</p><p>卖点：{entry.analysis.sellingPoints.join('；')}</p><p>依据：仅使用书名、作者、赛道和备注；不代表评论、销量或平台事实。</p></div>}
          <p className="field-help">封面：{entry.coverPath ? pathName(entry.coverPath) : '未登记'} · 详情图 {entry.detailPaths.length}／10</p>
          {entry.detailPaths.length > 0 && <p className="field-help">详情：{entry.detailPaths.map(pathName).join('、')}</p>}
          <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void importBookImages(entry, 'cover')}>导入封面</button><button className="button small" disabled={disabled || entry.detailPaths.length >= 10} onClick={() => void importBookImages(entry, 'details')}>导入详情图</button><button className="button small" disabled={disabled || !entry.coverPath} onClick={() => clearBookImages(entry, 'cover')}>移除封面登记</button><button className="button small" disabled={disabled || !entry.detailPaths.length} onClick={() => clearBookImages(entry, 'details')}>清空详情图</button><button className="button small" disabled={disabled} onClick={() => generateAnalysis(entry)}>生成本地增强建议</button></div>
          {analysisCandidate?.entryId === entry.id && <div role="region" className="ai-candidate" aria-label={`本地增强候选-${entry.title}`}><h4>本地增强候选 · {analysisCandidate.result.stars}／5</h4><p>{analysisCandidate.result.platformFit}</p><p>{analysisCandidate.result.audience}</p><p>关键词：{analysisCandidate.result.keywords.join('、')}</p><p>卖点：{analysisCandidate.result.sellingPoints.join('；')}</p><p className="field-help">固定本地响应，仅依据当前书目字段；不代表评论、销量或平台事实。</p><div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => adoptAnalysis(entry, analysisCandidate.result)}>采用本地增强建议</button><button className="button small" disabled={disabled} onClick={() => setAnalysisCandidate(null)}>丢弃增强候选</button></div></div>}
          {entry.doubanReference && <div role="region" className="field-help" aria-label={`已保存的本地豆瓣参考-${entry.title}`}><strong>本地手工豆瓣参考</strong><p>评分：{entry.doubanReference.rating.toFixed(1)}／10 · 标注人数：{entry.doubanReference.ratingCount}</p>{entry.doubanReference.sourceUrl && <p>来源文字：{entry.doubanReference.sourceUrl}</p>}{entry.doubanReference.note && <p>核对备注：{entry.doubanReference.note}</p>}<p>仅保存用户明确填写的参考，不代表平台事实。</p></div>}
          {referenceDrafts[entry.id] && <div role="region" className="ai-candidate" aria-label={`本地豆瓣参考编辑-${entry.title}`}><h4>录入本地手工豆瓣参考</h4><div className="form-row"><label>评分（0–10）<input aria-label={`豆瓣参考评分-${entry.title}`} type="number" min="0" max="10" step="0.1" value={referenceDrafts[entry.id].rating} onChange={(event) => updateReferenceDraft(entry, { rating: event.target.value })} /></label><label>标注人数<input aria-label={`豆瓣参考人数-${entry.title}`} type="number" min="0" step="1" value={referenceDrafts[entry.id].ratingCount} onChange={(event) => updateReferenceDraft(entry, { ratingCount: event.target.value })} /></label></div><label>来源文字（可选）<input aria-label={`豆瓣参考来源-${entry.title}`} maxLength={2000} value={referenceDrafts[entry.id].sourceUrl} onChange={(event) => updateReferenceDraft(entry, { sourceUrl: event.target.value })} /></label><label>核对备注（可选）<textarea aria-label={`豆瓣参考备注-${entry.title}`} maxLength={500} value={referenceDrafts[entry.id].note} onChange={(event) => updateReferenceDraft(entry, { note: event.target.value })} /></label><p className="field-help">本地手工记录，不访问豆瓣，不验证评分或人数，也不自动更新。</p><div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => saveReference(entry)}>保存本地豆瓣参考</button><button className="button small" disabled={disabled} onClick={() => clearReferenceDraft(entry.id)}>取消</button></div></div>}
          <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => onUseInScript(entry)}>带到文案与分镜</button><button className="button small" disabled={disabled} onClick={() => onUseInBenchmark(entry)}>带入关键词对标</button><button className="button small" disabled={disabled} onClick={() => toggleFavorite(entry)}>{entry.favorite ? '取消收藏' : '收藏'}</button><button className="button small" disabled={disabled} onClick={() => toggleCreated(entry)}>{entry.created ? '取消已创作' : '标记已创作'}</button><button className="button small" disabled={disabled} onClick={() => beginReference(entry)}>{entry.doubanReference ? '编辑本地豆瓣参考' : '添加本地豆瓣参考'}</button>{entry.doubanReference && <button className="button small" disabled={disabled} onClick={() => removeReference(entry)}>移除本地豆瓣参考</button>}<button className="button small" disabled={disabled} onClick={() => { setEditingId(entry.id); setDraft(toDraft(entry)); setError(''); }}>编辑</button><button className="button small" disabled={disabled} onClick={() => remove(entry)}>移除</button></div>
        </article>) : <p className="field-help">暂无匹配书目。可以先手工新增一项，外部采集保持关闭。</p>}
      </div>
    </div>
  </section>;
}
