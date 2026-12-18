import { useRef, useState } from 'react';
import ManuscriptChat, { type ManuscriptTools, type ChatTools } from './ManuscriptChat';
import type { ManuscriptTurn } from '../shared/manuscript-chat';
import { manuscriptDifference, type Manuscript } from '../shared/script-desk';
import { previewManuscriptEdits, type ManuscriptProposal } from '../shared/manuscript-edits';

const example = ['<<<EDIT path="二创稿/当前稿件.md">>>', '<<<OLD>>>', '需要替换的原文', '<<<NEW>>>', '替换后的文字', '<<<END>>>'].join('\n');

export default function ManuscriptChanges({ item, onAdopt, onSave, ...tools }: ManuscriptTools & ChatTools & {
  onSave(turns: ManuscriptTurn[]): boolean;
  item: Manuscript; onAdopt(proposal: ManuscriptProposal): boolean;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [raw, setRaw] = useState('');
  const [proposal, setProposal] = useState<ManuscriptProposal>();
  const [error, setError] = useState('');
  const stale = proposal && (proposal.title !== item.title || proposal.folder !== item.folder || proposal.original !== item.text);
  const diff = proposal && manuscriptDifference(proposal.newTitle ? '' : proposal.original, proposal.result);
  function change(value: string) { setRaw(value); setProposal(undefined); setError(''); }
  function run(action: () => void) {
    setError('');
    try { action(); } catch (cause) { setError(cause instanceof Error ? cause.message : '请核对修改内容。'); }
  }
  function previewReply(value: string) {
    if (raw && value !== raw && !window.confirm('使用这条回复替换尚未采用的修改内容？')) return;
    change(value);
    run(() => setProposal(previewManuscriptEdits(item, value)));
    if (panel.current) {
      panel.current.open = true;
      panel.current.scrollIntoView({ block: 'center' });
    }
  }
  return <>
    <ManuscriptChat {...tools} item={item} onSave={onSave} onPreview={previewReply} />
    <fieldset className="ai-workspace-content" disabled={tools.disabled}>
    <details className="manuscript-edits" ref={panel}>
    <summary>预览并采用外部修改</summary>
    <p className="field-help">可粘贴带说明的回复。目标可写「二创稿/当前稿件.md」或完整稿件路径。一个 FILE 全文块可重写当前稿件或用新标题建稿。可接续多个 EDIT 片段，每处原文至少 6 个字符，须在上一步的结果中唯一。切换稿件会清空尚未采用的修改。</p>
    <details><summary>查看格式示例</summary><pre>{example}</pre><pre>{'<<<FILE path="二创稿/新标题.md">>>\n新稿全文\n<<<END>>>'}</pre><p>也支持旧版 current.md 格式。</p><pre>{'```FILE current.md\n替换后的全文\n```'}</pre></details>
    <label>修改内容<textarea aria-label="修改内容" rows={6} maxLength={100000} placeholder={example} value={raw} onChange={event => change(event.target.value)} /></label>
    <div className="ai-actions">
      <button className="button small" disabled={!raw.trim()} onClick={() => run(() => setProposal(previewManuscriptEdits(item, raw)))}>预览稿件修改</button>
      {raw && <button className="text-button" onClick={() => change('')}>丢弃修改内容</button>}
    </div>
    {proposal && diff && <section aria-label="稿件修改预览">
      <p>{proposal.newTitle ? '将新建稿件「' + (proposal.newFolder ? proposal.newFolder + '/' : '') + proposal.newTitle + '」' : '将修改「' + item.title + '」'}</p>
      <p>共 {proposal.count} 处修改。{proposal.normalized && '匹配时合并了连续空白，请仔细核对。'}</p>
      {stale && <p className="ai-error" role="alert">预览后稿件已改变，请重新预览。</p>}
      <pre><del>{diff.before}</del></pre><pre><ins>{diff.after}</ins></pre>
      <details><summary>查看修改后全文</summary><pre>{proposal.result}</pre></details>
      <button className="button small primary" disabled={stale} onClick={() => run(() => { if (onAdopt(proposal)) change(''); })}>{proposal.newTitle ? '采用并新建稿件' : '采用稿件修改'}</button>
    </section>}
    {error && <p className="ai-error" role="alert">{error}</p>}
    </details>
    </fieldset>
  </>;
}
