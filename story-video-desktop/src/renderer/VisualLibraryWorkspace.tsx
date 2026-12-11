import { useState } from 'react';
import type { Project, Scene } from '../shared/project';
import { appendVisualLibrary, characterCardSchema, promptTemplateSchema, visualLibrarySchema, type CharacterCard, type PromptTemplate, type VisualLibrary } from '../shared/visual-library';

export default function VisualLibraryWorkspace({ project, scene, disabled, onChange, onScene, onBusyChange }: {
  project: Project; scene: Scene; disabled: boolean; onChange(changes: Partial<Project>): void; onScene(changes: Partial<Scene>): void; onBusyChange(value: boolean): void;
}) {
  const library = project.visualLibrary ?? { characters: [], templates: [] };
  const [card, setCard] = useState<CharacterCard | null>(null);
  const [template, setTemplate] = useState<PromptTemplate | null>(null);
  const [incoming, setIncoming] = useState<VisualLibrary | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  function action(run: () => void) {
    setError('');
    try { run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '资料操作失败。'); }
  }
  function save(kind: 'characters' | 'templates') {
    action(() => {
      const item = kind === 'characters' ? characterCardSchema.parse(card) : promptTemplateSchema.parse(template);
      const existing = library[kind].find((entry) => entry.id === item.id);
      const updated = { ...item, revision: existing ? existing.revision + 1 : 1 };
      const next = visualLibrarySchema.parse({ ...library, [kind]: [...library[kind].filter((entry) => entry.id !== item.id), updated] });
      onChange({ visualLibrary: next });
      if (kind === 'characters') setCard(null); else setTemplate(null);
      setNotice('已保存新版本；已关联镜头会使用新设定，旧候选需要重新核对。请保存项目。');
    });
  }
  function remove(kind: 'characters' | 'templates', id: string) {
    if (!window.confirm('移除此资料并解除全片对应关联？已生成图片和磁盘文件保留，相关审核将过期。')) return;
    onChange({ visualLibrary: { ...library, [kind]: library[kind].filter((entry) => entry.id !== id) }, scenes: project.scenes.map((entry) => kind === 'characters' ? { ...entry, characterIds: entry.characterIds?.filter((value) => value !== id) } : { ...entry, promptTemplateId: entry.promptTemplateId === id ? null : entry.promptTemplateId }) });
    if (card?.id === id) setCard(null);
    if (template?.id === id) setTemplate(null);
  }
  async function native(run: () => Promise<void>) {
    setError(''); onBusyChange(true);
    try { await run(); } catch (cause) { setError(cause instanceof Error ? cause.message : '文件操作失败。'); }
    finally { onBusyChange(false); }
  }
  return <section className="panel ai-workspace" aria-label="角色与提示词库"><div className="panel-heading"><h2>角色与提示词库</h2></div><div className="ai-workspace-content">
    <p className="field-help">选择的文字设定与当前绘图提示词一起发送。参考图只作本地资料，不上传；跨镜一致性仍需逐图核对。库随项目保存，可导出 JSON 后在其他项目追加副本，参考图片需自行迁移。</p>
    <fieldset disabled={disabled}><legend>当前分镜引用</legend>
      <label>画风模板<select aria-label="画风模板" value={scene.promptTemplateId ?? ''} onChange={(event) => onScene({ promptTemplateId: event.target.value || null })}><option value="">不使用模板</option>{library.templates.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · v{entry.revision}</option>)}</select></label>
      <div role="group" aria-label="当前分镜角色">{library.characters.map((entry) => <label key={entry.id}><input type="checkbox" checked={scene.characterIds?.includes(entry.id) ?? false} onChange={(event) => action(() => {
        const ids = event.target.checked ? [...(scene.characterIds ?? []), entry.id] : (scene.characterIds ?? []).filter((id) => id !== entry.id);
        if (ids.length > 6) throw new Error('每镜最多选择 6 个角色。');
        onScene({ characterIds: ids });
      })} />{entry.name} · v{entry.revision}</label>)}</div>
    </fieldset>
    <details><summary>管理角色卡（{library.characters.length}／30）</summary>
      <button className="button small" disabled={disabled || library.characters.length >= 30} onClick={() => setCard({ id: crypto.randomUUID(), revision: 1, name: '', description: '', tags: [], referencePaths: [] })}>新建角色卡</button>
      {library.characters.map((entry) => <p key={entry.id}>{entry.name} · {entry.tags.join('、')} · v{entry.revision} <button className="button small" disabled={disabled} onClick={() => setCard(structuredClone(entry))}>编辑角色 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => remove('characters', entry.id)}>移除角色 {entry.name}</button></p>)}
      {card && <fieldset disabled={disabled}><legend>编辑角色卡</legend>
        <label>角色名称<input aria-label="角色名称" maxLength={80} value={card.name} onChange={(event) => setCard({ ...card, name: event.target.value })} /></label>
        <label>外观与固定设定<textarea aria-label="外观与固定设定" maxLength={800} value={card.description} onChange={(event) => setCard({ ...card, description: event.target.value })} /></label>
        <label>角色标签（逗号分隔）<input value={card.tags.join(',')} onChange={(event) => setCard({ ...card, tags: event.target.value.split(/[,，]/u).filter((value) => value.trim()) })} /></label>
        <button className="button small" disabled={card.referencePaths.length >= 4} onClick={() => void native(async () => {
          if (!window.desktop?.importImages) throw new Error('请使用桌面入口选择参考图。');
          const images = await window.desktop.importImages(); const paths = [...new Set([...card.referencePaths, ...images.map((entry) => entry.path)])];
          if (paths.length > 4) throw new Error('每个角色最多 4 张参考图，本次未添加。');
          setCard({ ...card, referencePaths: paths });
        })}>选择本地参考图</button>
        {card.referencePaths.map((file) => <p key={file}>{file.split(/[\\/]/u).pop()} <button className="button small" onClick={() => setCard({ ...card, referencePaths: card.referencePaths.filter((value) => value !== file) })}>解除参考图</button></p>)}
        <button className="button primary" onClick={() => save('characters')}>保存角色版本</button> <button className="button" onClick={() => setCard(null)}>取消角色编辑</button>
      </fieldset>}
    </details>
    <details><summary>管理提示词模板（{library.templates.length}／30）</summary>
      <button className="button small" disabled={disabled || library.templates.length >= 30} onClick={() => setTemplate({ id: crypto.randomUUID(), revision: 1, name: '', prompt: '' })}>新建提示词模板</button>
      {library.templates.map((entry) => <p key={entry.id}>{entry.name} · v{entry.revision} <button className="button small" disabled={disabled} onClick={() => setTemplate({ ...entry })}>编辑模板 {entry.name}</button> <button className="button small" disabled={disabled} onClick={() => remove('templates', entry.id)}>移除模板 {entry.name}</button></p>)}
      {template && <fieldset disabled={disabled}><legend>编辑提示词模板</legend><label>模板名称<input aria-label="模板名称" maxLength={80} value={template.name} onChange={(event) => setTemplate({ ...template, name: event.target.value })} /></label><label>模板内容<textarea aria-label="模板内容" maxLength={1400} value={template.prompt} onChange={(event) => setTemplate({ ...template, prompt: event.target.value })} /></label><button className="button primary" onClick={() => save('templates')}>保存模板版本</button> <button className="button" onClick={() => setTemplate(null)}>取消模板编辑</button></fieldset>}
    </details>
    <div className="ai-actions"><button className="button small" disabled={disabled} onClick={() => void native(async () => {
      if (!window.desktop?.importVisualLibrary) throw new Error('请启动包含角色库功能的新桌面入口。');
      const value = await window.desktop.importVisualLibrary(); if (value) setIncoming(value);
    })}>导入角色与提示词库</button><button className="button small" disabled={disabled} onClick={() => void native(async () => {
      if (!window.desktop?.exportVisualLibrary) throw new Error('请启动包含角色库功能的新桌面入口。');
      if (await window.desktop.exportVisualLibrary(library)) setNotice('已导出角色与模板文字、标签和参考图路径；文件不包含图片本身。');
    })}>导出角色与提示词库</button></div>
    {incoming && <div className="ai-candidate"><h3>待追加资料</h3><p>角色：{incoming.characters.map((entry) => entry.name).join('、') || '无'}；模板：{incoming.templates.map((entry) => entry.name).join('、') || '无'}</p><button className="button primary" disabled={disabled} onClick={() => action(() => { onChange({ visualLibrary: appendVisualLibrary(library, incoming) }); setIncoming(null); setNotice('已追加独立副本，现有资料及分镜选择保持。请保存项目。'); })}>确认追加资料副本</button> <button className="button" disabled={disabled} onClick={() => setIncoming(null)}>丢弃导入资料</button></div>}
    {notice && <p role="status">{notice}</p>}{error && <p className="ai-error" role="alert">{error}</p>}
  </div></section>;
}
