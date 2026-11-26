import { useState, type ReactNode } from 'react';
import { CheckCircle2, CircleHelp, LoaderCircle } from 'lucide-react';
import type { AcceptancePreview, AcceptanceReport, AcceptanceStepId } from '../../shared/types';

const labels: Record<AcceptanceStepId, string> = { response: '普通 Responses 响应', stream: 'SSE 流式输出', toolCall: '虚构工具调用', toolResult: '工具结果回传与续答' };
export function AcceptanceResult({ report }: { report: AcceptanceReport }): ReactNode {
  return <section className="acceptance-result"><h3>{report.providerName} · {report.status === 'passed' ? '协议验收通过' : report.status === 'cancelled' ? '已停止' : '未全部通过'}</h3><p className="modal-hint">{report.model} · {new Date(report.finishedAt).toLocaleString('zh-CN')} · 已发送 {report.requests} 次请求</p>{report.steps.map((step) => <div className="diagnostic-item" key={step.id}><strong>{labels[step.id]} <span className={`badge ${step.status === 'passed' ? 'green' : step.status === 'failed' ? 'amber' : 'neutral'}`}>{step.status === 'passed' ? '通过' : step.status === 'failed' ? '失败' : '未执行'}</span></strong><p>{step.detail}</p><small>{step.latencyMs} ms{step.httpStatus !== null && ` · HTTP ${step.httpStatus}`}{step.inputTokens !== null && ` · 输入 ${step.inputTokens} Token`}{step.outputTokens !== null && ` · 输出 ${step.outputTokens} Token`}</small></div>)}<p className="diagnostic-warning"><CircleHelp size={15} />这是本次配置的历史协议测试，不代表真实 CLI、桌面客户端、后续请求或计费准确性已经验收。</p></section>;
}
export function AcceptancePanel({ preview, report, running, onStart, onStop, onClose }: { preview: AcceptancePreview; report: AcceptanceReport | null; running: boolean; onStart(): void; onStop(): void; onClose(): void }): ReactNode {
  const [confirmed, setConfirmed] = useState(false);
  return <><div className="info-bar"><CircleHelp size={18} /><p>此操作会真正请求模型，可能消耗额度或产生费用。模型列表连接测试不会执行这些请求；列表中出现模型也不代表当前订阅有调用权限。</p></div><div className="file-preview"><div><span>测试目标</span><code>{preview.baseUrl}</code></div><div><span>模型</span><code>{preview.model}</code></div></div>
    {report ? <AcceptanceResult report={report} /> : <><ul className="change-list"><li><CheckCircle2 size={17} /><span>最多 {preview.maxRequests} 次网关请求，每次申请最多 {preview.maxOutputTokens} 个输出 Token；失败即停，不自动重试。</span></li><li><CheckCircle2 size={17} /><span>只发送固定文本和虚构工具结果，不读项目文件、不执行终端或真实工具。</span></li><li><CircleHelp size={17} /><span>输出参数和平台限额不是上游费用的绝对硬上限；网关内部重试由服务端控制。停止后，已发出的请求仍可能计费。</span></li></ul><label className="acceptance-consent"><input type="checkbox" checked={confirmed} disabled={running} onChange={(event) => setConfirmed(event.target.checked)} />我已确认测试目标，允许上述请求消耗额度。</label></>}
    <div className="modal-footer"><button className="button secondary" disabled={running} onClick={onClose}>关闭</button>{running ? <button className="button dark" onClick={onStop}><LoaderCircle className="spin" size={16} />停止验收</button> : !report && <button className="button primary" disabled={!confirmed || Date.parse(preview.expiresAt) < Date.now()} onClick={onStart}>确认并开始验收</button>}</div>
  </>;
}
