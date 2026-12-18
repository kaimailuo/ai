import { useContext, useEffect, useRef, useState } from 'react';
import type { AISettingsView } from '../shared/ai';
import type { Project, Scene } from '../shared/project';
import { speechClipMatches, speechSceneDuration, type SpeechClip, type SpeechItem, type SpeechProgress } from '../shared/speech';
import { speechVoiceForSpeaker } from '../shared/podcast';
import { activateVoiceProfile, addVoiceHistory, addVoiceProfile, emptyVoiceLab, mergeVoiceHistory, removeVoiceHistory, removeVoiceProfile, updateVoiceProfile, type VoiceLabPreview, type VoiceLabPreviewProgress, type VoiceLabScanResult, type VoiceProfile } from '../shared/voice-lab';
import { mergeCandidateItems, PreparedTask } from '../shared/task-control';
import { TaskCancellationContext } from './TaskCancellationContext';
import { useProductionGenerator } from './ProductionGenerationContext';
import AudioFadeEditor from './AudioFadeEditor';
import { localSpeechClip } from './local-speech';

export type SpeechWorkspaceView = 'scenes' | 'lab';

function localFileName(value: string | null | undefined): string {
  return value?.split(/[\\/]/).pop() || '尚未选择样本';
}

function LocalSpeechPlayer({ clip, disabled }: { clip: SpeechClip; disabled: boolean }) {
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function load() {
    if (!window.desktop?.previewSpeech || loading) return;
    setLoading(true); setError('');
    try {
      const data = await window.desktop.previewSpeech(clip.path);
      if (clip.localWaveHash && (await localSpeechClip(clip.path, clip.text, data)).localWaveHash !== clip.localWaveHash) {
        if (mounted.current) setError('本地录音已改变，请重新导入。');
        return;
      }
      if (mounted.current) setSource(data);
    } catch { if (mounted.current) setError('无法读取配音，请检查本地文件或重新生成。'); }
    finally { if (mounted.current) setLoading(false); }
  }
  return <div className="speech-player">
    {!source ? <button className="button small" disabled={disabled || loading} onClick={() => void load()}>{loading ? '读取中……' : '加载试听'}</button> : <audio aria-label="本地配音试听" controls preload="metadata" src={source} onError={() => setError('音频解码失败，请重新生成支持的 WAV。')} onPlay={(event) => { document.querySelectorAll('audio').forEach((audio) => { if (audio !== event.currentTarget) audio.pause(); }); }} />}
    {error && <p className="ai-error" role="alert">{error}</p>}
  </div>;
}

function VoiceLabEditor({ project, disabled, onChange }: { project: Project; disabled: boolean; onChange(changes: Partial<Project>): void }) {
  const lab = project.voiceLab ?? emptyVoiceLab;
  const savedPreview = lab.preview ?? { text: '清晨的第一缕阳光落在窗台上。', voice: 'voice-lab-local', speed: 1 };
  const [draft, setDraft] = useState({ name: '', voice: '', provider: '本地记录', language: 'zh-CN', samplePath: '', consentRecorded: false, notes: '' });
  const [error, setError] = useState('');
  const [scan, setScan] = useState<VoiceLabScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [previewText, setPreviewText] = useState(savedPreview.text);
  const [previewVoice, setPreviewVoice] = useState(savedPreview.voice);
  const [previewSpeed, setPreviewSpeed] = useState(savedPreview.speed);
  const [preview, setPreview] = useState<VoiceLabPreview | null>(null);
  const [previewSource, setPreviewSource] = useState('');
  const [previewProgress, setPreviewProgress] = useState<VoiceLabPreviewProgress | null>(null);
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [directoryMessage, setDirectoryMessage] = useState('');
  const active = lab.profiles.find((item) => item.id === lab.activeProfileId);
  useEffect(() => window.desktop?.onVoiceLabProgress?.((progress) => setPreviewProgress(progress)), []);

  function changeProfile(id: string, changes: Partial<Omit<VoiceProfile, 'id' | 'createdAt'>>) {
    try { onChange({ voiceLab: updateVoiceProfile(lab, id, changes) }); setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '音色资料无效。'); }
  }

  function add() {
    try {
      const profile = {
        id: crypto.randomUUID(), name: draft.name, voice: draft.voice, provider: draft.provider,
        language: draft.language, samplePath: draft.samplePath.trim() || null, consentRecorded: draft.consentRecorded,
        notes: draft.notes, createdAt: new Date().toISOString(),
      } satisfies VoiceProfile;
      onChange({ voiceLab: addVoiceProfile(lab, profile) });
      setDraft({ name: '', voice: '', provider: '本地记录', language: 'zh-CN', samplePath: '', consentRecorded: false, notes: '' });
      setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '音色资料无效。'); }
  }

  function select(profile: VoiceProfile) {
    onChange({ voiceLab: activateVoiceProfile(lab, profile.id), speechOptions: { ...(project.speechOptions ?? { voice: '', speed: 1 }), voice: profile.voice } });
  }

  function addHistory(profile: VoiceProfile) {
    if (!profile.samplePath) return;
    try {
      onChange({ voiceLab: addVoiceHistory(lab, { id: crypto.randomUUID(), name: localFileName(profile.samplePath), path: profile.samplePath, voice: profile.voice, provider: profile.provider, createdAt: new Date().toISOString(), manifestVersion: null }) });
      setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '配音历史记录无效。'); }
  }

  async function chooseSample(id?: string) {
    if (!window.desktop?.importAudio) return;
    try {
      const path = await window.desktop.importAudio();
      if (!path) return;
      if (id) changeProfile(id, { samplePath: path });
      else setDraft((old) => ({ ...old, samplePath: path }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : '样本文件选择失败。'); }
  }

  async function revealSample(path: string) {
    if (!window.desktop?.revealAudio) return;
    try { await window.desktop.revealAudio(path); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '无法定位样本文件。'); }
  }

  async function openAudioDirectory(path: string) {
    if (!window.desktop?.openAudioDirectory) return;
    try { setDirectoryMessage(`已打开音频目录：${await window.desktop.openAudioDirectory(path)}`); setError(''); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '无法打开音频目录。'); }
  }

  async function saveAudioCopy(path: string) {
    if (!window.desktop?.saveAudioCopy) return;
    try {
      const saved = await window.desktop.saveAudioCopy(path);
      if (saved) setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '另存音频失败。'); }
  }

  async function savePreviewMp3(path: string) {
    if (!window.desktop?.saveVoiceLabPreviewMp3) return;
    try {
      const saved = await window.desktop.saveVoiceLabPreviewMp3(path);
      if (saved) setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '另存 MP3 失败。'); }
  }

  async function scanHistory() {
    if (!window.desktop?.scanVoiceLabDirectory || scanning) return;
    setScanning(true); setError('');
    try { setScan(await window.desktop.scanVoiceLabDirectory()); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '配音历史扫描失败。'); }
    finally { setScanning(false); }
  }

  async function generatePreview() {
    if (!window.desktop?.generateVoiceLabPreview || generatingPreview) return;
    setGeneratingPreview(true); setError(''); setDirectoryMessage(''); setPreview(null); setPreviewSource(''); setPreviewProgress(null);
    try {
      onChange({ voiceLab: { ...lab, preview: { text: previewText.trim(), voice: previewVoice.trim(), speed: previewSpeed } } });
      const result = await window.desktop.generateVoiceLabPreview({ text: previewText, voice: previewVoice, speed: previewSpeed });
      setPreview(result);
      setPreviewSource(await window.desktop.previewSpeech(result.path));
    } catch (caught) { setError(caught instanceof Error ? caught.message : '本地试听生成失败。'); }
    finally { setGeneratingPreview(false); }
  }

  function addPreviewToHistory() {
    if (!preview) return;
    try {
      onChange({ voiceLab: addVoiceHistory({ ...lab, preview: { text: previewText.trim(), voice: previewVoice.trim(), speed: previewSpeed } }, { id: crypto.randomUUID(), name: `本地试听 · ${preview.voice}`, path: preview.path, voice: preview.voice, provider: preview.model, createdAt: preview.createdAt, manifestVersion: null }) });
      setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : '本地试听加入历史失败。'); }
  }

  function importScan() {
    if (!scan) return;
    try {
      const merged = mergeVoiceHistory(lab, scan.candidates.map((candidate) => ({ ...candidate, id: crypto.randomUUID() })));
      onChange({ voiceLab: merged.lab });
      setScan(null);
      setError(`已导入 ${merged.added} 条扫描记录${merged.skipped ? `，跳过 ${merged.skipped} 条重复或超出上限的记录` : ''}。`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : '配音历史导入失败。'); }
  }

  return <div className="voice-lab-editor" aria-label="本地音色资料库">
    <section className="ai-candidate" aria-label="本地固定配音试听">
      <div className="panel-heading"><h3>本地测试音</h3><span className="tag">不调用模型</span></div>
      <p className="field-help">最多输入 10000 个字符。音色标识改变测试音的音高，文字长度和语速影响各段时长。试听和导出仅包含测试音，不朗读文字。</p>
      <label>试听文字<textarea aria-label="配音实验室试听文字" maxLength={10000} rows={4} disabled={disabled || generatingPreview} value={previewText} onChange={(event) => setPreviewText(event.target.value)} /></label>
      <div className="form-row"><label>音色标识<input aria-label="配音实验室试听音色" maxLength={200} disabled={disabled || generatingPreview} value={previewVoice} onChange={(event) => setPreviewVoice(event.target.value)} /></label><label>语速<input aria-label="配音实验室试听语速" type="number" min={0.25} max={4} step={0.05} disabled={disabled || generatingPreview} value={previewSpeed} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value)) setPreviewSpeed(Math.max(0.25, Math.min(4, value))); }} /></label></div>
      <div className="ai-actions"><button className="button" disabled={disabled || !window.desktop?.generateVoiceLabPreview || generatingPreview || !previewText.trim() || !previewVoice.trim()} onClick={() => void generatePreview()}>{generatingPreview ? '生成中……' : '生成本地试听'}</button>{preview && <><button className="button small" disabled={disabled} onClick={() => void saveAudioCopy(preview.path)}>另存本地配音</button><button className="button small" disabled={disabled || !window.desktop?.saveVoiceLabPreviewMp3} onClick={() => void savePreviewMp3(preview.path)}>另存 MP3</button><button className="button small" disabled={disabled || !window.desktop?.openAudioDirectory} onClick={() => void openAudioDirectory(preview.path)}>打开目录</button><button className="button small" disabled={disabled} onClick={addPreviewToHistory}>加入配音历史</button><button className="button small" disabled={disabled} onClick={() => void revealSample(preview.path)}>在 Finder 中查看</button></>}</div>
      {previewProgress && <div className="image-progress" role="status"><span>{previewProgress.message}</span><progress max={previewProgress.total} value={previewProgress.completed} /></div>}
      {directoryMessage && <p className="ai-status" role="status">{directoryMessage}</p>}
      {preview && <div className="ai-status" role="status"><p>{preview.voice} · {preview.speed} 倍速 · {preview.segments} 段 · {preview.duration.toFixed(3)} 秒 · {preview.model}</p>{previewSource && <audio aria-label="本地固定配音试听" controls preload="metadata" src={previewSource} />}</div>}
    </section>
    <div className="panel-heading"><h3>本地音色资料</h3><span className="muted">{lab.profiles.length}/30</span></div>
    <p className="field-help">保存可复用的音色标识和本地备注，设为当前音色后会同步到按镜配音设置。样本路径只作本机资料记录，不上传、不调用克隆服务。</p>
    {active && <p className="ai-status" role="status">当前音色：{active.name} · {active.voice}</p>}
    <div className="voice-lab-profile-list">
      {lab.profiles.map((profile) => <article className={`ai-candidate ${profile.id === lab.activeProfileId ? 'selected' : ''}`} key={profile.id} aria-label={`音色资料 ${profile.name}`}>
        <div className="form-row"><label>名称<input disabled={disabled} value={profile.name} onChange={(event) => changeProfile(profile.id, { name: event.target.value })} /></label><label>音色标识<input disabled={disabled} value={profile.voice} onChange={(event) => changeProfile(profile.id, { voice: event.target.value })} /></label></div>
        <div className="form-row"><label>提供商<input disabled={disabled} value={profile.provider} onChange={(event) => changeProfile(profile.id, { provider: event.target.value })} /></label><label>语言<input disabled={disabled} value={profile.language} onChange={(event) => changeProfile(profile.id, { language: event.target.value })} /></label></div>
        <label>样本路径（仅记录）<input disabled={disabled} value={profile.samplePath ?? ''} onChange={(event) => changeProfile(profile.id, { samplePath: event.target.value || null })} placeholder="可手填本机音频路径" /></label>
        <div className="field-help">{localFileName(profile.samplePath)}{profile.samplePath && <span> · 不上传、不复制源文件</span>}</div>
        <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void chooseSample(profile.id)}>选择样本文件</button>{profile.samplePath && <><button className="button small" disabled={disabled} onClick={() => void revealSample(profile.samplePath!)}>在 Finder 中查看</button><button className="button small" disabled={disabled} onClick={() => void saveAudioCopy(profile.samplePath!)}>另存音频</button></>}</div>
        <label className="checkbox-row"><input type="checkbox" disabled={disabled} checked={profile.consentRecorded} onChange={(event) => changeProfile(profile.id, { consentRecorded: event.target.checked })} />已记录本地使用同意</label>
        <label>备注<textarea disabled={disabled} rows={2} value={profile.notes} onChange={(event) => changeProfile(profile.id, { notes: event.target.value })} /></label>
        <div className="ai-actions"><button className="button small" disabled={disabled || profile.id === lab.activeProfileId} onClick={() => select(profile)}>设为当前音色</button>{profile.samplePath && <button className="button small" disabled={disabled} onClick={() => addHistory(profile)}>加入配音历史</button>}<button className="button small" disabled={disabled} onClick={() => { if (window.confirm(`移除本地音色资料“${profile.name}”？不会删除样本文件。`)) onChange({ voiceLab: removeVoiceProfile(lab, profile.id) }); }}>移除资料</button></div>
      </article>)}
    </div>
    <section className="ai-candidate" aria-label="配音历史">
      <div className="panel-heading"><h3>配音历史</h3><span className="muted">{lab.history.length}/100</span></div>
      <p className="field-help">保留本机音频路径和已知音色资料，便于回看与定位；不会复制、删除或上传原文件。可扫描选定目录中的 MP3／WAV 等文件，并在发现 `voicelab_manifest_v1` 清单时恢复 voice、提供商和时间字段。</p>
      <div className="ai-actions"><button className="button small" disabled={disabled || scanning} onClick={() => void scanHistory()}>{scanning ? '扫描中……' : '扫描本地配音历史'}</button>{scan && <button className="button small" disabled={disabled || !scan.candidates.length} onClick={importScan}>导入扫描结果</button>}</div>
      {scan && <div className="ai-status" role="status"><p>扫描目录：{scan.directory}</p><p>发现 {scan.candidates.length} 条音频，检查 {scan.inspectedFiles} 个文件，清单 {scan.manifestFiles} 份，跳过 {scan.skippedFiles} 项。</p>{scan.candidates.length > 0 && <ul>{scan.candidates.slice(0, 12).map((candidate) => <li key={candidate.path}>{candidate.name} · {candidate.voice || '未记录 voice'} · {candidate.manifestVersion ?? '无清单'}</li>)}</ul>}{scan.candidates.length > 12 && <p>其余记录将在明确导入时一并处理。</p>}{scan.warnings.map((warning) => <p className="ai-error" key={warning}>{warning}</p>)}</div>}
      {lab.history.length === 0 ? <p className="field-help">还没有历史记录。先为本地音色资料登记样本，再加入配音历史。</p> : <div className="voice-lab-profile-list">{lab.history.map((entry) => <article className="ai-candidate" key={entry.id} aria-label={`配音历史 ${entry.name}`}>
        <h4>{entry.name}</h4>
        <p className="field-help">{entry.voice || '未记录 voice'} · {entry.provider} · {new Date(entry.createdAt).toLocaleString()}</p>
        <p className="field-help" title={entry.path}>{entry.path}</p>
        <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void revealSample(entry.path)}>在 Finder 中查看</button><button className="button small" disabled={disabled} onClick={() => void saveAudioCopy(entry.path)}>另存音频</button><button className="button small" disabled={disabled} onClick={() => { if (window.confirm(`移除配音历史“${entry.name}”？不会删除音频文件。`)) onChange({ voiceLab: removeVoiceHistory(lab, entry.id) }); }}>移除记录</button></div>
      </article>)}</div>}
    </section>
    <div className="ai-candidate">
      <h4>新增本地音色资料</h4>
      <div className="form-row"><label>名称<input disabled={disabled} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="例如：晨读女声" /></label><label>音色标识<input disabled={disabled} value={draft.voice} onChange={(event) => setDraft({ ...draft, voice: event.target.value })} placeholder="例如：voice-local-morning" /></label></div>
      <div className="form-row"><label>提供商<input disabled={disabled} value={draft.provider} onChange={(event) => setDraft({ ...draft, provider: event.target.value })} /></label><label>语言<input disabled={disabled} value={draft.language} onChange={(event) => setDraft({ ...draft, language: event.target.value })} /></label></div>
      <label>样本路径（仅记录）<input disabled={disabled} value={draft.samplePath} onChange={(event) => setDraft({ ...draft, samplePath: event.target.value })} placeholder="可留空；也可通过原生音频面板选择" /></label>
      <div className="field-help">{localFileName(draft.samplePath || null)}{draft.samplePath && <span> · 不上传、不复制源文件</span>}</div>
      <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void chooseSample()}>选择样本文件</button>{draft.samplePath && <button className="button small" disabled={disabled} onClick={() => void revealSample(draft.samplePath)}>在 Finder 中查看</button>}</div>
      <label className="checkbox-row"><input type="checkbox" disabled={disabled} checked={draft.consentRecorded} onChange={(event) => setDraft({ ...draft, consentRecorded: event.target.checked })} />已记录本地使用同意</label>
      <label>备注<textarea disabled={disabled} rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
      <button className="button" disabled={disabled || !draft.name.trim() || !draft.voice.trim() || lab.profiles.length >= 30} onClick={add}>保存本地音色资料</button>
    </div>
    {error && <p className="ai-error" role="alert">{error}</p>}
  </div>;
}

interface Props {
  project: Project;
  selected: number;
  disabled: boolean;
  view?: SpeechWorkspaceView;
  settingsRevision: number;
  onOpenSettings(): void;
  onBusyChange(busy: boolean): void;
  onBeforeTask(): Promise<string>;
  onChange(changes: Partial<Project>): void;
  onUse(sceneId: string, clip: SpeechClip): void;
  onView?(view: SpeechWorkspaceView): void;
}

export default function SpeechWorkspace(props: Props) {
  const cancellation = useContext(TaskCancellationContext);
  const [settings, setSettings] = useState<AISettingsView | null>(null);
  const [items, setItems] = useState<SpeechItem[]>([]);
  const [local, setLocal] = useState<{ sceneId: string; clip: SpeechClip; preview: string } | null>(null);
  const [progress, setProgress] = useState<SpeechProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const activeTask = useRef<PreparedTask | null>(null);
  const scene = props.project.scenes[props.selected] ?? props.project.scenes[0];
  const options = props.project.speechOptions ?? { voice: '', speed: 1 };
  const expectedOptions = (item: Scene) => ({ voice: speechVoiceForSpeaker(item.speaker, options, props.project.podcast), speed: options.speed });
  const configuredForScene = (item: Scene) => Boolean(settings?.hasKey && settings.encryptionAvailable && expectedOptions(item).voice);
  const configured = Boolean(settings?.hasKey && settings.encryptionAvailable && props.project.scenes.every(configuredForScene));
  const missing = props.project.scenes.filter((item) => !item.speech || !speechClipMatches(item.speech, item.text, expectedOptions(item)));
  const pendingCandidates = missing.some((item) => (local?.sceneId === item.id && local.clip.text === item.text.trim()) || items.some((candidate) => candidate.ok && candidate.sceneId === item.id && speechClipMatches(candidate.clip, item.text, expectedOptions(item))));
  const localIndex = local ? props.project.scenes.findIndex((item) => item.id === local.sceneId) : -1;
  const localStale = local && local.clip.text !== props.project.scenes[localIndex]?.text.trim();
  async function importRecording() {
    if (!window.desktop || props.disabled || !scene.text.trim()) return;
    props.onBusyChange(true); setError(''); setMessage('');
    try {
      const path = await window.desktop.importAudio();
      if (!path) return;
      const preview = await window.desktop.previewSpeech(path);
      const clip = await localSpeechClip(path, scene.text, preview);
      setLocal({ sceneId: scene.id, clip, preview });
    } catch { setError('请选择完整的 PCM16 WAV，最长 60 秒、最大 24 MiB。原配音已保留。'); }
    finally { props.onBusyChange(false); }
  }
  async function adoptRecording() {
    if (!window.desktop || !local || localStale || props.disabled) return;
    props.onBusyChange(true); setError('');
    try {
      const { clip, sceneId } = local;
      const current = await window.desktop.previewSpeech(clip.path);
      if (current !== local.preview) throw new Error('录音已变化');
      props.onUse(sceneId, clip); setLocal(null); setMessage('已采用本地录音，切换至按镜配音并同步时长。请检查字幕。');
    } catch { setError('录音已改变或无法读取，请重新导入。'); }
    finally { props.onBusyChange(false); }
  }
  useProductionGenerator('speech', { project: props.project, pendingCandidates, blocked: props.disabled || running ? '当前工具正在处理任务，请等待或停止。' : !configured ? '请先配置配音模型和音色。' : pendingCandidates ? '待修复范围已有有效配音候选，请先试听并采用或丢弃，未重复生成。' : !missing.length ? '当前配音引用已齐全；请试听审核或在原工具恢复时长，不自动重新配音。' : '', run: () => generate(missing) });

  useEffect(() => {
    let disposed = false;
    void window.desktop?.getSpeechSettings?.().then((view) => { if (!disposed) setSettings(view); }).catch(() => { if (!disposed) setError('无法读取配音配置，请重启新版客户端或检查设置。'); });
    return () => { disposed = true; };
  }, [props.settingsRevision]);
  useEffect(() => {
    const unsubscribe = window.desktop?.onSpeechProgress?.((event) => { if (event.jobId === activeTask.current?.id) setProgress(event); });
    return () => { unsubscribe?.(); void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => undefined); };
  }, []);

  function cancel() {
    void activeTask.current?.cancel((id) => window.desktop!.cancelAI(id)).catch(() => setError('取消请求未确认，请检查任务状态；不要重复生成。'));
  }

  async function generate(scenes: Scene[]) {
    if (activeTask.current || !settings || !window.desktop?.generateSpeech || !scenes.length) return;
    if (scenes.some((item) => !item.text.trim())) { setError('本次范围内有空配音稿，请先填写每镜配音文字。'); return; }
    if (scenes.some((item) => !configuredForScene(item))) { setError('双人播客需要先填写主持人和主讲人的 voice 标识。'); return; }
    if (!window.confirm(`将向 ${settings.settings.baseUrl} 使用模型 ${settings.settings.model}，逐镜发送最多 ${scenes.length} 次配音请求。${props.project.podcast?.enabled ? '双人播客将按主持人／主讲人分别发送 voice 标识；' : `音色 ${options.voice.trim()}；`}语速 ${options.speed}。仅发送各镜配音稿，不发送独立字幕时间轴、图片或音频；可能计费，不自动重试。结果需试听并确认采用，采用后将调整镜头时长并切为按镜配音模式，已有字幕时间轴需要检查确认，是否继续？`)) return;
    const id = crypto.randomUUID(); const task = new PreparedTask(id); activeTask.current = task;
    const release = cancellation?.track(() => task.cancel((taskId) => window.desktop!.cancelAI(taskId)));
    setRunning(true); props.onBusyChange(true); setError(''); setMessage('正在生成配音候选，不会自动修改镜头……');
    setProgress({ jobId: id, total: scenes.length, completed: 0, message: '准备配音' });
    try {
      const outcome = await task.run(props.onBeforeTask, (workspaceId) => window.desktop!.generateSpeech({
        id, workspaceId, ...options, voice: options.voice.trim(),
        scenes: scenes.map((item) => ({ sceneId: item.id, text: item.text.trim(), voice: expectedOptions(item).voice })),
      }, settings.activeProfileRevision));
      if (!outcome) { setMessage('配音任务已取消，尚未发送生成请求。'); return; }
      if (!outcome.ok) { setError(outcome.error.message); setMessage(''); return; }
      const batch = outcome.batch;
      if (batch.warning) setError(batch.warning);
      setItems((old) => mergeCandidateItems(old, batch.items));
      const success = batch.items.filter((item) => item.ok).length;
      setMessage(`${batch.state === 'cancelled' ? '配音已取消' : batch.state === 'stopped' ? '配音已停止' : '配音已完成'}：成功 ${success}，失败 ${batch.items.length - success}，未执行 ${batch.total - batch.items.length}。成功候选已保留，需确认采用；取消／超时不保证服务端停止计费。`);
    } catch {
      if (task.isCancelled) setMessage('配音任务已取消；请核对草稿状态，未自动重发。');
      else { setError('配音任务未完成，请检查客户端状态，不要盲目重复调用。'); setMessage(''); }
    } finally { release?.(); activeTask.current = null; setRunning(false); props.onBusyChange(false); }
  }

  function retry(item: SpeechItem & { ok: false }) {
    const current = props.project.scenes.find((entry) => entry.id === item.sceneId);
    if (!current || props.disabled) return;
    void generate([current]);
  }

  const view = props.view ?? 'scenes';
  const heading = view === 'lab' ? '配音实验室' : 'AI 按镜配音';
  return <section className="panel ai-workspace" aria-label="AI 按镜配音" data-speech-workspace-view={view}>
    <div className="panel-heading"><h2>{heading}</h2><button className="text-button" disabled={props.disabled} onClick={props.onOpenSettings}>配音模型设置</button></div>
    <div className="ai-workspace-content">
      <div className="workspace-tabs" role="tablist" aria-label="配音工作台">
        <button className={`text-button ${view === 'scenes' ? 'selected' : ''}`} role="tab" aria-selected={view === 'scenes'} disabled={props.disabled} onClick={() => props.onView?.('scenes')}>AI 按镜配音</button>
        <button className={`text-button ${view === 'lab' ? 'selected' : ''}`} role="tab" aria-selected={view === 'lab'} disabled={props.disabled} onClick={() => props.onView?.('lab')}>配音实验室</button>
      </div>
      {view === 'lab' && <><p className="field-help">在项目中登记音色和样本，查看本地配音历史。要生成朗读，请切换到「AI 按镜配音」。</p><VoiceLabEditor project={props.project} disabled={props.disabled} onChange={props.onChange} /></>}
      <p className="ai-provider">{settings?.hasKey ? `${settings.settings.model} · ${settings.settings.baseUrl}` : '尚未配置配音模型；与文本、图片模型独立，不复用 Key。'}</p>
      <label>导出配音模式<select aria-label="导出配音模式" disabled={props.disabled} value={props.project.narrationMode ?? 'global'} onChange={(event) => props.onChange({ narrationMode: event.target.value as 'global' | 'scenes' })}><option value="global">全片配音（导入音频）</option><option value="scenes">按镜配音（缺配音镜头静音）</option></select></label>
      <div className="ai-actions"><button className="button small" disabled={props.disabled || !window.desktop || !scene.text.trim() || !!local} onClick={() => void importRecording()}>导入本镜录音</button>
        <span className="field-help">先填写配音稿。仅支持 60 秒、24 MiB 以内的 PCM16 WAV。</span></div>
      {local && <article className="ai-candidate" aria-label="本地录音候选">
        <h3>分镜 {localIndex < 0 ? '已移除' : localIndex + 1} · {localFileName(local.clip.path)}</h3>
        <p>{local.clip.text}</p>
        <audio controls preload="metadata" aria-label="试听导入录音" src={local.preview} />
        <p className="field-help">请试听并核对文案。采用后切换为按镜配音，镜头时长调整为 {speechSceneDuration(local.clip.duration).toFixed(3)} 秒。</p>
        {localStale && <p className="ai-error">分镜已移除或配音稿已更改，请重新核对。</p>}
        <div className="ai-actions"><button className="button primary" disabled={props.disabled || !!localStale} onClick={() => void adoptRecording()}>采用本地录音</button>
          <button className="button" disabled={props.disabled} onClick={() => setLocal(null)}>丢弃录音候选</button></div>
      </article>}
      <div className="form-row"><label>默认音色标识<input aria-label="配音音色标识" maxLength={200} disabled={props.disabled} placeholder="填写服务商提供的 voice 标识" value={options.voice} onChange={(event) => props.onChange({ speechOptions: { ...options, voice: event.target.value } })} /></label><label>语速<input aria-label="配音语速" type="number" min={0.25} max={4} step={0.05} disabled={props.disabled} value={options.speed} onChange={(event) => { const speed = event.target.valueAsNumber; if (Number.isFinite(speed)) props.onChange({ speechOptions: { ...options, speed: Math.max(0.25, Math.min(4, speed)) } }); }} /></label></div>
      <div className="ai-actions"><button className="button" disabled={props.disabled || !configured || !scene.text.trim()} onClick={() => void generate([scene])}>生成当前分镜配音</button><button className="button" disabled={props.disabled || !configured || !missing.length} onClick={() => void generate(missing)}>批量生成缺失或过期配音</button><button className="button" disabled={props.disabled || !configured} onClick={() => void generate(props.project.scenes)}>重新生成全部分镜配音</button>{running && <button className="button" onClick={cancel}>取消配音任务</button>}</div>
      <p className="field-help">配音使用各镜「配音稿／旧模式整镜字幕」，不使用独立字幕时间轴，也不自动拼接全文。启用双人播客时按每镜主持人／主讲人 voice 路由；仅支持完整 PCM16 WAV，单镜最长 60 秒。采用后镜头时长按音频向上取整到 30 FPS（至少 1 秒），已有字幕时间轴需检查确认。两种配音模式不叠加，全片引用仍保留；缺失／过期批量比较文字、角色 voice、语速与引用，不检测磁盘文件，审核时才检查文件。每镜保留最新成功候选，后续失败单独显示，不自动重试；失败项可由你明确点击“重试此镜”再次发送单镜请求。未采用候选不随项目恢复，替换／移除不会删除文件，暂无配音版本切回。</p>
      {running && progress && <div className="image-progress" role="status"><span>{progress.message}</span><progress max={progress.total} value={progress.completed} /></div>}
      {message && <p className="ai-status" role="status">{message}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
      <div className="speech-candidates">{items.map((item) => {
        const index = props.project.scenes.findIndex((entry) => entry.id === item.sceneId);
        const stale = index < 0 || props.project.scenes[index].text.trim() !== item.text || (item.ok && !speechClipMatches(item.clip, props.project.scenes[index].text, expectedOptions(props.project.scenes[index])));
        return <article className="ai-candidate" key={`${item.sceneId}-${item.ok ? 'success' : 'error'}`} aria-label={`分镜 ${index < 0 ? '已移除' : index + 1} 配音候选`}><h3>分镜 {index < 0 ? '已移除' : index + 1} · {item.ok ? '配音候选' : '配音失败'}</h3>
          {item.ok ? <><p>{item.text}</p><p className="field-help">{item.clip.model} · {item.clip.voice} · {item.clip.speed} 倍速 · 音频 {item.clip.duration.toFixed(3)} 秒 → 镜头 {speechSceneDuration(item.clip.duration).toFixed(3)} 秒</p><LocalSpeechPlayer key={item.clip.id} clip={item.clip} disabled={props.disabled} />{stale && <p className="ai-error">配音稿、音色或语速已改变，或分镜已删除，不能采用此配音；候选仍保留。</p>}<div className="ai-actions"><button className="button primary" disabled={props.disabled || stale} onClick={() => { if (stale) return; props.onUse(item.sceneId, item.clip); setItems((old) => old.filter((entry) => entry !== item)); setMessage('已采用配音并同步镜头时长，已切到按镜配音；请保存项目。'); }}>采用此配音</button><button className="button" disabled={props.disabled} onClick={() => setItems((old) => old.filter((entry) => entry !== item))}>丢弃配音候选</button></div></> : <><p className="ai-error">{item.error.message}</p><button className="button small" disabled={props.disabled || index < 0} onClick={() => retry(item)}>重试此镜</button></>}
        </article>;
      })}</div>
      {scene.speech && <article className="ai-candidate" aria-label="当前分镜已采用配音">
        <h3>当前分镜已采用配音</h3>
        <p className="field-help">{scene.speech.voice} · {scene.speech.speed} 倍速 · {scene.speech.duration.toFixed(3)} 秒{props.project.narrationMode !== 'scenes' ? ' · 全片模式下不参与导出' : ''}</p>
        {!speechClipMatches(scene.speech, scene.text, expectedOptions(scene)) && <p className="ai-error">配音文字、角色 voice 或语速与当前设置不符，不能通过制作审核；仅文字过期会直接阻止旧手动导出。</p>}
        <LocalSpeechPlayer key={scene.speech.id} clip={scene.speech} disabled={props.disabled} />
        <AudioFadeEditor label="本镜配音" value={scene.speechFade} disabled={props.disabled || props.project.narrationMode !== 'scenes'}
          onChange={speechFade => props.onChange({ scenes: props.project.scenes.map(item => item.id === scene.id ? { ...item, speechFade } : item) })} />
        <p className="field-help">淡化以实际配音时长为上限。生成全片混音试听可听到淡化效果。</p>
        <div className="ai-actions">
          <button className="button" disabled={props.disabled || scene.speech.text !== scene.text.trim()} onClick={() => props.onUse(scene.id, scene.speech!)}>恢复配音时长</button>
          <button className="button" disabled={props.disabled} onClick={() => props.onChange({ scenes: props.project.scenes.map((item) => item.id === scene.id ? { ...item, speech: null } : item) })}>移除当前分镜配音</button>
        </div>
      </article>}
    </div>
  </section>;
}
