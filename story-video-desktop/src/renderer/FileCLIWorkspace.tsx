import { useEffect, useState } from 'react';
import type { FileCliStatus } from '../shared/file-cli';

const emptyStatus: FileCliStatus = { root: '', inbox: '', results: '', tasks: '', processed: '', enabled: false, intervalMs: 2000, pending: 0, resultCount: 0, taskCount: 0 };

export default function FileCLIWorkspace({ disabled, onBusyChange }: { disabled: boolean; onBusyChange(busy: boolean): void }) {
  const [status, setStatus] = useState<FileCliStatus>(emptyStatus);
  const [error, setError] = useState(''); const [pending, setPending] = useState(false);
  const available = Boolean(window.desktop?.getFileCliStatus);

  async function refresh(action: () => Promise<FileCliStatus>) {
    if (pending || disabled || !available) return;
    setPending(true); onBusyChange(true); setError('');
    try { setStatus(await action()); } catch (cause) { setError(cause instanceof Error ? cause.message : '文件式 CLI 状态读取失败。'); }
    finally { setPending(false); onBusyChange(false); }
  }
  useEffect(() => {
    if (!available) return;
    void window.desktop!.getFileCliStatus().then(setStatus).catch(() => setError('文件式 CLI 状态读取失败；不会自动启用或扫描。'));
  }, [available]);

  return <section className="panel ai-workspace" aria-label="文件式 CLI">
    <div className="panel-heading"><h2>文件式 CLI</h2><span className="tag">本地文件</span></div>
    <div className="ai-workspace-content">
      <p className="field-help">启用后每 {status.intervalMs / 1000} 秒读取本机 inbox 目录下的 JSON 文件。结果写入 results，状态写入 tasks。支持格式检查、预设查询、状态查询和本地规则分句。</p>
      <div className="file-cli-paths"><span>根目录：{status.root || '桌面客户端启动后显示'}</span><span>待处理 {status.pending} · 结果 {status.resultCount} · 任务 {status.taskCount}</span></div>
      <div className="ai-actions">
        <button className="button small" disabled={disabled || pending || !available} onClick={() => void refresh(() => window.desktop!.setFileCliEnabled(!status.enabled))}>{status.enabled ? '停用文件式 CLI' : '启用文件式 CLI'}</button>
        <button className="text-button" disabled={disabled || pending || !available} onClick={() => void refresh(() => window.desktop!.scanFileCli())}>立即扫描</button>
      </div>
      <details><summary>请求格式与目录</summary><pre>{JSON.stringify({ inbox: status.inbox || 'file-cli-v1/inbox', results: status.results || 'file-cli-v1/results', tasks: status.tasks || 'file-cli-v1/tasks', request: { id: 'UUID', command: 'split_script', script: '第一句。第二句。' } }, null, 2)}</pre></details>
      <p className="field-help">处理后的请求会移入 processed 保留原文件；无效请求会写入失败结果并归档，不自动删除、不自动重试。启用状态写入本地设置，重启后会恢复扫描。</p>
      {error && <p role="alert">{error}</p>}
    </div>
  </section>;
}
