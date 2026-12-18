import { useState } from 'react';
import type { Scene } from '../shared/project';
import { MAX_SCENE_SOUND_EFFECTS, type SceneSoundEffect } from '../shared/sound-effects';
import AudioFadeEditor from './AudioFadeEditor';

function fileName(value: string): string {
  return value.split(/[\\/]/).pop() ?? value;
}

export default function SceneSoundEffectsEditor({ scene, disabled, onBusyChange, onChange }: {
  scene: Scene;
  disabled: boolean;
  onBusyChange(value: boolean): void;
  onChange(patch: Partial<Scene>): void;
}) {
  const [error, setError] = useState('');
  const effects = scene.soundEffects ?? [];

  async function importEffect() {
    if (!window.desktop?.importAudio || effects.length >= MAX_SCENE_SOUND_EFFECTS) return;
    setError('');
    onBusyChange(true);
    try {
      const path = await window.desktop.importAudio();
      if (!path) return;
      const effect: SceneSoundEffect = {
        id: crypto.randomUUID(), path, start: 0, volume: 1, fadeIn: 0, fadeOut: 0,
      };
      onChange({ soundEffects: [...effects, effect] });
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : '音效导入失败。');
    } finally {
      onBusyChange(false);
    }
  }

  function updateEffect(id: string, patch: Partial<SceneSoundEffect>) {
    onChange({ soundEffects: effects.map((effect) => effect.id === id ? { ...effect, ...patch } : effect) });
  }

  return <fieldset disabled={disabled} aria-label="镜头音效">
    <legend>镜头音效 <span className="tag">本地文件</span></legend>
    <p className="field-help">从本地选择音效，起点相对当前镜头计算。音效会混入试听和 MP4，淡化时长受镜头内可播放时长限制。请保留原音频文件。</p>
    <button type="button" className="button small" disabled={!window.desktop?.importAudio || effects.length >= MAX_SCENE_SOUND_EFFECTS} onClick={() => void importEffect()}>导入镜头音效</button>
    <span className="field-help"> {effects.length}／{MAX_SCENE_SOUND_EFFECTS}</span>
    {effects.map((effect, index) => <article className="ai-candidate" key={effect.id}>
      <div><strong>音效 {index + 1}</strong><span className="field-help" title={effect.path}> · {fileName(effect.path)}</span></div>
      <div className="form-row">
        <label>开始（秒）<input aria-label={`音效${index + 1}开始时间`} type="number" min={0} max={scene.duration} step="any" value={effect.start} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 60) updateEffect(effect.id, { start: value }); }} /></label>
        <label>音量<input aria-label={`音效${index + 1}音量`} type="number" min={0} max={1} step="0.05" value={effect.volume} onChange={(event) => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 1) updateEffect(effect.id, { volume: value }); }} /></label>
      </div>
      <AudioFadeEditor label={`音效${index + 1}`} value={effect} disabled={false} onChange={(fade) => updateEffect(effect.id, fade)} />
      <button type="button" className="text-button" onClick={() => onChange({ soundEffects: effects.filter((item) => item.id !== effect.id) })}>移除这条音效</button>
    </article>)}
    {effects.length === 0 && <p className="field-help">当前镜头尚未添加本地音效。</p>}
    {error && <p role="alert" className="ai-error">{error}</p>}
  </fieldset>;
}
