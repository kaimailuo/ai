import { useEffect, useState } from 'react';
import type { Project, Scene } from '../shared/project';
import { defaultPodcast, parsePodcastScript, podcastSchema, podcastScript, speakerLabel, type Podcast, type Speaker } from '../shared/podcast';
import { sceneReplacementWarning } from '../shared/project';

function roleScenes(scenes: readonly Scene[]): string {
  return podcastScript(scenes);
}

export default function PodcastWorkspace({ project, disabled, onChange }: {
  project: Project;
  disabled: boolean;
  onChange(changes: Partial<Project>): void;
}) {
  const [config, setConfig] = useState<Podcast>(project.podcast ?? defaultPodcast);
  const [script, setScript] = useState(roleScenes(project.scenes));
  const [candidate, setCandidate] = useState<Array<{ speaker: Speaker; text: string }> | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { setConfig(project.podcast ?? defaultPodcast); setScript(roleScenes(project.scenes)); }, [project.podcast, project.scenes]);

  function saveConfig(patch: Partial<Podcast>) {
    const next = podcastSchema.parse({ ...config, ...patch });
    setConfig(next); onChange({ podcast: next }); setNotice('双人播客设置已应用，请保存项目。'); setError('');
  }

  function preview() {
    try { setCandidate(parsePodcastScript(script)); setError(''); setNotice('已生成角色分段预览；确认后才替换当前分镜。'); }
    catch (cause) { setCandidate(null); setError(cause instanceof Error ? cause.message : '角色分段失败。'); }
  }

  function adopt() {
    if (!candidate) return;
    if (!window.confirm(`${sceneReplacementWarning(project.scenes)}\n将按主持人／主讲人角色替换为 ${candidate.length} 个分镜；图片、配音和字幕引用不会自动保留。`)) return;
    const scenes: Scene[] = candidate.map((item) => ({ id: crypto.randomUUID(), text: item.text, prompt: '', description: '', imagePath: null, duration: Math.min(30, Math.max(3, Math.ceil(item.text.length / 4))), motion: project.production?.setup.motion ?? 'zoom', speaker: item.speaker }));
    onChange({ podcast: { ...config, enabled: true }, scenes }); setCandidate(null); setNotice(`已采用 ${scenes.length} 个双人播客分镜；请重新补齐图片、配音和审核。`); setError('');
  }

  const active = config.enabled;
  return <section className="panel ai-workspace" aria-label="双人播客"><div className="panel-heading"><h2>双人播客</h2><span className="muted">本地角色路由</span></div><div className="ai-workspace-content">
    <p className="field-help">为主持人和主讲人分别设置音色标识。按镜配音时会根据当前角色选用对应音色，请逐镜试听后采用。</p>
    <fieldset disabled={disabled}>
      <label className="checkbox-label"><input type="checkbox" checked={active} onChange={(event) => saveConfig({ enabled: event.target.checked })} />启用双人播客角色路由</label>
      <div className="form-row"><label>主持人 voice<input aria-label="主持人 voice" maxLength={200} value={config.hostVoice} onChange={(event) => setConfig({ ...config, hostVoice: event.target.value })} onBlur={() => saveConfig({ hostVoice: config.hostVoice })} /></label><label>主讲人 voice<input aria-label="主讲人 voice" maxLength={200} value={config.guestVoice} onChange={(event) => setConfig({ ...config, guestVoice: event.target.value })} onBlur={() => saveConfig({ guestVoice: config.guestVoice })} /></label></div>
      <label>画面模式<select aria-label="双人播客画面模式" value={config.coverMode} onChange={(event) => saveConfig({ coverMode: event.target.value as Podcast['coverMode'] })}><option value="single">单封面／连续音频</option><option value="scenes">多分镜／逐段画面</option></select></label>
      <label>角色分段稿<textarea aria-label="双人播客角色分段稿" rows={6} maxLength={30000} value={script} onChange={(event) => { setScript(event.target.value); setCandidate(null); }} placeholder="主持人：欢迎来到节目\n主讲人：今天我们聊聊……" /></label>
      <div className="ai-actions"><button type="button" className="button small" onClick={preview}>预览角色分段</button><button type="button" className="button small" disabled={!candidate} onClick={adopt}>明确采用角色分段</button></div>
    </fieldset>
    {candidate && <div className="ai-candidate"><h3>角色分段预览 · {candidate.length} 段</h3><ol className="generated-scenes">{candidate.map((item, index) => <li key={`${item.speaker}-${index}`}><strong>{speakerLabel(item.speaker)}</strong>：{item.text}</li>)}</ol><p className="field-help">预览不会改项目；明确采用后会替换分镜数组并使下游素材／审核需要重新核对。</p></div>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
