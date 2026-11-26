import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge, Result } from '../shared/types';

async function request<T>(name: string, ...args: unknown[]): Promise<T> {
  const result: Result<T> = await ipcRenderer.invoke(`modeldock:${name}`, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
const api: Bridge = {
  state: () => request('state'),
  saveProvider: (input) => request('save-provider', input),
  deleteProvider: (id) => request('delete-provider', id),
  previewSwitch: (tool, id) => request('preview-switch', tool, id),
  applySwitch: (token) => request('apply-switch', token),
  restoreBackup: (id) => request('restore-backup', id),
  saveSettings: (settings) => request('save-settings', settings),
  testConnection: (id, tool) => request('test-connection', id, tool),
  previewAcceptance: (id) => request('preview-acceptance', id),
  runAcceptance: (token) => request('run-acceptance', token),
  cancelAcceptance: () => request('cancel-acceptance'),
  acceptanceReports: () => request('acceptance-reports'),
  installTool: (tool) => request('install-tool', tool),
  launchTool: (tool) => request('launch-tool', tool),
  verifyTool: (tool) => request('verify-tool', tool),
  diagnoseTool: (tool) => request('diagnose-tool', tool),
  captureOfficialAccount: (name) => request('capture-official-account', name),
  syncOfficialAccount: () => request('sync-official-account'),
  renameOfficialAccount: (id, name) => request('rename-official-account', id, name),
  deleteOfficialAccount: (id) => request('delete-official-account', id),
  previewOfficialSwitch: (id) => request('preview-official-switch', id),
  recoverConfig: () => request('recover-config'),
  importSkill: (tool) => request('import-skill', tool),
  uninstallSkill: (id) => request('uninstall-skill', id),
  openPath: (path) => request('open-path', path),
  chooseDirectory: () => request('choose-directory'),
  chooseApplication: () => request('choose-application'),
};
contextBridge.exposeInMainWorld('modelDock', Object.freeze(api));
