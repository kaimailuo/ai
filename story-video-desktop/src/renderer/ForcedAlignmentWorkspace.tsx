import { useState } from 'react';
import type { Project } from '../shared/project';
import type { ForcedAlignmentResult } from '../shared/forced-alignment';
import { recognizedSrt } from '../shared/local-asr';
import { importSubtitleText } from '../shared/subtitle-files';

const basename = (file: string) => file.split(/[\\/]/).pop() ?? file;
export default function ForcedAlignmentWorkspace({ project, disabled, onBusyChange, onAdopt }: { project: Project; disabled: boolean; onBusyChange(value: boolean): void; onAdopt(project: Project): void }) {
  const [files, setFiles] = useState({ engine: '', dictionary: '', model: '', audio: '' });
  const [transcript, setTranscript] = useState(''); const [error, setError] = useState('');
  const [running, setRunning] = useState(false); const [cancelling, setCancelling] = useState(false);
  const [candidate, setCandidate] = useState<{ source: string; project: Project; result: ForcedAlignmentResult } | null>(null);
  async function choose(kind: keyof typeof files) {
    setError(''); onBusyChange(true);
    try {
      const file = kind === 'audio' ? await window.desktop!.importAudio() : await window.desktop!.selectAlignmentFile(kind);
      if (file) { setFiles((previous) => ({ ...previous, [kind]: file })); setCandidate(null); }
    } catch { setError('文件选择未完成。'); } finally { onBusyChange(false); }
  }
  async function align() {
    setRunning(true); setCancelling(false); setError(''); setCandidate(null); onBusyChange(true); const source = JSON.stringify(project);
    try {
      const result = await window.desktop!.alignLocalAudio({ ...files, transcript });
      if (result) setCandidate({ source, result, project: importSubtitleText(project, recognizedSrt(result.cues), 'srt') });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '本地声学对齐未完成，原项目保持。'); }
    finally { setRunning(false); setCancelling(false); onBusyChange(false); }
  }
  const stale = candidate?.source !== JSON.stringify(project);
  return <section className="panel ai-workspace" aria-label="本地声学强制对齐"><div className="panel-heading"><h2>给定稿件声学对齐 · MFA</h2></div><div className="ai-workspace-content">
    <p className="field-help">自行准备可信的 MFA 3.3（align_one）、.dict 发音词典及匹配的 .zip 声学模型。仅处理 0.1–60 秒本地音频，应用不下载模型。按字幕行填稿；中文需按词典分词并以空格分隔，输出保留所填文字。只合并实际词边界，不拆词、不插值；未知词、缺字或换行落在词内会拒绝。</p>
    <fieldset disabled={disabled || running}>
      {(['engine', 'dictionary', 'model', 'audio'] as const).map((kind) => <div key={kind}><button className="button small" disabled={!window.desktop?.selectAlignmentFile} onClick={() => void choose(kind)}>{ { engine: '选择本地 MFA 程序', dictionary: '选择 .dict 发音词典', model: '选择 .zip 声学模型', audio: '选择对齐音频' }[kind]}</button><span>{basename(files[kind])}</span></div>)}
      <label>声学对齐稿件／纯歌词<textarea aria-label="声学对齐稿件／纯歌词" value={transcript} maxLength={30000} onChange={(event) => { setTranscript(event.target.value); setCandidate(null); }} /></label>
      <button className="text-button" onClick={() => { setTranscript(project.script); setCandidate(null); }}>填入当前文案（需核对分词）</button>
      <button className="button small" disabled={!window.desktop?.alignLocalAudio || !Object.values(files).every(Boolean) || !transcript.trim()} onClick={() => void align()}>确认本地声学对齐并预览</button>
    </fieldset>
    <p className="field-help">字幕从源音频起点对应项目起点，未应用音轨裁切／循环。声学对齐不会判断稿件是否确实被说出，必须试听并核对静音、漏读及歌词；歌曲准确度未验。采用只替换字幕，不改配音稿或素材。</p>
    {running && <><button className="button small" disabled={cancelling} onClick={() => { setCancelling(true); void window.desktop!.cancelLocalASR().catch(() => { setCancelling(false); setError('取消请求未确认，请核对本地程序状态。'); }); }}>取消本地声学对齐</button>{cancelling && <p role="status">已请求取消，等待本地程序退出；确认退出前不清理工作目录或开始下一项。</p>}</>}
    {candidate && <div className="ai-candidate"><p>{candidate.result.wordCount} 个对齐词／{candidate.result.cues.length} 行，音频 {candidate.result.seconds.toFixed(2)} 秒，耗时 {(candidate.result.elapsedMs / 1000).toFixed(1)} 秒。{stale ? '项目已变化，请重新对齐。' : '请听核后明确采用。'}</p>
      <details><summary>查看声学对齐行时间</summary>{candidate.result.cues.map((cue, index) => <p key={index}>{cue.start.toFixed(3)}–{cue.end.toFixed(3)}：{cue.text}</p>)}</details>
      <button className="button small" disabled={disabled || stale} onClick={() => { if (window.confirm('已听核声学对齐结果，并确认替换全片字幕时间轴？相关审核将过期。')) { onAdopt(candidate.project); setCandidate(null); } }}>明确采用声学对齐字幕</button></div>}
    {error && <p role="alert">{error}</p>}
  </div></section>;
}
