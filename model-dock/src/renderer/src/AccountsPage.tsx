import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check, CircleHelp, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import type { OfficialAccountState } from '../../shared/types';

interface Props {
  state: OfficialAccountState;
  busy: boolean;
  blocked: boolean;
  capture(name: string): Promise<boolean>;
  sync(): Promise<boolean>;
  rename(id: string, name: string): Promise<boolean>;
  preview(id: string): Promise<void>;
  remove(id: string): void;
}
export function AccountsPage({ state, busy, blocked, capture, sync, rename, preview, remove }: Props): ReactNode {
  const [name, setName] = useState(''); const [editing, setEditing] = useState<string | null>(null); const [editName, setEditName] = useState('');
  const submit = async (event: FormEvent): Promise<void> => { event.preventDefault(); if (await capture(name)) setName(''); };
  return <>
    <div className="info-bar"><ShieldCheck size={17} /><p>通过 Codex CLI 完成 ChatGPT 登录后，保存所选 Codex 目录里的 auth.json 快照。快照与切换备份加密保存；认证令牌不会显示在界面中。当前支持 file 存储模式。</p></div>
    {state.message && <div className="info-bar"><CircleHelp size={17} /><p>{state.message}</p></div>}
    <section className="panel account-capture"><div><h3>保存当前官方登录</h3><p>{state.currentName ? `当前文件身份：${state.currentName}` : '从偏好设置选定的 Codex 数据目录读取登录文件'}</p></div><form onSubmit={(event) => void submit(event)}><input aria-label="官方账号备注" placeholder="例如：工作账号" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required /><button className="button primary" disabled={busy || blocked || state.storageMode !== 'file'}><Plus size={15} />保存快照</button></form></section>
    <div className="section-title"><div><h2>已保存账号<span className="title-count">{state.accounts.length}</span></h2><p>切换前同步同一已保存身份的磁盘凭据，再备份配置与认证。</p></div><button className="button secondary" disabled={busy || blocked || state.storageMode !== 'file'} onClick={() => void sync()}><RefreshCw size={15} />同步当前凭据</button></div>
    {state.accounts.length ? <div className="account-grid">{state.accounts.map((account) => <article className="panel account-card" key={account.id}>
      <div className="provider-top"><div className="provider-symbol tone-0"><UserRound size={22} /></div><span className={`badge ${account.current ? 'green' : 'neutral'}`}>{account.current ? '当前文件身份' : account.expiresAt && Date.parse(account.expiresAt) < Date.now() ? '令牌待续期' : '已保存快照'}</span></div>
      {editing === account.id ? <form className="account-rename" onSubmit={(event) => { event.preventDefault(); void rename(account.id, editName).then((saved) => { if (saved) setEditing(null); }); }}><input aria-label="新账号备注" value={editName} onChange={(event) => setEditName(event.target.value)} required maxLength={80} /><button className="icon-button" aria-label="保存新备注" disabled={busy}><Check size={17} /></button><button type="button" className="text-button" onClick={() => setEditing(null)}>取消</button></form> : <h3>{account.name}<button className="icon-button" aria-label={`重命名 ${account.name}`} onClick={() => { setEditing(account.id); setEditName(account.name); }}><Pencil size={14} /></button></h3>}
      <p className="provider-url">{account.email}</p><div className="account-details"><span>套餐信息</span><strong>{account.plan}</strong><span>账号标识</span><code>{account.accountHint}</code><span>保存时间</span><strong>{new Date(account.capturedAt).toLocaleString('zh-CN')}</strong>{account.syncedAt && <><span>磁盘同步</span><strong>{new Date(account.syncedAt).toLocaleString('zh-CN')}</strong></>}</div>
      <div className="provider-actions"><button className="button dark" disabled={busy || blocked || state.storageMode !== 'file'} onClick={() => void preview(account.id)}>切换账号<ArrowRight size={15} /></button><button className="icon-button danger-hover" aria-label={`删除账号 ${account.name}`} disabled={busy} onClick={() => remove(account.id)}><Trash2 size={17} /></button></div>
    </article>)}</div> : <div className="empty"><div className="empty-icon"><UserRound size={26} /></div><h3>还没有保存官方账号</h3><p>先完成官方登录，然后填写备注并保存。这里管理的是本地认证快照，不会代替官方登录或注册。</p></div>}
  </>;
}
