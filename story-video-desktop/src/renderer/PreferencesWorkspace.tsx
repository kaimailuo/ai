import { useEffect, useState } from 'react';
import { defaultPreferences, parsePreferences, preferencesSchema, type Preferences } from '../shared/preferences';
import CaptionStyleEditor from './CaptionStyleEditor';
import { applyDraftTemplate, cloneDraftTemplate, createDraftTemplate, draftTemplateSettingsFromProject, removeDraftTemplate, updateDraftTemplate, type DraftTemplate } from '../shared/draft-templates';
import type { Project } from '../shared/project';
import { createLocalMigrationBundle, mergeLocalMigration, type LocalMigrationBundle } from '../shared/local-migration';

export default function PreferencesWorkspace({ project, disabled, onBusyChange, onApplyTemplate, onApplyMigration }: { project: Project; disabled: boolean; onBusyChange(busy: boolean): void; onApplyTemplate(project: Project): void; onApplyMigration(project: Project): void }) {
  const [draft, setDraft] = useState<Preferences>(defaultPreferences); const [candidate, setCandidate] = useState<Preferences | null>(null);
  const [migrationCandidate, setMigrationCandidate] = useState<LocalMigrationBundle | null>(null);
  const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [pending, setPending] = useState(false);
  const [templateName, setTemplateName] = useState('');
  useEffect(() => {
    let disposed = false;
    void window.desktop?.getPreferences?.().then((value) => { if (!disposed) setDraft(parsePreferences(value)); }).catch(() => { if (!disposed) setError('媒体默认设置读取失败，原文件保留；可明确保存有效设置或导入备份。'); });
    return () => { disposed = true; };
  }, []);
  async function run(action: () => Promise<void>) {
    if (pending || disabled || !window.desktop?.getPreferences) return;
    setPending(true); onBusyChange(true); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : '媒体设置操作失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  function templateAction(action: () => DraftTemplate[] | void) {
    setError('');
    try { const next = action(); if (next) setDraft((old) => ({ ...old, templates: next })); } catch (cause) { setError(cause instanceof Error ? cause.message : '草稿模板操作失败。'); }
  }
  function saveTemplates() {
    void run(async () => { await window.desktop!.savePreferences(preferencesSchema.parse(draft)); setNotice('工作流模板已保存；不会上传项目内容。'); });
  }
  function createTemplate() {
    const name = templateName.trim();
    if (!name) { setError('请填写草稿模板名称。'); return; }
    templateAction(() => [...draft.templates, createDraftTemplate(name, project)]);
    setTemplateName(''); setNotice('已用当前制作参数创建草稿模板；请保存工作流模板。');
  }
  function updateTemplate(template: DraftTemplate) {
    templateAction(() => updateDraftTemplate(draft.templates, { ...template, settings: draftTemplateSettingsFromProject(project) }));
    setNotice(`已用当前制作参数更新「${template.name}」；请保存工作流模板。`);
  }
  function migrationBundle() {
    return createLocalMigrationBundle({ preferences: draft, visualLibrary: project.visualLibrary, voiceLab: project.voiceLab, assetSources: project.assetSources, assetAlbums: project.assetAlbums });
  }
  function applyMigration() {
    if (!migrationCandidate) return;
    void run(async () => {
      const merged = mergeLocalMigration({ preferences: draft, visualLibrary: project.visualLibrary, voiceLab: project.voiceLab, assetSources: project.assetSources, assetAlbums: project.assetAlbums }, migrationCandidate);
      await window.desktop!.savePreferences(merged.state.preferences);
      onApplyMigration({ ...project, visualLibrary: merged.state.visualLibrary, voiceLab: merged.state.voiceLab, assetSources: merged.state.assetSources, assetAlbums: merged.state.assetAlbums });
      setDraft(merged.state.preferences); setMigrationCandidate(null);
      setNotice(`已合并迁移包：角色 ${merged.added.characters}、模板 ${merged.added.templates}、音色 ${merged.added.voiceProfiles}、素材来源 ${merged.added.sources}、相册 ${merged.added.albums}；重复音色 ${merged.skipped.duplicateVoices} 条已跳过。`);
    });
  }
  return <section className="panel ai-workspace" aria-label="媒体默认设置"><div className="panel-heading"><h2>媒体默认设置</h2></div><div className="ai-workspace-content">
    <p className="field-help">保存后用于下一次点击「新建」；已有项目保持原设置。备份仅包含媒体参数，不含项目、素材、模型地址或密钥。v1 备份预览时补齐默认字幕样式，确认保存才生效。</p>
    <fieldset disabled={disabled || pending || !window.desktop?.getPreferences}>
      <label>默认比例<select aria-label="默认画面比例" value={draft.media.aspect} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, aspect: event.target.value as Preferences['media']['aspect'] } })}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label>
      <label>默认分辨率<select aria-label="默认输出分辨率" value={draft.media.resolution} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, resolution: event.target.value as Preferences['media']['resolution'] } })}><option value="720p">720p</option><option value="1080p">1080p</option></select></label>
      <label>默认转场<select aria-label="默认转场" value={draft.media.transition} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, transition: event.target.value as Preferences['media']['transition'] } })}><option value="cut">直接切换</option><option value="fade">淡入淡出</option><option value="dissolve">尾帧叠化 · 保持时间轴</option></select></label>
      <label>默认运镜<select aria-label="默认运镜" value={draft.media.motion} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, motion: event.target.value as Preferences['media']['motion'] } })}><option value="zoom">缓慢推进</option><option value="still">静态画面</option></select></label>
      <label><input type="checkbox" checked={draft.media.captions} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, captions: event.target.checked } })} />新项目默认烧录字幕</label>
      <label>默认 BGM 音量<input aria-label="默认背景音乐音量" type="number" min="0" max="1" step="0.01" value={draft.media.bgmVolume} onChange={(event) => setDraft({ ...draft, media: { ...draft.media, bgmVolume: Number(event.target.value) } })} /></label>
      <details><summary>默认字幕样式</summary><CaptionStyleEditor labelPrefix="默认" value={draft.media.captionStyle} disabled={disabled || pending} onChange={(captionStyle) => setDraft({ ...draft, media: { ...draft.media, captionStyle } })} /></details>
      <button className="button small" onClick={() => void run(async () => { await window.desktop!.savePreferences(preferencesSchema.parse(draft)); setNotice('媒体默认设置已保存，下一次新建项目时应用。'); })}>保存媒体默认设置</button>{' '}
      <button className="button small" onClick={() => void run(async () => { setCandidate(await window.desktop!.importPreferences()); })}>预览导入媒体设置</button>{' '}
      <button className="button small" onClick={() => void run(async () => { const file = await window.desktop!.exportPreferences(preferencesSchema.parse(draft)); setNotice(file ? '媒体设置备份已导出。' : '已取消备份导出。'); })}>导出媒体设置备份</button>
      <button className="button small" onClick={() => void run(async () => { const file = await window.desktop!.exportLocalMigration(migrationBundle()); setNotice(file ? '本地配置迁移包已导出；不含凭据与项目媒体。' : '已取消配置迁移包导出。'); })}>导出本地配置迁移包</button>{' '}
      <button className="button small" onClick={() => void run(async () => { setMigrationCandidate(await window.desktop!.importLocalMigration()); })}>预览配置迁移包</button>
    </fieldset>
    {candidate && <div><pre>{JSON.stringify(candidate.media, null, 2)}</pre><button className="button" disabled={disabled || pending} onClick={() => { setDraft(candidate); setCandidate(null); setNotice('已载入备份候选，请检查后保存媒体默认设置。'); }}>载入设置候选</button>{' '}<button className="button" onClick={() => setCandidate(null)}>放弃设置候选</button></div>}
    {migrationCandidate && <div className="ai-candidate"><h3>待合并配置迁移包</h3><p>导出时间：{migrationCandidate.exportedAt}；角色 {migrationCandidate.visualLibrary.characters.length}、模板 {migrationCandidate.visualLibrary.templates.length}、音色 {migrationCandidate.voiceLab.profiles.length}、配音历史 {migrationCandidate.voiceLab.history.length}、素材来源 {migrationCandidate.assetSources.sources.length}、相册 {migrationCandidate.assetAlbums.length}。</p><p className="field-help">只会合并本地资料和媒体默认设置；本地路径原样保留。项目分镜、图片、视频、配音文件、模型地址、密钥和市场兑换内容不在迁移包中。</p><button className="button primary" disabled={disabled || pending} onClick={applyMigration}>明确合并到当前项目</button>{' '}<button className="button" disabled={pending} onClick={() => setMigrationCandidate(null)}>丢弃迁移候选</button></div>}
    <details className="draft-template-manager"><summary>工作流模板（{draft.templates.length}／30）</summary>
      <p className="field-help">模板保存类别、画布、字幕、转场、配音和制作设置。套用后保留当前文案、分镜和素材，请重新核对审核。模型地址和密钥不会写入模板。</p>
      <div className="form-row"><label>新建模板名称<input aria-label="新建草稿模板名称" maxLength={80} value={templateName} onChange={(event) => setTemplateName(event.target.value)} /></label><button className="button small" disabled={disabled || pending || draft.templates.length >= 30} onClick={createTemplate}>从当前项目新建</button></div>
      {draft.templates.map((template) => <article className="ai-candidate" key={template.id} aria-label={`草稿模板 ${template.name}`}><div><strong>{template.name}</strong><span className="field-help"> · v{template.revision} · {template.builtin ? '内置只读' : '自定义'}</span></div><p className="field-help">{template.settings.aspect === 'portrait' ? '9:16' : '16:9'} · {template.settings.resolution} · {template.settings.setup.executionMode === 'direct' ? '直接分句' : template.settings.setup.executionMode === 'auto' ? '自动编排' : '半自动审核'} · {template.settings.narrationMode === 'scenes' ? '按镜配音' : '全片配音'}</p><button className="button small" disabled={disabled || pending} onClick={() => { onApplyTemplate(applyDraftTemplate(project, template)); setNotice(`已应用草稿模板「${template.name}」；当前分镜和素材保持，请重新核对制作审核。`); }}>应用到当前项目</button>{' '}<button className="button small" disabled={disabled || pending || draft.templates.length >= 30} onClick={() => { templateAction(() => cloneDraftTemplate(draft.templates, template.id)); setNotice(`已复制草稿模板「${template.name}」；请保存工作流模板。`); }}>复制模板</button>{' '}<button className="button small" disabled={disabled || pending || template.builtin} onClick={() => updateTemplate(template)}>用当前项目更新</button>{' '}<button className="button small" disabled={disabled || pending || template.builtin} onClick={() => { templateAction(() => removeDraftTemplate(draft.templates, template.id)); setNotice(`已移除草稿模板「${template.name}」；请保存工作流模板。`); }}>移除模板</button></article>)}
      <button className="button small" disabled={disabled || pending || !window.desktop?.getPreferences} onClick={saveTemplates}>保存工作流模板</button>
    </details>
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
