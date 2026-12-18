import { useEffect, useState } from 'react';
import type { ImageVersion } from '../shared/images';
import type { Scene } from '../shared/project';

function VersionThumbnail({ version, preview }: { version: ImageVersion; preview?: string }) {
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    if (preview || !window.desktop?.previewImage) return;
    let active = true;
    void window.desktop.previewImage(version.path).catch(() => '').then((src) => { if (active) setLoaded(src); });
    return () => { active = false; };
  }, [version.path, preview]);
  const src = preview || loaded;
  return src ? <img src={src} alt={'原图 ' + version.path.split(/[\\/]/).pop()} />
    : <span>{loaded === '' ? '无法读取' : '暂无预览'}</span>;
}

export default function ImageVersionList({ scene, previews, disabled, onRestore }: {
  scene: Scene; previews: Record<string, string>; disabled: boolean; onRestore(version: ImageVersion): void;
}) {
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const versions = [...(scene.imageVersions ?? [])].reverse();
  if (!versions.length) return null;
  return <details className="image-versions" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>当前分镜图片版本（{versions.length}）</summary>
    {open && <>
      <p className="field-help">按最近使用顺序显示原图。切换后会恢复该图上次保存的裁切。</p>
      {versions.slice(0, more ? versions.length : 5).map((version) => {
        const current = !scene.video && scene.imagePath === version.path;
        return <div key={version.path}>
          <VersionThumbnail version={version} preview={previews[version.path]} />
          <span>{version.source === 'generated' ? version.model : '本地素材'} · {new Date(version.createdAt).toLocaleString()}
            <br />{version.path.split(/[\\/]/).pop()}
            {(scene.imagePath === version.path ? scene.imageCrop : version.savedCrop) && ' · 已裁切'}
          </span>
          <button className="button small" disabled={disabled || current} onClick={() => onRestore(version)}>{current ? '当前图片' : '使用此版本'}</button>
        </div>;
      })}
      {versions.length > 5 && <button className="text-button" aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? '只看最近 5 个版本' : '展开更早的版本（' + (versions.length - 5) + '）'}
      </button>}
    </>}
  </details>;
}
