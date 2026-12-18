import { useEffect, useRef, useState } from 'react';
import { batchTextGroups, mergeBatchText, normalizeBatchText, prepareBatchPair, type BatchTextItem } from '../shared/batch-text';
import type { Project } from '../shared/project';

type Episode = BatchTextItem & { relative: string; recordings: File[] };

function RecordingPreview({ file }: { file: File }) {
  const player = useRef<HTMLAudioElement>(null);
  const [detail, setDetail] = useState('');
  useEffect(() => {
    const element = player.current!;
    const url = URL.createObjectURL(file);
    setDetail('');
    element.src = url;
    return () => {
      element.pause(); element.removeAttribute('src'); element.load(); URL.revokeObjectURL(url);
    };
  }, [file]);
  return <div>
    <p className="field-help">匹配配音 · {file.name} {detail}</p>
    <audio aria-label="匹配配音试听" controls preload="metadata" ref={player} style={{ width: '100%' }}
      onLoadedMetadata={event => { const seconds = event.currentTarget.duration; if (Number.isFinite(seconds)) setDetail('· ' + seconds.toFixed(3) + ' 秒'); }}
      onError={() => setDetail('· 无法试听，请核对录音。桌面端采用前会检查能否完整解码。')} />
  </div>;
}

export default function BatchTextWorkspace({ project, disabled, onApply, onBusyChange }: {
  project: Project;
  disabled: boolean;
  onBusyChange(busy: boolean): void;
  onApply(changes: Partial<Project>, source: string): void;
}) {
  const currentScript = project.script;
  const [items, setItems] = useState<Episode[]>([]);
  const [selected, setSelected] = useState(0);
  const [choice, setChoice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadFiles(files: FileList | null) {
    if (!files?.length || loading) return;
    const groups = batchTextGroups(Array.from(files), window.desktop?.localFilePath);
    if (!groups.length || groups.length > 100) { setError('一次请选择 1 至 100 份 TXT 或 Markdown 文案。'); return; }
    setLoading(true); setError(''); setNotice('正在读取文案…');
    const next: Episode[] = [];
    const failures: string[] = [];
    try {
      for (const { file, relative, recordings } of groups) {
        try {
          if (file.size > 120_003) throw new Error('文件过大');
          const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
          next.push({ ...normalizeBatchText(file.name, text), relative, recordings });
        } catch { failures.push(relative); }
      }
      if (next.length) { setItems(next); setSelected(0); setChoice(''); }
      setNotice(next.length ? `已读取 ${next.length} 份文案，${next.filter(row => row.recordings.length).length} 份有同名配音。请核对后采用。` : '没有可用文案，保留上次预览。');
      setError(failures.length ? '未载入 ' + failures.join('、') + '。请使用非空 UTF-8 文本，最多 30000 字符。' : '');
    } finally { setLoading(false); }
  }

  const item = items[selected];
  const recording = item?.recordings.length === 1 ? item.recordings[0] : choice ? item?.recordings[Number(choice)] : undefined;
  async function apply(mode: 'replace' | 'append' | 'pair') {
    if (!item || loading || disabled) return;
    try {
      const script = mode === 'append' ? mergeBatchText(currentScript, item.text) : item.text;
      const action = mode === 'append' ? '追加到当前文案' : '替换当前文案';
      const audio = mode === 'pair' ? recording : undefined;
      if (mode === 'pair' && !audio) return;
      const narrationPath = audio && window.desktop?.localFilePath(audio);
      if (audio && (!narrationPath || !audio.size)) throw new Error('无法关联本地配音，请重新选择非空录音。');
      const question = audio ? `同时将「${audio.name}」设为全片配音，原有按镜配音将保留但不参与导出。换用其他录音将从头播放，保留音量和淡化。` : '当前配音保持。';
      if (!window.confirm(`确认${action}「${item.relative}」？${question}分镜保持，请重新核对计划与审核。`)) return;
      if (narrationPath) {
        setLoading(true); onBusyChange(true); setError(''); setNotice('正在检查配音能否完整解码…');
        try {
          const changes = await prepareBatchPair(project, script, narrationPath, window.desktop!.checkProjectMedia);
          onApply(changes, item.relative);
        } finally { setLoading(false); onBusyChange(false); }
      } else onApply({ script }, item.relative);
      setNotice(`已${action}${audio ? '并设为全片配音' : ''}，请保存项目并核对分镜。`); setError('');
    } catch (cause) { setNotice(''); setError(cause instanceof Error ? cause.message : '文案导入失败。'); }
  }

  return <section className="panel ai-workspace" aria-label="批量文本导入"><div className="panel-heading"><h2>批量文本导入</h2><span className="muted">TXT／Markdown · 本地预览</span></div><div className="ai-workspace-content">
    <p className="field-help">选择多份文案或整个文件夹。文件夹按集号排序，自动查找同目录、同名的配音。只替换或追加文案会保留当前音轨。</p>
    <fieldset disabled={disabled || loading}>
      <label>选择文案和配音<input aria-label="批量文本文件" type="file" multiple accept=".txt,.md,.wav,.m4a,.mp3,.aac,.flac,.ogg" onChange={(event) => { void loadFiles(event.target.files); event.currentTarget.value = ''; }} /></label>
      <label>选择文件夹<input aria-label="多集文案文件夹" type="file" multiple ref={(node) => { if (node) node.webkitdirectory = true; }} onChange={(event) => { void loadFiles(event.target.files); event.currentTarget.value = ''; }} /></label>
      {items.length > 0 && <div className="batch-text-list" role="listbox" aria-label="待导入文本文件">{items.map((entry, index) => <button type="button" role="option" aria-selected={selected === index} className={`text-part${selected === index ? ' selected' : ''}`} key={`${entry.relative}-${index}`} onClick={() => { setSelected(index); setChoice(''); }}><strong>{entry.relative}</strong><span>{entry.text.length} 字符 · {entry.recordings.length} 份配音</span></button>)}</div>}
      {item && <><p className="field-help"><strong>预览 · {item.relative}</strong> · {item.text.length} 字符</p><pre className="batch-text-preview">{item.text}</pre>
        {item.recordings.length > 1 && <label>同名配音<select aria-label="同名配音" value={choice} onChange={(event) => setChoice(event.target.value)}>
          <option value="">请选择一份配音</option>{item.recordings.map((file, index) => <option key={index} value={index}>{file.name} · {file.size} 字节</option>)}
        </select></label>}
        {recording && <RecordingPreview file={recording} />}
        <div className="ai-actions"><button type="button" className="button small" onClick={() => void apply('replace')}>替换当前文案</button><button type="button" className="button small" disabled={!currentScript.trim()} onClick={() => void apply('append')}>追加到当前文案</button>
          {!!item.recordings.length && <button type="button" className="button small" disabled={!recording || !window.desktop?.localFilePath} onClick={() => void apply('pair')}>替换文案并采用全片配音</button>}
        </div></>}
    </fieldset>
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
