import { useState } from 'react';
import { arrangeSceneImages } from '../shared/image-import';
import type { Scene } from '../shared/project';

export default function SceneImageActions({ scene, scenes, disabled, previews, onChange }: {
  scene: Scene; scenes: Scene[]; disabled: boolean; previews: Record<string, string>; onChange(next: Scene[]): void;
}) {
  const [targetId, setTargetId] = useState('');
  const target = scenes.find((item) => item.id === targetId && item !== scene && !item.video);
  if (scene.video || !scene.imagePath || !previews[scene.imagePath] || scenes.length < 2) return null;
  const canSwap = !!target?.imagePath && !!previews[target.imagePath];
  function apply(mode: 'copy' | 'swap') {
    if (!target || disabled || (mode === 'swap' && !canSwap)) return;
    onChange(arrangeSceneImages(scenes, scene.id, target.id, mode));
  }
  return <fieldset disabled={disabled} className="image-crop">
    <legend>画面编排</legend>
    <label>目标分镜<select aria-label="目标分镜" value={target?.id ?? ''} onChange={(event) => setTargetId(event.target.value)}>
      <option value="">请选择</option>
      {scenes.map((item, index) => item !== scene && !item.video && <option key={item.id} value={item.id}>
        第 {index + 1} 镜 · {item.text.trim().slice(0, 14) || '空分镜'}{!item.imagePath && '（无图）'}
      </option>)}
    </select></label>
    <p className="field-help">图片和裁切一起转移。各镜文字、配音、时长与运镜保持原位。被替换的图片可在版本中找回。</p>
    <div className="ai-actions">
      <button className="button small" disabled={!target} onClick={() => apply('copy')}>复制图片到目标镜</button>
      <button className="button small" disabled={!canSwap} onClick={() => apply('swap')}>交换两镜图片</button>
    </div>
  </fieldset>;
}
