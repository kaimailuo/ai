import { useState } from 'react';
import type { Project } from '../shared/project';
import { buildMusicVideo } from '../shared/music-video';

export default function MusicVideoWorkspace({ project, disabled, onBusyChange, onAdopt }: { project: Project; disabled: boolean; onBusyChange(busy: boolean): void; onAdopt(project: Project): void }) {
  const saved = project.musicVideoPlan;
  const [lrc, setLrc] = useState(saved?.lrc ?? '');
  const [duration, setDuration] = useState(saved?.duration ?? 9);
  const [shot, setShot] = useState(saved?.shot ?? 3);
  const [groupSize, setGroupSize] = useState(saved?.groupSize ?? 0);
  const [preview, setPreview] = useState<{ source: Project; lrc: string; duration: number; shot: number; result: Project } | null>(null); const [error, setError] = useState('');
  const [selecting, setSelecting] = useState(false); const [imported, setImported] = useState('');
  async function importFile() {
    setError(''); setSelecting(true); onBusyChange(true);
    try {
      const result = await window.desktop!.importLyrics();
      if (result) { setLrc(result.text); setImported(`已读取 ${result.name}，${result.lineCount} 个时间标签；请预览后明确采用。`); setPreview(null); }
    } catch { setError('歌词导入未完成。请核对普通 UTF-8 LRC、大小及时间标签；原输入和项目保持。'); }
    finally { setSelecting(false); onBusyChange(false); }
  }
  const stale = preview && (preview.source !== project || preview.lrc !== lrc || preview.duration !== duration || preview.shot !== shot || preview.result.musicVideoPlan?.groupSize !== groupSize);
  return <section className="panel ai-workspace" aria-label="音乐MV"><div className="panel-heading"><h2>音乐 MV · LRC 歌词</h2></div><div className="ai-workspace-content">
    <p className="field-help">先在音轨区导入音乐，再粘贴或选择已有时间戳的普通 UTF-8 LRC（最多 400000 字节／100000 字符）。预览按歌词原有时间与所填片长建立分镜，按顺序保留现有图片，不够的分镜需补图。不是自动听歌对齐。采用会替换分镜／正文、移除全片配音引用及旧制作计划，启用歌词字幕、音乐音量 1、不循环、不裁切；原素材文件保留。请先保存原项目。</p>
    <fieldset disabled={disabled || selecting}><button className="button small" disabled={!window.desktop?.importLyrics} onClick={() => void importFile()}>导入普通 LRC 文件</button>{imported && <p role="status">{imported}</p>}<label>LRC 歌词<textarea aria-label="LRC歌词" maxLength={100000} value={lrc} onChange={(event) => { setLrc(event.target.value); setImported(''); }} /></label>
      <label>MV 片长（秒）<input aria-label="MV片长" type="number" min={1} max={6000} step="any" value={duration} onChange={(event) => setDuration(event.target.valueAsNumber)} /></label>
      <label>分镜方式<select aria-label="MV分镜方式" value={groupSize} onChange={event => setGroupSize(Number(event.target.value))}>
        <option value={0}>固定时长</option>
        {Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>每镜 {i + 1} 行歌词</option>)}
      </select></label>
      <p className="field-help">采用后，歌词和分组设置随项目保存。按行分组时，下一组首句开始切镜，空白时间标签只结束上一句。</p>
      {!groupSize && <label>镜头时长（秒）<input aria-label="MV镜头时长" type="number" min={1} max={60} step="any" value={shot} onChange={(event) => setShot(event.target.valueAsNumber)} /></label>}
      <button className="button small" onClick={() => { setError(''); try { setPreview({ source: project, lrc, duration, shot, result: buildMusicVideo(project, lrc, duration, shot, groupSize) }); } catch (cause) { setError(cause instanceof Error ? cause.message : '歌词预览失败。'); } }}>预览MV分镜</button>
      {preview && <><p role="status">{stale ? '输入已改变，请重新预览。' : `将建立 ${preview.result.scenes.length} 镜，片长 ${preview.duration} 秒。`}</p>
      {!stale && <ol aria-label="MV逐镜分组" className="scene-plan-comparison">
        {preview.result.scenes.map(scene => <li key={scene.id}>
          <strong>{scene.duration.toFixed(2)} 秒 · {scene.imagePath ? '沿用原图' : '待补图'}</strong>
          <p>{scene.text || '无歌词'}</p>
        </li>)}
      </ol>}
      <button className="button small" disabled={Boolean(stale)} onClick={() => {
        if (window.confirm('采用 MV 将替换分镜和正文、取消旧制作计划并重置音轨设置。原文件不会删除；是否继续？')) { onAdopt(preview.result); setPreview(null); }
      }}>明确采用MV分镜</button></>}
    </fieldset>{error && <p role="alert">{error}</p>}
  </div></section>;
}
