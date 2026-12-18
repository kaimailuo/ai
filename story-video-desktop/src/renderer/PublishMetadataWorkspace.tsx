import { useEffect, useState } from 'react';
import { defaultPublishMeta, parsePublishTopics, publishMetaSchema, publishTopicsText, type PublishMeta } from '../shared/publish-meta';
import type { Project } from '../shared/project';

export default function PublishMetadataWorkspace({ project, disabled, onChange }: {
  project: Project;
  disabled: boolean;
  onChange(changes: Partial<Project>): void;
}) {
  const [meta, setMeta] = useState<PublishMeta>(project.publishMeta ?? defaultPublishMeta);
  const [topics, setTopics] = useState(publishTopicsText(meta.topics));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const next = project.publishMeta ?? defaultPublishMeta;
    setMeta(next);
    setTopics(publishTopicsText(next.topics));
  }, [project.publishMeta]);

  function apply() {
    try {
      const next = publishMetaSchema.parse({ ...meta, topics: parsePublishTopics(topics) });
      onChange({ publishMeta: next });
      setMeta(next);
      setTopics(publishTopicsText(next.topics));
      setNotice('发布辅助元数据已应用，请保存项目。');
      setError('');
    } catch {
      setError('简介最多 1000 字，种子评论最多 300 字，话题最多 20 个。');
    }
  }

  return <section className="panel ai-workspace" aria-label="发布辅助元数据"><div className="panel-heading"><h2>发布辅助元数据</h2><span className="muted">本地保存</span></div><div className="ai-workspace-content">
    <p className="field-help">标题和副标题沿用封面设置。在此保存简介、话题和种子评论，复制后可前往发布平台使用。</p>
    <div className="field-help"><strong>标题：</strong>{project.title}<br /><strong>副标题：</strong>{project.cover?.subtitle?.trim() || '未填写（可在「封面与片头片尾」编辑）'}</div>
    <fieldset disabled={disabled}>
      <label>发布简介<textarea aria-label="发布简介" maxLength={1000} rows={4} value={meta.description} onChange={(event) => setMeta({ ...meta, description: event.target.value })} /></label>
      <label>话题（逗号或换行分隔）<textarea aria-label="发布话题" maxLength={1200} rows={3} value={topics} onChange={(event) => setTopics(event.target.value)} placeholder="例如：故事解说、人物成长、本地创作" /></label>
      <label>种子评论<textarea aria-label="发布种子评论" maxLength={300} rows={3} value={meta.seedComment} onChange={(event) => setMeta({ ...meta, seedComment: event.target.value })} /></label>
      <button type="button" className="button small" onClick={apply}>应用发布辅助元数据</button>
    </fieldset>
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
  </div></section>;
}
