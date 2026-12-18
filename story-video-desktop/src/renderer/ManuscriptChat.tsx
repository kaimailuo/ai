import ManuscriptInput, { referenceName } from './ManuscriptInput';
import { hasManuscriptBlocks } from '../shared/manuscript-edits';
import { useContext, useEffect, useRef, useState } from 'react';
import type { Manuscript } from '../shared/script-desk';
import { builtinSkills, type WritingSkill } from '../shared/manuscript-skills';
import { WritingSkills } from './WritingSkills';
import { compressImages, HistoryImages, type ChatImage } from './ManuscriptImages';
import { CHAT_BUDGET, chatContext, chatLength, compressionContext, summaryState, updateSummary, manuscriptHash, type ManuscriptTurn } from '../shared/manuscript-chat';
import { PreparedTask } from '../shared/task-control';
import { TaskCancellationContext } from './TaskCancellationContext';

export interface ManuscriptTools {
  disabled: boolean;
  onBusyChange(value: boolean): void;
  onBeforeTask(): Promise<string>;
  onSettings(): void;
}

export interface ChatTools {
  manuscripts: Manuscript[];
  skills: WritingSkill[];
  onSkills(skills: WritingSkill[]): void;
  unsaved?: ManuscriptTurn;
  onUnsaved(turn?: ManuscriptTurn): void;
}

export default function ManuscriptChat({ item, disabled, onBusyChange, onBeforeTask, onSettings, onSave, onPreview, manuscripts, skills, onSkills, unsaved, onUnsaved }: ManuscriptTools & ChatTools & {
  item: Manuscript; onSave(turns: ManuscriptTurn[]): boolean; onPreview(value: string): void;
}) {
  const [question, setQuestion] = useState('');
  const [draft, setDraft] = useState(true);
  const [source, setSource] = useState(false);
  const [rounds, setRounds] = useState(3);
  const [pending, setPending] = useState(false);
  const [images, setImages] = useState<ChatImage[]>([]);
  const [compressing, setCompressing] = useState(false);
  const processing = useRef(false);
  const [stream, setStream] = useState('');
  const [error, setError] = useState('');
  const active = useRef<PreparedTask | null>(null);
  const scope = useContext(TaskCancellationContext);
  const turns = item.turns ?? [];
  const [skillId, setSkillId] = useState('');
  const allSkills = [...builtinSkills, ...skills];
  const skill = allSkills.find(row => row.id === skillId);
  const [lastSkill, setLastSkill] = useState('');
  const previous = allSkills.find(row => row.id === lastSkill);
  function chooseSkill(id: string) {
    if (skill && skill.id !== id) setLastSkill(skill.id);
    setSkillId(id);
  }
  const [referenceIds, setReferenceIds] = useState<string[]>([]);
  const references = manuscripts.filter(row => referenceIds.includes(row.id) && row.text.trim());
  const context = { ...chatContext(item, question, draft, source, rounds, skill),
    ...(references.length ? { references: references.map(row => ({ title: referenceName(row), text: row.text })) } : {}) };

  const size = chatLength(context);
  const memory = summaryState(turns);
  const compression = compressionContext(turns);
  const [summaryDraft, setSummaryDraft] = useState<string | null>(null);
  const latest = useRef(item); latest.current = item;
  useEffect(() => () => { void active.current?.cancel(id => window.desktop!.cancelAI(id)).catch(() => undefined); }, []);

  async function addImages(files: File[]) {
    if (!files.length || disabled || active.current || processing.current || unsaved) return;
    processing.current = true; setCompressing(true); setError('');
    try { setImages([...images, ...await compressImages(files, images.length)]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '图片处理失败。'); }
    finally { processing.current = false; setCompressing(false); }
  }

  async function send(compact = false) {
    const payload = compact ? compression : context;
    const attachments = compact ? [] : images;
    const api = window.desktop;
    if (!api || active.current || processing.current || disabled || (compact ? !compression.history.length : !question.trim() || turns.length >= 20) || chatLength(payload) > CHAT_BUDGET || unsaved) return;
    const task = new PreparedTask(crypto.randomUUID()); active.current = task;
    const release = scope?.track(() => task.cancel(id => api.cancelAI(id)));
    setPending(true); setError(''); setStream(''); onBusyChange(true);
    let unsubscribe: (() => void) | undefined;
    try {
      const settings = await api.getAISettings();
      if (task.isCancelled) return;
      if (!settings.hasKey || !settings.encryptionAvailable) throw new Error('请先在文本模型设置中配置可用的模型。');
      const refs = compact ? [compression.history.length + ' 轮早期对话', memory.summary && '已有摘要'].filter(Boolean) : [draft && '当前稿件', source && '只读来源', skill && ('写作技能「' + skill.title + '」'), context.summary && '对话摘要', references.length && (references.length + ' 份参考稿件'), context.history.length && ('最近 ' + context.history.length + ' 轮对话')].filter(Boolean);
      if (attachments.length) refs.push(attachments.length + ' 张图片');
      if (!window.confirm('将向 ' + settings.settings.baseUrl + ' 的 ' + settings.settings.model + ' 发送本轮要求' + (refs.length ? '、' + refs.join('、') : '') + '，文字共 ' + chatLength(payload) + ' 字符。一次请求，可能计费。确认发送？')) return;
      const imagePaths: string[] = [];
      for (const image of attachments) {
        if (task.isCancelled) return;
        imagePaths.push((await api.pasteAlbumImage(image.bytes)).path);
      }
      const draftHash = await manuscriptHash(item.text);
      unsubscribe = api.onManuscriptDelta(event => {
        if (event.id === task.id && !task.isCancelled) setStream(old => old + event.text);
      });
      const outcome = await task.run(onBeforeTask, workspaceId => api.runAI({ ...payload, kind: 'manuscript', id: task.id, workspaceId,
        images: attachments.length ? attachments.map(image => image.data) : undefined }, settings.activeProfileRevision));
      if (!outcome || task.isCancelled) { setError('已取消，未采用中途收到的内容。'); return; }
      if (!outcome.ok) throw new Error(outcome.error.message);
      if (outcome.result.kind !== 'manuscript') throw new Error('对话结果类型不匹配。');
      if (compact) { setSummaryDraft(outcome.result.text.trim()); return; }
      const turn: ManuscriptTurn = { id: task.id, question: context.instructions, answer: outcome.result.text,
        at: new Date().toISOString(), model: outcome.result.model, draftHash, withDraft: draft, withSource: source, skill: context.skill };
      if (imagePaths.length) turn.imagePaths = imagePaths;
      setImages([]); setReferenceIds([]);
      if (onSave([...turns, turn])) setQuestion('');
      else onUnsaved(turn);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本次对话未完成。'); }
    finally { unsubscribe?.(); release?.(); active.current = null; setPending(false); setStream(''); onBusyChange(false); }
  }
  async function preview(turn: ManuscriptTurn) {
    setError('');
    if (await manuscriptHash(item.text) !== turn.draftHash || latest.current.text !== item.text) {
      setError('这条回复对应的稿件已改变。请核对后将需要的片段粘贴到外部修改中。'); return;
    }
    onPreview(turn.answer);
  }
  return <section className="ai-workspace-content" aria-label="稿件对话">
    <div className="ai-actions"><h3>稿件对话 · {turns.length} / 20 轮</h3>
      <button className="text-button" disabled={disabled} onClick={onSettings}>文本模型设置</button></div>
    {turns.length > 2 && <details>
      <summary>对话摘要 · 已整理 {memory.through + 1} 轮</summary>
      {memory.summary && <pre>{memory.summary}</pre>}
      <p className="field-help">保留最近两轮，其余可整理成摘要。原记录保留。选择不引用历史时也不发送摘要。</p>
      {!!compression.history.length && <details><summary>查看待压缩内容</summary><pre>{JSON.stringify(compression, null, 2)}</pre></details>}
      <div className="ai-actions">
        <button className="button small" disabled={disabled || !window.desktop?.onManuscriptDelta || compressing || !!unsaved || !compression.history.length || chatLength(compression) > CHAT_BUDGET || summaryDraft !== null} onClick={() => void send(true)}>压缩上下文</button>
        <button className="text-button" disabled={disabled || summaryDraft !== null} onClick={() => setSummaryDraft(memory.summary ?? '')}>手写摘要</button>
        {memory.summary && <button className="text-button" disabled={disabled || summaryDraft !== null} onClick={() => onSave(updateSummary(turns))}>清空摘要</button>}
      </div>
      {chatLength(compression) > CHAT_BUDGET && <p className="field-help">待压缩内容超出预算，可改用手写摘要。</p>}
      {summaryDraft !== null && <>
        <label>摘要草稿<textarea aria-label="摘要草稿" value={summaryDraft} rows={4} onChange={event => setSummaryDraft(event.target.value)} /></label>
        <p className="field-help">{summaryDraft.length} / 300 字符，采用后覆盖前 {turns.length - 2} 轮的摘要。</p>
        <button className="button small" disabled={disabled || !summaryDraft.trim() || summaryDraft.length > 300} onClick={() => {
          if (onSave(updateSummary(turns, summaryDraft))) setSummaryDraft(null);
        }}>采用摘要</button>
        <button className="text-button" onClick={() => setSummaryDraft(null)}>丢弃摘要草稿</button>
      </>}
    </details>}
    {turns.map((turn, index) => <details key={turn.id} open={index === turns.length - 1}>
      <summary>第 {index + 1} 轮 · {turn.model} · {turn.question.slice(0, 36)}</summary>
      <p className="field-help">{new Date(turn.at).toLocaleString()} {turn.withDraft && ' · 引用稿件'}{turn.withSource && ' · 引用来源'}</p>
      {turn.skill && <details><summary>当时使用的技能 · {turn.skill.title}</summary><pre>{turn.skill.markdown}</pre></details>}
      <pre>{turn.question}</pre><pre>{turn.answer}</pre>
      {turn.imagePaths?.length ? <HistoryImages paths={turn.imagePaths} /> : null}
      <div className="ai-actions">
        {hasManuscriptBlocks(turn.answer) && <button className="button small" disabled={disabled} onClick={() => void preview(turn)}>预览回复中的修改</button>}
        <button className="text-button" disabled={disabled || summaryDraft !== null} onClick={() => {
          if (window.confirm('从当前稿件移除第 ' + (index + 1) + ' 轮对话？已采用的修改将保留。' + (memory.summary ? '现有摘要会清空。' : ''))) onSave(updateSummary(turns.filter(entry => entry.id !== turn.id)));
        }}>移除此轮</button>
      </div>
    </details>)}
    {unsaved && <div role="alert">回复仅保留在当前工作区。切换项目或退出前，请整理版本或对话并重新保存。
      <pre>{unsaved.question}</pre><pre>{unsaved.answer}</pre>
      <button className="button small" disabled={disabled} onClick={() => { if (onSave([...turns, unsaved])) { onUnsaved(); setQuestion(''); } }}>重新保存回复</button>
      <button className="text-button" disabled={disabled} onClick={() => {
        if (window.confirm('丢弃尚未保存的这轮对话？')) onUnsaved();
      }}>丢弃未存回复</button></div>}
    <fieldset disabled={disabled || pending || !!unsaved}
      onPaste={event => { if (event.clipboardData.files.length) { event.preventDefault(); void addImages(Array.from(event.clipboardData.files)); } }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDrop={event => { event.preventDefault(); void addImages(Array.from(event.dataTransfer.files)); }}>
      <WritingSkills skills={skills} selected={skill} onSelect={chooseSkill} onChange={onSkills} />
      {previous && previous.id !== skillId && <button type="button" className="text-button" onClick={() => chooseSkill(previous.id)}>切回 {previous.title}</button>}
      <ManuscriptInput value={question} onChange={setQuestion} skills={allSkills} chooseSkill={chooseSkill}
        items={manuscripts.filter(row => row.text.trim() && !referenceIds.includes(row.id) && !(row === item && draft))}
        addReference={id => { if (id === item.id) setDraft(true); else setReferenceIds([...referenceIds, id]); }}
        onSend={() => { if (!compressing && summaryDraft === null && window.desktop?.onManuscriptDelta) void send(); }} />
      {references.map(row => <button key={row.id} type="button" className="text-button" onClick={() => setReferenceIds(referenceIds.filter(id => id !== row.id))}>移除引用 {referenceName(row)}</button>)}
      <label>图片附件 · {images.length} / 6<input type="file" aria-label="添加对话图片" multiple accept="image/png,image/jpeg,image/webp" disabled={compressing || images.length >= 6}
        onChange={event => { void addImages(Array.from(event.target.files ?? [])); event.target.value = ''; }} /></label>
      <p className="field-help">{compressing ? '正在压缩图片…' : '可拖入或粘贴，每张最多 60 MiB。仅发送本轮图片，历史图片不会重发。'}</p>
      <div className="manuscript-images">{images.map((image, i) => <div key={i}>
        <img src={'data:image/jpeg;base64,' + image.data} alt={'待发送图片 ' + (i + 1)} />
        <button className="text-button" disabled={compressing} onClick={() => setImages(images.filter(row => row !== image))}>移除图片 {i + 1}</button>
      </div>)}</div>
      <div className="ai-actions">
        <label><input type="checkbox" checked={draft} onChange={event => setDraft(event.target.checked)} />引用当前稿件</label>
        <label><input type="checkbox" checked={source} onChange={event => setSource(event.target.checked)} />引用只读来源</label>
        <label>引用对话<select value={rounds} onChange={event => setRounds(Number(event.target.value))}>
          {[0, 1, 3, 5, 10, 20].map(count => <option key={count} value={count}>{count ? '最近 ' + count + ' 轮' : '不引用历史'}</option>)}
        </select></label>
      </div>
      <p className={size > CHAT_BUDGET ? 'ai-error' : 'field-help'}>本轮内容 {size} / {CHAT_BUDGET} 字符，包含 {context.history.length} 轮对话。历史回复可能含原稿片段。{size > CHAT_BUDGET && '请减少引用。'}</p>
      <details><summary>核对将发送的内容</summary><pre>{JSON.stringify(context, null, 2)}</pre></details>
      <button className="button primary small" disabled={summaryDraft !== null || compressing || !window.desktop?.onManuscriptDelta || size > CHAT_BUDGET || !question.trim() || turns.length >= 20} onClick={() => void send()}>发送稿件对话</button>
    </fieldset>
    {pending && <div><pre role="status">{stream || '正在准备对话…'}</pre><button className="button small" onClick={() => void active.current?.cancel(id => window.desktop!.cancelAI(id)).catch(() => setError('取消尚未确认，请等待本轮结束。'))}>停止稿件对话</button></div>}
    {error && <p className="ai-error" role="alert">{error}</p>}
  </section>;
}
