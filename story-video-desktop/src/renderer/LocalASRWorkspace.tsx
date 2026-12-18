import { useEffect, useState } from 'react';
import type { Project } from '../shared/project';
import { recognizedSrt, type LocalASRFileInspection, type LocalASRRequest, type LocalASRResult, type LocalASRScanCandidate, type LocalASRScanResult } from '../shared/local-asr';
import { defaultLocalASRSettings } from '../shared/local-asr-settings';
import { importSubtitleText } from '../shared/subtitle-files';
import { alignTranscript } from '../shared/transcript-alignment';

const basename = (file: string) => file.split(/[\\/]/).pop() ?? file;
export default function LocalASRWorkspace({ project, disabled, onBusyChange, onAdopt }: { project: Project; disabled: boolean; onBusyChange(value: boolean): void; onAdopt(project: Project): void }) {
  const [engine, setEngine] = useState(''); const [model, setModel] = useState(''); const [audio, setAudio] = useState('');
  const [language, setLanguage] = useState<LocalASRRequest['language']>('zh'); const [level, setLevel] = useState<LocalASRRequest['level']>('segments');
  const [confirmed, setConfirmed] = useState({ engine: false, model: false });
  const [inspection, setInspection] = useState<LocalASRFileInspection | null>(null);
  const [scan, setScan] = useState<LocalASRScanResult | null>(null); const [scanning, setScanning] = useState(false);
  const [running, setRunning] = useState(false); const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [known, setKnown] = useState(''); const [useKnown, setUseKnown] = useState(false);
  const [recognized, setRecognized] = useState<{ source: string; result: LocalASRResult } | null>(null);
  const [candidate, setCandidate] = useState<{ source: string; project: Project; result: LocalASRResult } | null>(null);
  useEffect(() => {
    let disposed = false;
    void window.desktop?.getLocalASRSettings?.().then((saved) => {
      if (disposed || !saved) return;
      setEngine(saved.engine); setModel(saved.model); setLanguage(saved.language); setLevel(saved.level);
    }).catch(() => { /* 旧客户端没有本地识别设置接口时沿用空配置。 */ });
    return () => { disposed = true; };
  }, []);
  function saveSettings(next: Partial<typeof defaultLocalASRSettings>) {
    if (!window.desktop?.saveLocalASRSettings) return;
    void window.desktop.saveLocalASRSettings({ version: 1, engine, model, language, level, ...next }).catch(() => { setError('本地识别设置未保存，原配置保持。'); });
  }
  async function choose(kind: 'engine' | 'model' | 'audio') {
    setError(''); onBusyChange(true);
    try {
      const file = kind === 'audio' ? await window.desktop!.importAudio() : await window.desktop!.selectLocalASRFile(kind);
      if (file) {
        ({ engine: setEngine, model: setModel, audio: setAudio })[kind](file); setCandidate(null); setRecognized(null); setInspection(null);
        if (kind === 'engine' || kind === 'model') { setConfirmed((previous) => ({ ...previous, [kind]: true })); saveSettings({ [kind]: file }); }
      }
    }
    catch { setError('文件选择未完成。'); } finally { onBusyChange(false); }
  }
  async function inspectFiles() {
    if (!window.desktop?.inspectLocalASRFiles) { setError('当前客户端不支持本地模型检查，请重启新版客户端。'); return; }
    setError(''); onBusyChange(true);
    try { setInspection(await window.desktop.inspectLocalASRFiles({ engine, model })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '本地模型检查失败。'); }
    finally { onBusyChange(false); }
  }
  async function scanDirectory() {
    if (!window.desktop?.scanLocalASRDirectory || scanning) { if (!window.desktop?.scanLocalASRDirectory) setError('当前客户端不支持本地目录扫描，请重启新版客户端。'); return; }
    setError(''); setScanning(true); onBusyChange(true);
    try { setScan(await window.desktop.scanLocalASRDirectory()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '本地识别目录扫描失败。'); }
    finally { setScanning(false); onBusyChange(false); }
  }
  async function applyScanCandidate(candidate: LocalASRScanCandidate) {
    if (!window.desktop?.authorizeLocalASRFile) { setError('当前客户端不支持扫描结果授权，请重启新版客户端。'); return; }
    setError('');
    try {
      const file = await window.desktop.authorizeLocalASRFile(candidate.kind, candidate.path);
      if (candidate.kind === 'engine') setEngine(file); else setModel(file);
      setConfirmed((previous) => ({ ...previous, [candidate.kind]: true })); setInspection(null); setCandidate(null); setRecognized(null); saveSettings({ [candidate.kind]: file });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '扫描结果授权失败。'); }
  }
  async function recognize() {
    setRunning(true); setCancelling(false); onBusyChange(true); setError(''); setCandidate(null); setRecognized(null); const source = JSON.stringify(project);
    try {
      const result = await window.desktop!.recognizeLocalAudio({ engine, model, audio, language, level: useKnown ? 'tokens' : level });
      if (result) { setRecognized({ source, result }); preview(result, source); }
    } catch { setError('识别未完成，请检查本地程序／模型和 60 秒音频限制；原项目保持。'); }
    finally { setRunning(false); setCancelling(false); onBusyChange(false); }
  }
  function preview(result: LocalASRResult, source: string) {
    setCandidate(null); setError('');
    try {
      const cues = useKnown ? alignTranscript(result, known) : result.cues;
      setCandidate({ source, project: importSubtitleText(project, recognizedSrt(cues), 'srt'), result: { ...result, cues } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '时间轴预览未通过，请检查项目片长／每镜字幕数量；原项目保持。'); }
  }
  const stale = candidate?.source !== JSON.stringify(project);
  return <section className="panel ai-workspace" aria-label="本地语音识别"><div className="panel-heading"><h2>本地语音识别 · whisper.cpp</h2></div><div className="ai-workspace-content">
    <p className="field-help">需自行准备可信的 whisper-cli 与 GGML .bin 模型，并明确选择 0.1–60 秒本地音频。程序将在本机运行，应用不下载模型或配置云端后备；请只选择你信任的程序。当前字幕从音频起点对齐项目起点，未应用项目的裁切／循环。结果先预览再采用，不改配音稿和素材；识别准确度需人工听核。</p>
    <fieldset disabled={disabled || running}><button className="button small" disabled={!window.desktop?.selectLocalASRFile} onClick={() => void choose('engine')}>选择本地 whisper-cli</button><span>{basename(engine)}</span>
      <button className="button small" disabled={!window.desktop?.selectLocalASRFile} onClick={() => void choose('model')}>选择 GGML 模型</button><span>{basename(model)}</span><button className="button small" disabled={!window.desktop} onClick={() => void choose('audio')}>选择识别音频</button><span>{basename(audio)}</span>
      <label>语言<select aria-label="本地识别语言" value={language} onChange={(event) => { const value = event.target.value as LocalASRRequest['language']; setLanguage(value); saveSettings({ language: value }); setCandidate(null); setRecognized(null); }}><option value="zh">中文</option><option value="en">英语</option><option value="auto">自动识别</option></select></label>
      <label>时间粒度<select aria-label="本地识别时间粒度" disabled={useKnown} value={useKnown ? 'tokens' : level} onChange={(event) => { const value = event.target.value as LocalASRRequest['level']; setLevel(value); saveSettings({ level: value }); setCandidate(null); setRecognized(null); }}><option value="segments">句段时间戳</option><option value="tokens">模型 token 时间戳（不是逐字保证）</option></select></label>
      <label><input type="checkbox" checked={useKnown} onChange={(event) => { setUseKnown(event.target.checked); setCandidate(null); }} />按给定稿件／歌词核对行时间</label>
      {useKnown && <><label>待核对稿件或纯歌词<textarea aria-label="待核对稿件或纯歌词" maxLength={30000} value={known} onChange={(event) => { setKnown(event.target.value); setCandidate(null); }} /></label><button className="text-button" onClick={() => { setKnown(project.script); setCandidate(null); }}>填入当前项目文案</button></>}
      <button type="button" className="button small" disabled={!engine || !model || !audio || !confirmed.engine || !confirmed.model || !window.desktop?.recognizeLocalAudio} onClick={() => void recognize()}>确认本地识别并预览字幕</button>{' '}<button type="button" className="button small" disabled={scanning || !window.desktop?.scanLocalASRDirectory} onClick={() => void scanDirectory()}>{scanning ? '扫描中……' : '扫描本地程序／模型目录'}</button></fieldset>
    {scan && <div className="ai-candidate" role="region" aria-label="本地识别目录扫描结果"><p>目录：{scan.directory} · 检查 {scan.inspectedFiles} 个文件，发现 {scan.candidates.length} 个候选。扫描只读目录，不启动程序、不读取模型内容。</p>{scan.candidates.length ? <ul>{scan.candidates.map((candidate) => <li key={`${candidate.kind}:${candidate.path}`}><span>{candidate.kind === 'engine' ? '程序' : '模型'}：{candidate.name}{candidate.bytes ? ` · ${candidate.bytes} 字节` : ''}</span>{' '}<button type="button" className="text-button" disabled={disabled || scanning} onClick={() => void applyScanCandidate(candidate)}>使用并授权</button></li>)}</ul> : <p className="field-help">没有发现可执行程序或有效 `.bin` 模型。</p>}{scan.warnings.map((warning) => <p className="field-help" key={warning}>{warning}</p>)}<button type="button" className="text-button" onClick={() => setScan(null)}>收起扫描结果</button></div>}
    <div className="field-help"><button className="text-button" type="button" disabled={disabled || running || !engine || !model} onClick={() => void inspectFiles()}>重新检查本地程序与模型</button>{inspection && <span> · 程序 {inspection.engine === 'ready' ? '可执行' : inspection.engine === 'missing' ? '未选择' : '不可执行'}，模型 {inspection.model === 'ready' ? `可读（${inspection.modelBytes ?? 0} 字节）` : inspection.model === 'missing' ? '未选择' : '无效或不可读'}。</span>}{(engine || model) && !confirmed.engine || (engine || model) && !confirmed.model ? <span> · 重新打开后需再次通过原生选择确认程序和模型，才会允许运行。</span> : null}</div>
    <p className="field-help">稿件／歌词核对使用实际 token 起止，按行顺序完全匹配正文（忽略标点、空白、大小写），保留所填文字；任何漏字、多字、错序或行边界落在 token 内都会拒绝，不分摊时间。适合与识别一致的稿件或清晰歌词；不是声学强制对齐，也不保证歌曲识别准确。每行最多 180 字，音频从项目起点播放；请先核对全片音轨及裁切设置。</p>
    {recognized && <button className="button small" disabled={disabled || running || recognized.source !== JSON.stringify(project)} onClick={() => preview(recognized.result, recognized.source)}>用现有识别重新预览（不调用模型）</button>}
    {running && <><button className="button small" disabled={cancelling} onClick={() => { setCancelling(true); void window.desktop?.cancelLocalASR().catch(() => { setCancelling(false); setError('取消请求未确认，请核对本地程序状态。'); }); }}>取消本地识别</button>{cancelling && <p role="status">已请求取消，正在等待本地程序退出；不响应取消的外部程序可能继续占用任务。确认退出前不会清理其工作目录或开始下一项。</p>}</>}
    {candidate && <div className="ai-candidate"><p>{candidate.result.cues.length} 条，音频 {candidate.result.seconds.toFixed(2)} 秒，识别／准备耗时 {(candidate.result.elapsedMs / 1000).toFixed(1)} 秒。{stale ? '项目已变化，请重新预览。' : '等待人工听核与采用。'}</p><details><summary>查看全部识别时间戳</summary>{candidate.result.cues.map((cue, index) => <p key={index}>{cue.start.toFixed(3)}–{cue.end.toFixed(3)}：{cue.text}</p>)}</details>
      <button className="button small" disabled={disabled || stale} onClick={() => { if (window.confirm('已听核结果，并确认替换全片字幕时间轴？相关审核将过期。')) { onAdopt(candidate.project); setCandidate(null); } }}>明确采用识别字幕</button></div>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
