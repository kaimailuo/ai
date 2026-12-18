import { useEffect, useState } from 'react';
import type { BookSelectionEntry } from '../shared/book-selection';
import { createBenchmarkDraft, type BenchmarkDraft } from '../shared/benchmark';
import type { Project } from '../shared/project';

type Props = {
  project: Project;
  disabled: boolean;
  seed?: BookSelectionEntry | null;
  onSeedConsumed(): void;
  onChange(changes: Partial<Project>): void;
  onUseInScript(draft: BenchmarkDraft): void;
};

export default function BenchmarkWorkspace({ project, disabled, seed, onSeedConsumed, onChange, onUseInScript }: Props) {
  const drafts = project.benchmark?.drafts ?? [];
  const books = project.bookSelection ?? [];
  const [query, setQuery] = useState('');
  const [sourceBookId, setSourceBookId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!seed) return;
    const value = [seed.title, seed.category].filter(Boolean).join('，');
    setQuery(value);
    setSourceBookId(seed.id);
    setNotes(seed.notes);
    setError('');
    setNotice(`已从书目「${seed.title}」带入本地对标关键词草稿，请确认后保存。`);
    onSeedConsumed();
  }, [onSeedConsumed, seed]);

  const sourceBook = books.find((book) => book.id === sourceBookId);

  function saveDraft() {
    setError(''); setNotice('');
    try {
      const draft = createBenchmarkDraft({ query, sourceBookId: sourceBookId || null, sourceBookTitle: sourceBook?.title ?? '', notes });
      onChange({ benchmark: { drafts: [draft, ...drafts].slice(0, 30) } });
      setNotice(`已保存本地对标草稿：${draft.keywords.join('、')}。未访问外部网站。`);
      setQuery(''); setSourceBookId(''); setNotes('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '对标关键词无效。'); }
  }

  function removeDraft(draft: BenchmarkDraft) {
    if (!window.confirm(`确定移除本地对标草稿「${draft.query}」吗？不会删除书目或本地素材。`)) return;
    onChange({ benchmark: { drafts: drafts.filter((item) => item.id !== draft.id) } });
    setNotice('已移除本地对标草稿。');
  }

  function clearDrafts() {
    if (!drafts.length || !window.confirm('确定清空全部本地对标草稿吗？不会删除书目或本地素材。')) return;
    onChange({ benchmark: { drafts: [] } });
    setNotice('已清空本地对标草稿。');
  }

  return <section className="panel ai-workspace" aria-label="关键词对标">
    <div className="panel-heading"><h2>关键词对标</h2><span className="tag">本地草稿</span></div>
    <div className="ai-workspace-content">
      <p className="field-help">从书目带入关键词，拆分并保存对标草稿，再送到文案与分镜。草稿只保存在当前项目中。</p>
      <fieldset disabled={disabled}>
        <label>对标关键词<textarea aria-label="对标关键词" maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="例如：悬疑，反转\n短故事" /></label>
        <div className="form-row"><label>来源书目<select aria-label="对标来源书目" value={sourceBookId} onChange={(event) => setSourceBookId(event.target.value)}><option value="">不关联书目</option>{books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}</select></label><label>本地备注<textarea aria-label="对标备注" maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="记录想观察的结构或角度" /></label></div>
        <div className="ai-actions"><button className="button primary" onClick={saveDraft}>保存本地对标草稿</button><button className="button" disabled={!drafts.length} onClick={clearDrafts}>清空草稿</button></div>
      </fieldset>
      {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
      <div className="image-candidates" aria-label="本地对标草稿">
        {drafts.length ? drafts.map((draft) => <article className="ai-candidate" key={draft.id}>
          <h3>{draft.query}</h3>
          <p className="field-help">关键词：{draft.keywords.join('、')} · 来源：{draft.sourceBookTitle || '未关联书目'}</p>
          {draft.notes && <p>{draft.notes}</p>}
          <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => onUseInScript(draft)}>带到文案与分镜</button><button className="button small" disabled={disabled} onClick={() => { setQuery(draft.query); setSourceBookId(draft.sourceBookId ?? ''); setNotes(draft.notes); setNotice('已回填本地对标草稿，请修改后另存。'); }}>编辑回填</button><button className="button small" disabled={disabled} onClick={() => removeDraft(draft)}>移除</button></div>
        </article>) : <p className="field-help">暂无本地对标草稿。可以从书目操作“带入关键词对标”，或手工填写关键词。</p>}
      </div>
    </div>
  </section>;
}
