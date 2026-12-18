import { useEffect, useState } from 'react';
import { selectSceneImage, type Project, type Scene } from '../shared/project';
import { assignImportedImagesToScenes, type ImageImportMode } from '../shared/image-import';
import { addAssetSource, assetSourceSchema, removeAssetSource, updateAssetSource, type AssetSource } from '../shared/asset-sources';
import { addAssetAlbum, addAssetAlbumItems, albumPlacement, moveAssetAlbumItem, moveAssetAlbumItemToIndex, removeAssetAlbum, removeAssetAlbumItem, renameAssetAlbum, type AssetAlbum, type AssetAlbumItem } from '../shared/asset-albums';
import { appendVisualLibrary, builtInPromptTemplates, characterCardSchema, characterGroupSchema, characterReferenceTypes, clonePromptTemplate, promptTemplateSchema, visualLibrarySchema, type CharacterCard, type CharacterGroup, type PromptTemplate, type VisualLibrary } from '../shared/visual-library';
import { generatePromptTemplateAssistantCandidate, validatePromptTemplateAssistantCandidate, type PromptTemplateAssistantCandidate } from '../shared/prompt-template-assistant';

export type VisualLibraryView = 'overview' | 'characters' | 'templates' | 'sources' | 'albums';

export default function VisualLibraryWorkspace({ project, scene, disabled, view = 'overview', onChange, onScene, onBusyChange, onView, onPreviews }: {
  onPreviews(previews: Record<string, string>): void;
  project: Project; scene: Scene; disabled: boolean; view?: VisualLibraryView; onChange(changes: Partial<Project>): void; onScene(changes: Partial<Scene>): void; onBusyChange(value: boolean): void; onView?(view: VisualLibraryView): void;
}) {
  const library = project.visualLibrary ?? { characters: [], templates: [] };
  const [card, setCard] = useState<CharacterCard | null>(null);
  const [group, setGroup] = useState<CharacterGroup | null>(null);
  const [template, setTemplate] = useState<PromptTemplate | null>(null);
  const [assistantInstruction, setAssistantInstruction] = useState('');
  const [assistantCandidate, setAssistantCandidate] = useState<PromptTemplateAssistantCandidate | null>(null);
  const [source, setSource] = useState<AssetSource | null>(null);
  const [albumName, setAlbumName] = useState('');
  const [albumDraft, setAlbumDraft] = useState<AssetAlbum | null>(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ albumId: string; ids: Set<string> } | null>(null);
  const [albumPreviews, setAlbumPreviews] = useState<Record<string, string>>({});
  const [draggedAlbumItemId, setDraggedAlbumItemId] = useState<string | null>(null);
  const [albumDropTargetIndex, setAlbumDropTargetIndex] = useState<number | null>(null);
  const [incoming, setIncoming] = useState<VisualLibrary | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  function action(run: () => void) {
    setError('');
    try { run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '资料操作失败。'); }
  }
  function save(kind: 'characters' | 'templates') {
    action(() => {
      const item = kind === 'characters' ? characterCardSchema.parse({ ...card, referenceType: card?.referenceType ?? 'portrait' }) : promptTemplateSchema.parse(template);
      const existing = library[kind].find((entry) => entry.id === item.id);
      const updated = { ...item, revision: existing ? existing.revision + 1 : 1 };
      const next = visualLibrarySchema.parse({ ...library, [kind]: [...library[kind].filter((entry) => entry.id !== item.id), updated] });
      onChange({ visualLibrary: next });
      if (kind === 'characters') setCard(null); else setTemplate(null);
      setNotice('已保存新版本；已关联镜头会使用新设定，旧候选需要重新核对。请保存项目。');
    });
  }
  function saveGroup() {
    action(() => {
      const item = characterGroupSchema.parse(group);
      const groups = library.characterGroups ?? [];
      const existing = groups.find((entry) => entry.id === item.id);
      const updated = { ...item, revision: existing ? existing.revision + 1 : 1 };
      const next = visualLibrarySchema.parse({ ...library, characterGroups: [...groups.filter((entry) => entry.id !== item.id), updated] });
      onChange({ visualLibrary: next });
      setGroup(null);
      setNotice('已保存多人配置新版本；应用到分镜后请重新核对图片和下游审核。请保存项目。');
    });
  }
  function remove(kind: 'characters' | 'templates', id: string) {
    if (!window.confirm('移除此资料并解除全片对应关联？已生成图片和磁盘文件保留，相关审核将过期。')) return;
    const nextGroups = kind === 'characters' ? (library.characterGroups ?? []).flatMap((entry) => {
      const characterIds = entry.characterIds.filter((value) => value !== id);
      return characterIds.length >= 2 ? [{ ...entry, characterIds }] : [];
    }) : (library.characterGroups ?? []);
    const groupIds = new Set(nextGroups.map((entry) => entry.id));
    onChange({ visualLibrary: visualLibrarySchema.parse({ ...library, [kind]: library[kind].filter((entry) => entry.id !== id), characterGroups: nextGroups }), scenes: project.scenes.map((entry) => kind === 'characters' ? { ...entry, characterIds: entry.characterIds?.filter((value) => value !== id), characterGroupId: entry.characterGroupId && groupIds.has(entry.characterGroupId) ? entry.characterGroupId : undefined } : { ...entry, promptTemplateId: entry.promptTemplateId === id ? null : entry.promptTemplateId }) });
    if (card?.id === id) setCard(null);
    if (template?.id === id) setTemplate(null);
  }
  function removeGroup(id: string) {
    if (!window.confirm('仅移除这条多人配置，不删除角色卡或本地参考图。是否继续？')) return;
    action(() => {
      onChange({ visualLibrary: visualLibrarySchema.parse({ ...library, characterGroups: (library.characterGroups ?? []).filter((entry) => entry.id !== id) }), scenes: project.scenes.map((entry) => entry.characterGroupId === id ? { ...entry, characterGroupId: undefined } : entry) });
      if (group?.id === id) setGroup(null);
      setNotice('已移除多人配置；角色卡和参考图文件保持不变。请保存项目。');
    });
  }
  function cloneTemplate(id: string) {
    action(() => {
      onChange({ visualLibrary: clonePromptTemplate(library, id) });
      setNotice('已复制提示词模板为独立副本；原模板和已有分镜引用保持。请保存项目。');
    });
  }
  function applyGroup(entry: CharacterGroup) {
    action(() => {
      onScene({ characterIds: [...entry.characterIds], characterGroupId: entry.id });
      setNotice('已将多人配置应用到当前分镜；请重新核对画面候选和下游审核。');
    });
  }
  function generateAssistantCandidate(attempt: 0 | 1) {
    action(() => {
      const candidate = generatePromptTemplateAssistantCandidate({ instruction: assistantInstruction, attempt });
      setAssistantCandidate(candidate);
      setNotice(attempt === 0 ? '已生成本机固定模板候选；请检查后手工带入编辑器。' : '已完成一次明确重试；请检查候选后手工带入编辑器。');
    });
  }
  function applyAssistantCandidate() {
    if (!assistantCandidate) return;
    action(() => {
      const fields = validatePromptTemplateAssistantCandidate(assistantCandidate);
      setTemplate({ id: crypto.randomUUID(), revision: 1, ...fields });
      setAssistantCandidate(null);
      setNotice('候选已带入提示词模板编辑器；保存前仍可手工修改，不会自动写入项目。');
    });
  }
  async function native(run: () => Promise<void>) {
    setError(''); onBusyChange(true);
    try { await run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '文件操作失败。'); }
    finally { onBusyChange(false); }
  }
  const sources = project.assetSources?.sources ?? [];
  const albums = project.assetAlbums ?? [];
  const selectedAlbum = albums.find((album) => album.id === selectedAlbumId) ?? albums[0] ?? null;
  const checked = selection && selection.albumId === selectedAlbum?.id ? selection.ids : null;
  const startIndex = project.scenes.findIndex((entry) => entry.id === scene.id);
  const placement = selectedAlbum && startIndex >= 0 ? albumPlacement(selectedAlbum, checked, startIndex, project.scenes.length) : null;
  function toggleItem(albumId: string, id: string) {
    const ids = new Set(checked);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelection({ albumId, ids });
  }
  useEffect(() => {
    const retained = new Set(selectedAlbum?.items.map((item) => item.path));
    setAlbumPreviews((current) => {
      if (Object.keys(current).every((path) => retained.has(path))) return current;
      return Object.fromEntries(Object.entries(current).filter(([path]) => retained.has(path)));
    });
  }, [selectedAlbum]);
  useEffect(() => {
    if (view !== 'albums' || !selectedAlbum || !window.desktop?.previewImage) return;
    let cancelled = false;
    const preview = window.desktop.previewImage;
    const missing = selectedAlbum.items.filter((item) => !Object.hasOwn(albumPreviews, item.path)).slice(0, 4);
    if (!missing.length) return;
    void Promise.all(missing.map(async ({ path }) => [path, await preview(path).catch(() => '')] as const)).then((entries) => {
      if (!cancelled) setAlbumPreviews((current) => ({ ...current, ...Object.fromEntries(entries) }));
    });
    return () => { cancelled = true; };
  }, [view, selectedAlbum, albumPreviews]);
  function saveSource() {
    action(() => {
      if (!source) return;
      const parsed = assetSourceSchema.parse(source);
      const next = sources.some((entry) => entry.id === parsed.id) ? updateAssetSource(project.assetSources, parsed) : addAssetSource(project.assetSources, parsed);
      onChange({ assetSources: next });
      setSource(null);
      setNotice('已保存素材来源记录；不会抓取、购买或上传来源内容。请保存项目。');
    });
  }
  function removeSource(id: string) {
    if (!window.confirm('仅移除这条来源记录，不删除任何本地素材或项目文件。是否继续？')) return;
    action(() => onChange({ assetSources: removeAssetSource(project.assetSources, id) }));
    if (source?.id === id) setSource(null);
  }
  function createAlbum() {
    action(() => {
      const next = addAssetAlbum(project.assetAlbums, albumName);
      onChange({ assetAlbums: next });
      setSelection(null);
      setSelectedAlbumId(next.at(-1)?.id ?? null);
      setAlbumName('');
      setNotice('已新建素材相册；相册只保存项目内的本地路径记录，请保存项目。');
    });
  }
  function saveAlbumName() {
    action(() => {
      if (!albumDraft) return;
      onChange({ assetAlbums: renameAssetAlbum(project.assetAlbums, albumDraft.id, albumDraft.name) });
      setAlbumDraft(null);
      setNotice('已更新素材相册名称；原图片文件保持不变。请保存项目。');
    });
  }
  function deleteAlbum(id: string) {
    if (!window.confirm('只移除相册和项目内的路径记录，不删除任何本地图片文件。是否继续？')) return;
    action(() => {
      const next = removeAssetAlbum(project.assetAlbums, id);
      onChange({ assetAlbums: next });
      if (selectedAlbumId === id) setSelectedAlbumId(next[0]?.id ?? null);
      if (albumDraft?.id === id) setAlbumDraft(null);
      setNotice('已移除素材相册；原图片文件保持不变。请保存项目。');
    });
  }
  function importedItem(path: string): AssetAlbumItem {
    return { id: crypto.randomUUID(), path, name: path.split(/[\\/]/u).pop() ?? path, importedAt: new Date().toISOString() };
  }
  async function importAlbumImages(files?: File[]) {
    if (!selectedAlbum || disabled) return;
    await native(async () => {
      if (!window.desktop?.importImages) throw new Error('请使用桌面入口选择图片。');
      const api = window.desktop;
      const images = files ? [] : await api.importImages();
      if (files) {
        if (files.length > 100) throw new Error('一次最多导入 100 张图片。');
        for (const file of files) {
          const path = api.localFilePath(file);
          if (path) images.push({ path, preview: await api.previewImage(path) });
          else {
            if (files.length !== 1 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('请拖入本地图片文件，或单独粘贴一张图片。');
            if (selectedAlbum.items.length >= 200) throw new Error('每个素材相册最多保存 200 张图片。');
            if (file.size > 24 * 1024 * 1024) throw new Error('粘贴图片须在 24 MiB 以内。');
            images.push(await api.pasteAlbumImage(new Uint8Array(await file.arrayBuffer())));
          }
        }
      }
      if (!images.length) return;
      const entries = images.map(({ path }) => importedItem(path));
      const updated = addAssetAlbumItems(project.assetAlbums, selectedAlbum.id, entries);
      const added = updated.find((album) => album.id === selectedAlbum.id)!.items.length - selectedAlbum.items.length;
      onChange({ assetAlbums: updated });
      setAlbumPreviews((current) => Object.fromEntries([...Object.entries(current), ...images.map((image) => [image.path, image.preview])]));
      setNotice(`已向「${selectedAlbum.name}」加入 ${added} 张图片，跳过 ${entries.length - added} 张重复图片。`);
    });
  }
  function deleteAlbumItem(albumId: string, itemId: string) {
    if (!window.confirm('只移除相册中的这条记录，不删除本地图片文件。是否继续？')) return;
    action(() => {
      onChange({ assetAlbums: removeAssetAlbumItem(project.assetAlbums, albumId, itemId) });
      setNotice('已移除相册记录；原图片文件保持不变。请保存项目。');
    });
  }
  function moveAlbumItem(albumId: string, itemId: string, direction: 'up' | 'down') {
    action(() => onChange({ assetAlbums: moveAssetAlbumItem(project.assetAlbums, albumId, itemId, direction) }));
  }
  function finishAlbumDrag() {
    setDraggedAlbumItemId(null);
    setAlbumDropTargetIndex(null);
  }
  function dropAlbumItem(targetIndex: number) {
    if (!selectedAlbum || !draggedAlbumItemId) return;
    action(() => {
      onChange({ assetAlbums: moveAssetAlbumItemToIndex(project.assetAlbums, selectedAlbum.id, draggedAlbumItemId, targetIndex) });
      setNotice('已按拖拽位置重排相册图片记录；原图片文件保持不变，请保存项目。');
    });
    finishAlbumDrag();
  }
  async function albumImages(items: AssetAlbumItem[]) {
    const images = [];
    for (const item of items) {
      // 相册打开后原图可能被移走，覆盖分镜前按这次实际使用的路径重新核验。
      const preview = await window.desktop?.previewImage?.(item.path).catch(() => '');
      if (!preview) throw new Error(`无法读取「${item.name}」，请核对原图后重试。分镜已保留。`);
      images.push({ path: item.path, preview });
    }
    const previews = Object.fromEntries(images.map(({ path, preview }) => [path, preview]));
    setAlbumPreviews((current) => ({ ...current, ...previews }));
    onPreviews(previews);
    return images;
  }
  function applyAlbumItem(item: AssetAlbumItem) {
    void native(async () => {
      await albumImages([item]);
      const next = selectSceneImage(scene, { id: crypto.randomUUID(), path: item.path, prompt: '', model: '', createdAt: new Date().toISOString(), source: 'imported' });
      onScene({ imagePath: next.imagePath, imageCrop: next.imageCrop, imageVersions: next.imageVersions, video: next.video, videoVersions: next.videoVersions });
      setNotice('已将「' + item.name + '」应用到当前分镜；原图片文件保持不变，请重新核对下游审核。');
    });
  }
  function applyAlbumToScenes(mode: ImageImportMode) {
    if (!selectedAlbum || !placement?.items.length) return;
    void native(async () => {
      const images = await albumImages(placement[mode === 'loop' ? 'loop' : 'single']);
      const assignment = assignImportedImagesToScenes(project.scenes, images, startIndex, mode, project.production?.setup.motion ?? 'zoom');
      onChange({ scenes: assignment.scenes });
      setNotice(mode === 'loop'
        ? `已从「${selectedAlbum.name}」循环铺满当前分镜之后的 ${assignment.assignedCount} 个现有分镜；原图片文件保持，请重新核对下游审核。`
        : `已从「${selectedAlbum.name}」按顺序铺到分镜，覆盖 ${assignment.assignedCount - assignment.createdCount} 个镜头并新增 ${assignment.createdCount} 个分镜；原图片文件保持，请重新核对下游审核。`);
    });
  }
  const heading = view === 'characters' ? '人物素材库' : view === 'templates' ? '提示词模板' : view === 'sources' ? '素材来源管理' : view === 'albums' ? '素材相册' : '角色与提示词库';
  return <section className="panel ai-workspace" aria-label="角色与提示词库" data-visual-library-view={view}><div className="panel-heading"><h2>{heading}</h2></div><div className="ai-workspace-content">
    <div className="workspace-tabs" role="tablist" aria-label="角色与提示词工作台">
      <button className={`text-button ${view === 'overview' ? 'selected' : ''}`} role="tab" aria-selected={view === 'overview'} disabled={disabled} onClick={() => onView?.('overview')}>总览</button>
      <button className={`text-button ${view === 'characters' ? 'selected' : ''}`} role="tab" aria-selected={view === 'characters'} disabled={disabled} onClick={() => onView?.('characters')}>人物素材库</button>
      <button className={`text-button ${view === 'templates' ? 'selected' : ''}`} role="tab" aria-selected={view === 'templates'} disabled={disabled} onClick={() => onView?.('templates')}>提示词模板</button>
      <button className={`text-button ${view === 'sources' ? 'selected' : ''}`} role="tab" aria-selected={view === 'sources'} disabled={disabled} onClick={() => onView?.('sources')}>素材来源</button>
      <button className={`text-button ${view === 'albums' ? 'selected' : ''}`} role="tab" aria-selected={view === 'albums'} disabled={disabled} onClick={() => onView?.('albums')}>素材相册</button>
    </div>
    <p className="field-help">选择的文字设定与当前绘图提示词一起发送。参考图和素材相册只作本地资料，不上传；跨镜一致性仍需逐图核对。在素材相册中分组管理图片，在素材来源中登记许可。资料随项目保存，可导出 JSON 后在其他项目追加副本，图片文件需自行迁移。</p>
    <fieldset disabled={disabled}><legend>当前分镜引用</legend>
      <label>画风模板<select aria-label="画风模板" value={scene.promptTemplateId ?? ''} onChange={(event) => onScene({ promptTemplateId: event.target.value || null })}><option value="">不使用模板</option><optgroup label="内置只读模板">{builtInPromptTemplates.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · 内置 v{entry.revision}</option>)}</optgroup><optgroup label="项目自定义模板">{library.templates.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · v{entry.revision}</option>)}</optgroup></select></label>
      <div role="group" aria-label="当前分镜角色">{library.characters.map((entry) => <label key={entry.id}><input type="checkbox" checked={scene.characterIds?.includes(entry.id) ?? false} onChange={(event) => action(() => {
        const ids = event.target.checked ? [...(scene.characterIds ?? []), entry.id] : (scene.characterIds ?? []).filter((id) => id !== entry.id);
        if (ids.length > 6) throw new Error('每镜最多选择 6 个角色。');
        onScene({ characterIds: ids, characterGroupId: undefined });
      })} />{entry.name} · v{entry.revision}</label>)}</div>
    </fieldset>
    {(view === 'overview' || view === 'characters') && <details open={view === 'characters'}><summary>管理角色卡（{library.characters.length}／30）</summary>
      <button className="button small" disabled={disabled || library.characters.length >= 30} onClick={() => setCard({ id: crypto.randomUUID(), revision: 1, name: '', description: '', tags: [], referencePaths: [], referenceType: 'portrait' })}>新建角色卡</button>
      {library.characters.map((entry) => <p key={entry.id}>{entry.name} · {entry.tags.join('、')} · v{entry.revision} <button className="button small" disabled={disabled} onClick={() => setCard(structuredClone(entry))}>编辑角色 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => remove('characters', entry.id)}>移除角色 {entry.name}</button></p>)}
      {card && <fieldset disabled={disabled}><legend>编辑角色卡</legend>
        <label>角色名称<input aria-label="角色名称" maxLength={80} value={card.name} onChange={(event) => setCard({ ...card, name: event.target.value })} /></label>
        <label>外观与固定设定<textarea aria-label="外观与固定设定" maxLength={800} value={card.description} onChange={(event) => setCard({ ...card, description: event.target.value })} /></label>
        <label>角色标签（逗号分隔）<input value={card.tags.join(',')} onChange={(event) => setCard({ ...card, tags: event.target.value.split(/[,，]/u).filter((value) => value.trim()) })} /></label>
        <label>参考图类型<select aria-label="参考图类型" value={card.referenceType ?? 'portrait'} onChange={(event) => setCard({ ...card, referenceType: event.target.value as CharacterCard['referenceType'] })}>{characterReferenceTypes.map((value) => <option key={value} value={value}>{value === 'portrait' ? '头像／半身' : value === 'full-body' ? '全身' : '场景关系'}</option>)}</select></label>
        <p className="field-help">参考图类型只作为本地角色资料和版本依据保存；不上传、不改变当前文本接口字段。保存角色新版本后，旧图片候选仍需重新核对。</p>
        <button className="button small" disabled={card.referencePaths.length >= 4} onClick={() => void native(async () => {
          if (!window.desktop?.importImages) throw new Error('请使用桌面入口选择参考图。');
          const images = await window.desktop.importImages(); const paths = [...new Set([...card.referencePaths, ...images.map((entry) => entry.path)])];
          if (paths.length > 4) throw new Error('每个角色最多 4 张参考图，本次未添加。');
          setCard({ ...card, referencePaths: paths });
        })}>选择本地参考图</button>
        {card.referencePaths.map((file) => <p key={file}>{file.split(/[\\/]/u).pop()} <button className="button small" onClick={() => setCard({ ...card, referencePaths: card.referencePaths.filter((value) => value !== file) })}>解除参考图</button></p>)}
        <button className="button primary" onClick={() => save('characters')}>保存角色版本</button> <button className="button" onClick={() => setCard(null)}>取消角色编辑</button>
      </fieldset>}
    </details>}
    {(view === 'overview' || view === 'characters') && <details><summary>管理多人配置（{library.characterGroups?.length ?? 0}／20）</summary>
      <p className="field-help">多人配置只保存一组角色 ID，便于复用当前项目的多人组合；应用时仅替换当前分镜角色选择，不上传参考图、不改变文本接口。</p>
      <button className="button small" disabled={disabled || library.characters.length < 2 || (library.characterGroups?.length ?? 0) >= 20} onClick={() => setGroup({ id: crypto.randomUUID(), revision: 1, name: '', characterIds: library.characters.slice(0, 2).map((entry) => entry.id) })}>新建多人配置</button>
      {(library.characterGroups ?? []).map((entry) => <p key={entry.id}>{entry.name} · {entry.characterIds.map((id) => library.characters.find((character) => character.id === id)?.name ?? '未知角色').join('、')} · v{entry.revision} <button className="button small" disabled={disabled} onClick={() => applyGroup(entry)}>应用多人配置 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => setGroup(structuredClone(entry))}>编辑多人配置 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => removeGroup(entry.id)}>移除多人配置 {entry.name}</button></p>)}
      {group && <fieldset disabled={disabled}><legend>编辑多人配置</legend>
        <label>多人配置名称<input aria-label="多人配置名称" maxLength={80} value={group.name} onChange={(event) => setGroup({ ...group, name: event.target.value })} /></label>
        <div role="group" aria-label="多人配置角色">{library.characters.map((entry) => <label key={entry.id}><input type="checkbox" aria-label={'多人配置角色 ' + entry.name} checked={group.characterIds.includes(entry.id)} onChange={(event) => setGroup({ ...group, characterIds: event.target.checked ? [...group.characterIds, entry.id] : group.characterIds.filter((id) => id !== entry.id) })} />{entry.name} · v{entry.revision}</label>)}</div>
        <button className="button primary" onClick={saveGroup}>保存多人配置</button> <button className="button" onClick={() => setGroup(null)}>取消多人配置</button>
      </fieldset>}
    </details>}
    {(view === 'overview' || view === 'templates') && <details open={view === 'templates'}><summary>管理提示词模板（{library.templates.length}／30）</summary>
      <details className="prompt-template-assistant" open={view === 'templates'}><summary>模板助手（本机固定响应）</summary>
        <p className="field-help">输入模板要求，检查自动整理的候选内容。如校验失败可重试一次，确认后带入编辑器。模板仅在本地生成，编辑后需保存。</p>
        <label>模板要求<textarea aria-label="模板助手要求" maxLength={1200} value={assistantInstruction} onChange={(event) => setAssistantInstruction(event.target.value)} placeholder="例如：晨港夜景，蓝绿色电影光，保留主角围巾" /></label>
        <button className="button small" disabled={disabled || !assistantInstruction.trim()} onClick={() => generateAssistantCandidate(0)}>生成本地候选</button>{' '}
        <button className="button small" disabled={disabled || !assistantCandidate || assistantCandidate.attempt >= 1} onClick={() => generateAssistantCandidate(1)}>明确重试一次</button>
        {assistantCandidate && <div className="ai-candidate" aria-label="模板助手候选"><strong>{assistantCandidate.name}</strong><span className="field-help"> · 第 {assistantCandidate.attempt + 1} 次 · {assistantCandidate.source}</span><p>{assistantCandidate.prompt}</p><button className="button primary small" disabled={disabled} onClick={applyAssistantCandidate}>带入编辑器</button>{' '}<button className="button small" disabled={disabled} onClick={() => setAssistantCandidate(null)}>丢弃候选</button></div>}
      </details>
      <button className="button small" disabled={disabled || library.templates.length >= 30} onClick={() => setTemplate({ id: crypto.randomUUID(), revision: 1, name: '', prompt: '' })}>新建提示词模板</button>
      <section role="region" aria-label="内置提示词模板"><h3>内置只读模板（{builtInPromptTemplates.length}）</h3><p className="field-help">内置模板不能直接编辑；复制后会生成项目自定义副本，计入项目模板上限。</p>{builtInPromptTemplates.map((entry) => <p key={entry.id}>{entry.name} · 内置 v{entry.revision} <button className="button small" disabled={disabled || library.templates.length >= 30} onClick={() => cloneTemplate(entry.id)}>复制内置模板 {entry.name}</button></p>)}</section>
      {library.templates.map((entry) => <p key={entry.id}>{entry.name} · v{entry.revision} <button className="button small" disabled={disabled} onClick={() => setTemplate({ ...entry })}>编辑模板 {entry.name}</button> <button className="button small" disabled={disabled || library.templates.length >= 30} onClick={() => cloneTemplate(entry.id)}>复制模板 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => remove('templates', entry.id)}>移除模板 {entry.name}</button></p>)}
      {template && <fieldset disabled={disabled}><legend>编辑提示词模板</legend><label>模板名称<input aria-label="模板名称" maxLength={80} value={template.name} onChange={(event) => setTemplate({ ...template, name: event.target.value })} /></label><label>模板内容<textarea aria-label="模板内容" maxLength={1400} value={template.prompt} onChange={(event) => setTemplate({ ...template, prompt: event.target.value })} /></label><button className="button primary" onClick={() => save('templates')}>保存模板版本</button> <button className="button" onClick={() => setTemplate(null)}>取消模板编辑</button></fieldset>}
    </details>}
    {view === 'sources' && <details open><summary>管理素材来源（{sources.length}／100）</summary>
      <p className="field-help">记录素材来自哪里、适用什么许可和署名要求。来源链接与本地路径只作为项目资料保存，应用不会读取远端内容或自动判断版权。</p>
      <button className="button small" disabled={disabled || sources.length >= 100} onClick={() => setSource({ id: crypto.randomUUID(), name: '', kind: 'image', sourceUrl: null, localPath: null, license: '', attribution: '', notes: '', verified: false, createdAt: new Date().toISOString() })}>新增来源记录</button>
      {sources.map((entry) => <p key={entry.id}>{entry.name} · {entry.kind} · {entry.license || '未填写许可'}{entry.verified ? ' · 已核对' : ''} <button className="button small" disabled={disabled} onClick={() => setSource(structuredClone(entry))}>编辑来源</button> <button className="button small" disabled={disabled} onClick={() => removeSource(entry.id)}>移除来源</button></p>)}
      {source && <fieldset disabled={disabled}><legend>编辑素材来源</legend>
        <label>来源名称<input aria-label="来源名称" maxLength={100} value={source.name} onChange={(event) => setSource({ ...source, name: event.target.value })} /></label>
        <label>素材类型<select aria-label="素材类型" value={source.kind} onChange={(event) => setSource({ ...source, kind: event.target.value as AssetSource['kind'] })}><option value="image">图片</option><option value="video">视频</option><option value="audio">音频</option><option value="font">字体</option><option value="other">其他</option></select></label>
        <label>来源链接<input aria-label="来源链接" maxLength={2048} value={source.sourceUrl ?? ''} onChange={(event) => setSource({ ...source, sourceUrl: event.target.value || null })} /></label>
        <label>本地路径<input aria-label="本地路径" maxLength={4096} value={source.localPath ?? ''} onChange={(event) => setSource({ ...source, localPath: event.target.value || null })} /></label>
        <label>许可／授权<input aria-label="许可／授权" maxLength={160} value={source.license} onChange={(event) => setSource({ ...source, license: event.target.value })} /></label>
        <label>署名要求<input aria-label="署名要求" maxLength={240} value={source.attribution} onChange={(event) => setSource({ ...source, attribution: event.target.value })} /></label>
        <label>备注<textarea aria-label="来源备注" maxLength={1000} value={source.notes} onChange={(event) => setSource({ ...source, notes: event.target.value })} /></label>
        <label><input type="checkbox" checked={source.verified} onChange={(event) => setSource({ ...source, verified: event.target.checked })} />已人工核对来源和许可</label>
        <button className="button primary" onClick={saveSource}>保存来源记录</button> <button className="button" onClick={() => setSource(null)}>取消编辑</button>
      </fieldset>}
    </details>}
    {view === 'albums' && <details open><summary>管理素材相册（{albums.length}／20）</summary>
      <div className="asset-album-create"><label>新相册名称<input aria-label="新相册名称" maxLength={80} value={albumName} onChange={(event) => setAlbumName(event.target.value)} /></label><button className="button small" disabled={disabled || !albumName.trim() || albums.length >= 20} onClick={createAlbum}>新建素材相册</button></div>
      <div className="asset-album-grid" role="list" aria-label="素材相册列表">{albums.map((album) => <article className={`asset-album-card ${selectedAlbum?.id === album.id ? 'selected' : ''}`} key={album.id} role="listitem"><button className="asset-album-select" aria-pressed={selectedAlbum?.id === album.id} disabled={disabled} onClick={() => { if (album.id !== selectedAlbum?.id) setSelection(null); setSelectedAlbumId(album.id); }}><strong>{album.name}</strong><span>{album.items.length} 张图片</span></button><div className="mini-actions"><button className="button small" disabled={disabled} onClick={() => setAlbumDraft({ ...album })}>重命名</button><button className="button small delete-button" disabled={disabled} onClick={() => deleteAlbum(album.id)}>移除相册</button></div></article>)}</div>
      {albumDraft && <fieldset disabled={disabled}><legend>重命名素材相册</legend><label>相册名称<input aria-label="编辑相册名称" maxLength={80} value={albumDraft.name} onChange={(event) => setAlbumDraft({ ...albumDraft, name: event.target.value })} /></label><button className="button primary" onClick={saveAlbumName}>保存相册名称</button> <button className="button" onClick={() => setAlbumDraft(null)}>取消重命名</button></fieldset>}
      {selectedAlbum && placement && <section className="asset-album-detail" aria-label={'素材相册 ' + selectedAlbum.name}>
        <div className="panel-heading"><h3>{selectedAlbum.name} · {selectedAlbum.items.length}／200</h3>
          <button className="button small" disabled={disabled || selectedAlbum.items.length >= 200} onClick={() => void importAlbumImages()}>导入图片到当前相册</button>
        </div>
        <div className="album-drop" role="group" aria-label="拖入或粘贴相册图片" tabIndex={disabled ? -1 : 0}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault(); event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.files.length) void importAlbumImages(Array.from(event.dataTransfer.files));
          }}
          onPaste={(event) => {
            if (!event.clipboardData.files.length) return;
            event.preventDefault(); void importAlbumImages(Array.from(event.clipboardData.files));
          }}>拖入本地图片，或点此处后粘贴图片</div>
        <p className="field-help">本地文件只登记路径。无路径的粘贴图片会在本机保存一份 PNG。拖动卡片可排序，勾选图片可按相册顺序铺图。</p>
        <div className="asset-album-batch-actions">
          <strong>{checked ? '已选' : '整册'} {placement.items.length} 张</strong>
          {checked && <button className="button small" disabled={disabled} onClick={() => setSelection(null)}>使用整册</button>}
          <button className="button small" disabled={disabled || !placement.items.length} onClick={() => applyAlbumToScenes('one-to-one')}>一图一镜铺到分镜</button>
          <button className="button small" disabled={disabled || !placement.items.length} onClick={() => applyAlbumToScenes('loop')}>循环铺满现有分镜</button>
        </div>
        <p className="field-help" aria-live="polite">{placement.items.length
          ? <>从第 {startIndex + 1} 镜开始。一图一镜覆盖 {placement.overwrite} 镜，新增 {placement.append} 镜{placement.single.length < placement.items.length && '（达到 100 镜后停止）'}。循环铺图用前 {placement.loop.length} 张覆盖 {placement.loopCount} 镜。</>
          : checked ? '请勾选图片，或选择使用整册。' : null}</p>
        <div className="asset-grid">{selectedAlbum.items.map((item, index) => <article className={`asset-thumb${draggedAlbumItemId === item.id ? ' is-dragging' : ''}${albumDropTargetIndex === index && draggedAlbumItemId !== item.id ? ' is-drop-target' : ''}`} key={item.id} draggable={!disabled} aria-grabbed={draggedAlbumItemId === item.id || undefined} onDragStart={(event) => { if (disabled) return; setDraggedAlbumItemId(item.id); setAlbumDropTargetIndex(index); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => { if (!draggedAlbumItemId || draggedAlbumItemId === item.id) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setAlbumDropTargetIndex(index); }} onDrop={(event) => { event.preventDefault(); dropAlbumItem(index); }} onDragEnd={finishAlbumDrag}>
          <label className="asset-pick"><input type="checkbox" aria-label={'选择铺图 ' + item.name} disabled={disabled} checked={checked?.has(item.id) ?? false} onChange={() => toggleItem(selectedAlbum.id, item.id)} />选入铺图</label>
          {albumPreviews[item.path] ? <img src={albumPreviews[item.path]} alt={item.name} /> : <span aria-hidden="true">图片</span>}<p title={item.path}>{item.name}</p><div className="asset-thumb-actions"><button className="button small" disabled={disabled} onClick={() => applyAlbumItem(item)}>应用到当前分镜</button><button className="button small" aria-label={'上移 ' + item.name} disabled={disabled || index === 0} onClick={() => moveAlbumItem(selectedAlbum.id, item.id, 'up')}>上移</button><button className="button small" aria-label={'下移 ' + item.name} disabled={disabled || index === selectedAlbum.items.length - 1} onClick={() => moveAlbumItem(selectedAlbum.id, item.id, 'down')}>下移</button><button className="button small" disabled={disabled} onClick={() => deleteAlbumItem(selectedAlbum.id, item.id)}>移除记录</button></div></article>)}{selectedAlbum.items.length === 0 && <p className="field-help">当前相册为空，请从桌面入口导入图片。</p>}</div></section>}

    </details>}
    <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void native(async () => {
      if (!window.desktop?.importVisualLibrary) throw new Error('请启动包含角色库功能的新桌面入口。');
      const value = await window.desktop.importVisualLibrary(); if (value) setIncoming(value);
    })}>导入角色与提示词库</button><button className="button small" disabled={disabled} onClick={() => void native(async () => {
      if (!window.desktop?.exportVisualLibrary) throw new Error('请启动包含角色库功能的新桌面入口。');
      if (await window.desktop.exportVisualLibrary(library)) setNotice('已导出角色、多人配置与模板文字、标签和参考图路径；文件不包含图片本身。');
    })}>导出角色与提示词库</button></div>
    {incoming && <div className="ai-candidate"><h3>待追加资料</h3><p>角色：{incoming.characters.map((entry) => entry.name).join('、') || '无'}；多人配置：{incoming.characterGroups?.map((entry) => entry.name).join('、') || '无'}；模板：{incoming.templates.map((entry) => entry.name).join('、') || '无'}</p><button className="button primary" disabled={disabled} onClick={() => action(() => { onChange({ visualLibrary: appendVisualLibrary(library, incoming) }); setIncoming(null); setNotice('已追加独立副本，现有资料及分镜选择保持。请保存项目。'); })}>确认追加资料副本</button> <button className="button" disabled={disabled} onClick={() => setIncoming(null)}>丢弃导入资料</button></div>}
    {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
  </div></section>;
}
