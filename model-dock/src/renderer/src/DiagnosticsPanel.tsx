import type { ReactNode } from 'react';
import { CheckCircle2, CircleHelp } from 'lucide-react';
import type { ToolDiagnostics } from '../../shared/types';

export function DiagnosticsPanel({ result }: { result: ToolDiagnostics }): ReactNode {
  return <div className="diagnostics-panel">
    <div className="info-bar">{result.verification.ok ? <CheckCircle2 size={18} /> : <CircleHelp size={18} />}<p>{result.verification.detail}{result.verification.version && ` · ${result.verification.version}`}</p></div>
    <h3>程序路径</h3>{result.candidates.length ? result.candidates.map((candidate) => <div className="diagnostic-item" key={candidate.path}><span className={`badge ${candidate.selected ? 'green' : 'neutral'}`}>{candidate.selected ? '当前选择' : '其他安装 / 别名'} · {candidate.managed ? '应用管理' : '外部安装'}</span><code>{candidate.path}</code>{candidate.realPath !== candidate.path && <small>实际文件：{candidate.realPath}</small>}</div>) : <p className="modal-hint">未找到可访问的程序路径。</p>}
    <h3>环境变量冲突线索 <span className="title-count">{result.conflicts.length}</span></h3>{result.conflicts.length ? result.conflicts.map((conflict) => <div className="diagnostic-item" key={`${conflict.source}:${conflict.location}:${conflict.name}`}><strong>{conflict.name}</strong><small>{conflict.source === 'process' ? '应用继承的进程环境' : `${conflict.location}:${conflict.line}`}</small><p>{conflict.detail}</p></div>) : <p className="modal-hint">检查范围内未发现冲突；不代表所有终端环境均无冲突。</p>}
    {result.warnings.map((warning) => <p className="diagnostic-warning" key={warning}><CircleHelp size={15} />{warning}</p>)}
  </div>;
}
