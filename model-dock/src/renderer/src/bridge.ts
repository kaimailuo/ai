import type { AppState, Bridge, ProviderInput, ToolId } from '../../shared/types';
import { providerSchema, settingsSchema } from '../../shared/validation';
import { modelFor } from '../../shared/tool-info';

let state: AppState = {
  mode: 'preview', version: '0.4.0', encryptionAvailable: false,
  settings: { codexHome: '/示例用户/.codex', claudeHome: '/示例用户/.claude', claudeDesktopHome: '/示例用户/Claude-3p', claudeDesktopOfficialHome: '/示例用户/Claude', claudeDesktopAppPath: '/Applications/Claude.app' },
  providers: [], backups: [], skills: [], installJobs: [],
  official: { accounts: [], currentName: null, storageMode: 'file', message: '官方账号功能需要在桌面应用中使用' }, recoveryRequired: false,
  tools: [
    { id: 'codex', name: 'Codex CLI', installed: false, runnable: false, verificationDetail: '浏览器预览不执行程序检测', version: null, executable: null, configPath: '/示例用户/.codex/config.toml', currentProvider: null, model: null, configError: null },
    { id: 'claude', name: 'Claude Code', installed: false, runnable: false, verificationDetail: '浏览器预览不执行程序检测', version: null, executable: null, configPath: '/示例用户/.claude/settings.json', currentProvider: null, model: null, configError: null },
    { id: 'claudeDesktop', name: 'Claude Desktop', installed: false, runnable: false, verificationDetail: '浏览器预览不执行程序检测', version: null, executable: null, configPath: '/示例用户/Claude-3p/configLibrary/_meta.json', currentProvider: null, model: null, configError: null },
  ],
};
const desktopOnly = async (): Promise<never> => { throw new Error('请在桌面应用中执行此操作。浏览器模式仅提供界面预览'); };
const previews = new Map<string, { tool: ToolId; providerId: string }>();
const preview: Bridge = {
  state: async () => structuredClone(state),
  saveProvider: async (input: ProviderInput) => {
    const value = providerSchema.parse(input);
    const previous = state.providers.find((entry) => entry.id === value.id);
    if (!previous && !value.apiKey) throw new Error('请填写示例 Key');
    const provider = { id: previous?.id ?? crypto.randomUUID(), name: value.name, baseUrl: value.baseUrl, models: value.models, targets: value.targets, anthropicAuth: value.anthropicAuth ?? previous?.anthropicAuth ?? 'bearer', hasKey: Boolean(value.apiKey || previous?.hasKey), keyHint: value.apiKey ? `•••• ${value.apiKey.slice(-4)}` : previous?.keyHint ?? '', updatedAt: new Date().toISOString() };
    state.providers = previous ? state.providers.map((entry) => entry.id === previous.id ? provider : entry) : [...state.providers, provider];
    // 演示模式不保存 Key，只保留非敏感展示字段。
  },
  deleteProvider: async (id) => { state.providers = state.providers.filter((entry) => entry.id !== id); },
  previewSwitch: async (tool, providerId) => {
    const provider = state.providers.find((entry) => entry.id === providerId);
    if (!provider) throw new Error('服务商不存在');
    const token = crypto.randomUUID(); previews.set(token, { tool, providerId });
    return { token, tool, providerName: provider.name, model: modelFor(provider.models, tool), files: [{ path: state.tools.find((entry) => entry.id === tool)?.configPath ?? '', existed: false }], changes: ['这是界面演示，不会写入本机配置', `演示切换到 ${provider.name}`, `模型：${modelFor(provider.models, tool)}`], expiresAt: new Date(Date.now() + 120_000).toISOString() };
  },
  applySwitch: async (token) => {
    const item = previews.get(token); if (!item) throw new Error('预览已过期');
    previews.delete(token);
    const provider = state.providers.find((entry) => entry.id === item.providerId); if (!provider) throw new Error('服务商已删除');
    state = { ...state, tools: state.tools.map((tool) => tool.id === item.tool ? { ...tool, currentProvider: provider.name, model: modelFor(provider.models, item.tool) } : tool) };
  },
  saveSettings: async (settings) => { state.settings = { ...state.settings, ...settingsSchema.parse(settings) }; },
  restoreBackup: desktopOnly,
  testConnection: desktopOnly,
  previewAcceptance: desktopOnly,
  runAcceptance: desktopOnly,
  cancelAcceptance: desktopOnly,
  acceptanceReports: async () => [],
  installTool: desktopOnly,
  launchTool: desktopOnly,
  verifyTool: desktopOnly,
  diagnoseTool: desktopOnly,
  captureOfficialAccount: desktopOnly,
  syncOfficialAccount: desktopOnly,
  renameOfficialAccount: desktopOnly,
  deleteOfficialAccount: desktopOnly,
  previewOfficialSwitch: desktopOnly,
  recoverConfig: desktopOnly,
  importSkill: desktopOnly,
  uninstallSkill: desktopOnly,
  openPath: desktopOnly,
  chooseDirectory: desktopOnly,
  chooseApplication: desktopOnly,
};
export const bridge: Bridge = window.modelDock ?? preview;
