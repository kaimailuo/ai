import { useEffect, useState, type ReactNode } from 'react';
import { Check, FolderOpen, ShieldCheck } from 'lucide-react';
import type { Settings } from '../../shared/types';
import { bridge } from './bridge';

const rows: { key: keyof Settings; label: string; detail: string }[] = [
  { key: 'codexHome', label: 'Codex 数据目录', detail: '包含 config.toml 与 auth.json；默认 ~/.codex' },
  { key: 'claudeHome', label: 'Claude Code 配置目录', detail: '包含 settings.json；默认 ~/.claude' },
  { key: 'claudeDesktopHome', label: 'Claude Desktop 第三方配置目录', detail: 'Claude-3p 目录，包含 configLibrary，不要选择其 configLibrary 子目录' },
  { key: 'claudeDesktopOfficialHome', label: 'Claude Desktop 官方配置目录', detail: 'Claude 目录；接入时保留 MCP 等其他配置，只更新 deploymentMode' },
  { key: 'claudeDesktopAppPath', label: 'Claude Desktop 程序位置', detail: 'macOS 选择 Claude.app；Windows / Linux 选择程序文件' },
];
export function SettingsPage({ settings, busy, save, notify }: { settings: Settings; busy: boolean; save(value: Settings): Promise<void>; notify(message: string): void }): ReactNode {
  const [value, setValue] = useState(settings); useEffect(() => setValue(settings), [settings]);
  const select = async (key: keyof Settings): Promise<void> => { try { const path = key === 'claudeDesktopAppPath' ? await bridge.chooseApplication() : await bridge.chooseDirectory(); if (path) setValue((current) => ({ ...current, [key]: path })); } catch (error) { notify(error instanceof Error ? error.message : '无法选择位置'); } };
  return <section className="panel settings-panel"><div className="section-heading"><div className="section-icon"><FolderOpen size={19} /></div><div><h3>本地配置与程序位置</h3><p>各工具使用独立目录，切换前确认目标位置。</p></div></div><form onSubmit={(event) => { event.preventDefault(); void save(value); }}>{rows.map(({ key, label, detail }) => <label key={key} className="field">{label}<div className="input-action"><input required={key !== 'claudeDesktopAppPath'} value={value[key]} onChange={(event) => setValue({ ...value, [key]: event.target.value })} /><button type="button" className="icon-button" aria-label={`选择${label}`} onClick={() => void select(key)}><FolderOpen size={18} /></button></div><small>{detail}</small></label>)}<div className="settings-note"><ShieldCheck size={18} /><p>切换目录不搬迁历史文件。CLI 启动时会设置对应目录；Desktop 在完全退出后读取所应用的本地 profile。设备管理策略可能优先于本地配置。</p></div><button className="button primary" disabled={busy}>保存目录设置<Check size={16} /></button></form></section>;
}
