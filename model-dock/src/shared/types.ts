export type CliToolId = 'codex' | 'claude';
export type ToolId = CliToolId | 'claudeDesktop';
export type ProviderModels = Record<CliToolId, string> & { claudeDesktop?: string };
export type PageId = 'overview' | 'providers' | 'tools' | 'accounts' | 'skills' | 'backups' | 'settings';

export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  models: ProviderModels;
  targets: ToolId[];
  anthropicAuth?: 'bearer' | 'x-api-key';
  hasKey: boolean;
  keyHint: string;
  updatedAt: string;
}
export interface ProviderInput {
  id?: string;
  name: string;
  baseUrl: string;
  models: ProviderModels;
  targets: ToolId[];
  anthropicAuth?: 'bearer' | 'x-api-key';
  apiKey?: string;
}
export interface Settings { codexHome: string; claudeHome: string; claudeDesktopHome: string; claudeDesktopOfficialHome: string; claudeDesktopAppPath: string }
export type SettingsInput = Pick<Settings, 'codexHome' | 'claudeHome'> & Partial<Pick<Settings, 'claudeDesktopHome' | 'claudeDesktopOfficialHome' | 'claudeDesktopAppPath'>>;
export interface ToolStatus {
  id: ToolId;
  name: string;
  installed: boolean;
  runnable: boolean;
  verificationDetail: string;
  version: string | null;
  executable: string | null;
  configPath: string;
  currentProvider: string | null;
  model: string | null;
  configError: string | null;
}
export interface Backup {
  id: string;
  tool: ToolId;
  providerName: string;
  createdAt: string;
  restored: boolean;
  paths: string[];
}
export interface Skill {
  id: string;
  name: string;
  description: string;
  target: CliToolId;
  path: string;
  installedAt: string;
  modified: boolean;
}
export interface InstallJob { tool: ToolId; status: 'running' | 'done' | 'failed'; detail: string }
export interface OfficialAccount {
  id: string;
  name: string;
  email: string;
  accountHint: string;
  plan: string;
  model: string | null;
  expiresAt: string | null;
  capturedAt: string;
  syncedAt?: string;
  current: boolean;
}
export interface OfficialAccountState { accounts: OfficialAccount[]; currentName: string | null; storageMode: string; message: string | null }
export interface ToolVerification { tool: ToolId; ok: boolean; detail: string; executable: string | null; version: string | null }
export interface EnvironmentConflict { name: string; source: 'process' | 'shell'; location: string | null; line: number | null; detail: string }
export interface ExecutableCandidate { path: string; realPath: string; selected: boolean; managed: boolean }
export interface ToolDiagnostics { tool: ToolId; verification: ToolVerification; candidates: ExecutableCandidate[]; conflicts: EnvironmentConflict[]; warnings: string[] }
export interface AppState {
  mode: 'desktop' | 'preview';
  version: string;
  encryptionAvailable: boolean;
  providers: Provider[];
  settings: Settings;
  tools: ToolStatus[];
  backups: Backup[];
  skills: Skill[];
  installJobs: InstallJob[];
  official: OfficialAccountState;
  recoveryRequired: boolean;
}
export interface SwitchPreview {
  token: string;
  tool: ToolId;
  providerName: string;
  model: string;
  files: { path: string; existed: boolean }[];
  changes: string[];
  expiresAt: string;
}
export interface ConnectionResult { ok: boolean; detail: string; latencyMs: number; models: string[] }
export type AcceptanceStepId = 'response' | 'stream' | 'toolCall' | 'toolResult';
export interface AcceptanceStep { id: AcceptanceStepId; status: 'passed' | 'failed' | 'skipped'; detail: string; latencyMs: number; httpStatus: number | null; inputTokens: number | null; outputTokens: number | null }
export interface AcceptancePreview { token: string; providerName: string; model: string; baseUrl: string; expiresAt: string; maxRequests: number; maxOutputTokens: number }
export interface AcceptanceReport { id: string; providerId: string; providerName: string; providerRevision: string; model: string; startedAt: string; finishedAt: string; status: 'passed' | 'failed' | 'cancelled'; requests: number; steps: AcceptanceStep[] }
export interface SkillImportResult { cancelled: boolean; name?: string }
export interface Bridge {
  state(): Promise<AppState>;
  saveProvider(input: ProviderInput): Promise<void>;
  deleteProvider(id: string): Promise<void>;
  previewSwitch(tool: ToolId, providerId: string): Promise<SwitchPreview>;
  applySwitch(token: string): Promise<void>;
  restoreBackup(id: string): Promise<void>;
  saveSettings(settings: Settings): Promise<void>;
  testConnection(id: string, tool: ToolId): Promise<ConnectionResult>;
  previewAcceptance(id: string): Promise<AcceptancePreview>;
  runAcceptance(token: string): Promise<AcceptanceReport>;
  cancelAcceptance(): Promise<void>;
  acceptanceReports(): Promise<AcceptanceReport[]>;
  installTool(tool: ToolId): Promise<void>;
  launchTool(tool: ToolId): Promise<void>;
  verifyTool(tool: ToolId): Promise<ToolVerification>;
  diagnoseTool(tool: ToolId): Promise<ToolDiagnostics>;
  captureOfficialAccount(name: string): Promise<void>;
  syncOfficialAccount(): Promise<boolean>;
  renameOfficialAccount(id: string, name: string): Promise<void>;
  deleteOfficialAccount(id: string): Promise<void>;
  previewOfficialSwitch(id: string): Promise<SwitchPreview>;
  recoverConfig(): Promise<void>;
  importSkill(tool: CliToolId): Promise<SkillImportResult>;
  uninstallSkill(id: string): Promise<void>;
  openPath(path: string): Promise<void>;
  chooseDirectory(): Promise<string | null>;
  chooseApplication(): Promise<string | null>;
}
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
