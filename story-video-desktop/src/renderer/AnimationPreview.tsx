import { useEffect, useMemo, useState } from 'react';
import { animationHtml, animationPlayback, animationSize, type HTMLAnimation } from '../shared/html-animation';

export default function AnimationPreview({ request }: { request: HTMLAnimation }) {
  const size = animationSize(request.aspect);
  const total = Math.round(request.duration * 30);
  const [frame, setFrame] = useState(Math.floor(total / 2));
  const [playingFrom, play] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const playing = playingFrom !== null;
  const start = playingFrom ?? frame;
  const html = useMemo(() => playing ? animationPlayback(request, start) : animationHtml(request, start), [request, playing, start]);
  useEffect(() => {
    if (playingFrom === null || !loaded) return;
    const origin = performance.now();
    let timer: number;
    const tick = () => {
      const current = playingFrom + Math.floor((performance.now() - origin) * 30 / 1000);
      setFrame(Math.min(total - 1, current));
      if (current >= total) play(null);
      else timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(timer);
  }, [playingFrom, loaded, total]);
  function seek(value: number) { play(null); setFrame(value); }
  return <section aria-label="动画播放预览">
    <div style={{ width: 288, height: size.height * 288 / size.width, overflow: 'hidden' }}>
      <iframe title="固定模板布局预览" sandbox="" srcDoc={html} onLoad={() => setLoaded(true)}
        style={{ border: 0, width: size.width, height: size.height, transform: 'scale(' + 288 / size.width + ')', transformOrigin: 'top left' }} />
    </div>
    <div className="ai-actions">
      <button className="button small" onClick={() => {
        if (playing) seek(frame);
        else { const from = frame === total - 1 ? 0 : frame; setLoaded(false); setFrame(from); play(from); }
      }}>{playing ? '暂停预览' : '播放预览'}</button>
      <button className="text-button" disabled={frame === 0} onClick={() => seek(frame - 1)}>上一帧</button>
      <button className="text-button" disabled={frame === total - 1} onClick={() => seek(frame + 1)}>下一帧</button>
      <span>第 {frame + 1} / {total} 帧</span>
    </div>
    <label>动画进度<input type="range" aria-label="动画预览帧" min={0} max={total - 1} step={1} value={frame} onChange={event => seek(event.target.valueAsNumber)} /></label>
  </section>;
}
