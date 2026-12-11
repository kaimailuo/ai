import { useEffect, useRef, useState } from 'react';
import './video-player.css';

export default function VideoPlayer({ source, taskId, artifactId, stale = false }: { source?: string; taskId?: string; artifactId?: string; stale?: boolean }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let abandoned = false; let granted = '';
    setUrl(''); setError(''); setLoading(true); setDuration(0); setPosition(0); setPlaying(false);
    const api = window.desktop;
    if (!api?.previewVideo) { setLoading(false); setError('当前桌面版本不支持成片预览，请使用更新后的开发客户端。'); return; }
    void api.previewVideo(source, taskId, artifactId).then((value) => {
      granted = value;
      if (abandoned) void api.releaseVideoPreview(value);
      else setUrl(value);
    }).catch(() => { if (!abandoned) setError('成片缺失、已改变或未获准预览，请重新核验文件。'); }).finally(() => { if (!abandoned) setLoading(false); });
    return () => { abandoned = true; if (granted) void api.releaseVideoPreview(granted); };
  }, [source, taskId, artifactId]);
  return <section className="video-player" aria-label="完整成片播放预览">
    <h3>成片预览</h3>
    <p className="field-help">{stale ? '项目已改变，正在播放历史成片；当前编辑尚未重新导出。' : '播放已保存的 MP4；可暂停、调整音量、拖动进度或全屏查看。'}</p>
    {loading && <p role="status">正在核验并加载成片……</p>}
    {url && <><video ref={video} src={url} controls preload="metadata" aria-label="成片播放器" onError={() => setError('无法解码此成片，请核验文件或重新导出。')}
      onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)} onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      <div className="video-player-controls"><button className="text-button" disabled={!duration || Boolean(error)} onClick={() => {
        const element = video.current; if (!element) return;
        if (element.paused) void element.play().catch(() => setError('播放失败，请检查文件与输出设备。')); else element.pause();
      }}>{playing ? '暂停成片' : '播放成片'}</button><label>成片播放进度<input type="range" min={0} max={duration || 0} step={0.1} value={position} disabled={!duration || Boolean(error)} onChange={(event) => {
        if (video.current) { video.current.currentTime = Number(event.target.value); setPosition(Number(event.target.value)); }
      }} /></label><span aria-live="off">{position.toFixed(1)} / {duration.toFixed(1)} 秒</span></div></>}
    {error && <p className="ai-error" role="alert">{error}</p>}
  </section>;
}
