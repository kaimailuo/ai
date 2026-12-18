import { useState } from 'react';
import { correctScript, type ScriptCorrections, type ScriptReview } from '../shared/ai';

const labels = { clarity: '表达', continuity: '衔接', style: '风格', verify_fact: '需人工核实', promotion: '广告',
  sensitive: '敏感表述', typo: '错别字', homophone: '同音字', number: '数字', proper_name: '专名' };

export default function ScriptCorrectionsEditor({ report, script, disabled, onApply }: {
  report: ScriptReview; script: string; disabled: boolean; onApply(selected: ScriptCorrections): void;
}) {
  const [edits, setEdits] = useState<ScriptCorrections>({});
  let preview: ReturnType<typeof correctScript> | undefined;
  let error = '';
  try { preview = correctScript(script, report, edits); }
  catch (cause) { error = cause instanceof Error ? cause.message : '无法预览修订。'; }
  return <><p>{report.summary}</p>
    <ol>{report.issues.map((issue, index) => {
      const checked = Object.hasOwn(edits, index);
      return <li key={index}>
        <blockquote>{issue.quote}</blockquote><p>{labels[issue.category]} · {issue.reason}</p><p>建议 · {issue.suggestion}</p>
        <label className="checkbox-row"><input type="checkbox" disabled={disabled} checked={checked}
          onChange={() => {
            const next = { ...edits };
            if (checked) delete next[index];
            else next[index] = issue.replacement ?? issue.quote;
            setEdits(next);
          }} />修订第 {index + 1} 处</label>
        {checked && <label>替换文字（留空删除原文片段）<textarea aria-label={`第 ${index + 1} 处替换文字`} rows={2}
          disabled={disabled} maxLength={1000} value={edits[index]} onChange={event => setEdits({ ...edits, [index]: event.target.value })} /></label>}
      </li>;
    })}</ol>
    {error && <p className="ai-error" role="alert">{error}</p>}
    {preview && preview.count > 0 && <><h4>修订后全文</h4><pre aria-label="修订后全文">{preview.result}</pre>
      <button className="button primary" disabled={disabled} onClick={() => onApply(edits)}>采用 {preview.count} 处修订并保留原文</button>
      <p className="field-help">采用后请重新核对分镜和制作计划。原文与修订结果保存在改写记录中。</p></>}
  </>;
}
