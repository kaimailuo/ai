import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell, type IpcMainInvokeEvent } from 'electron';
import { join, resolve } from 'node:path';
import { readFile, lstat } from 'node:fs/promises';
import { z } from 'zod';
import type { AppState, Result } from '../shared/types';
import { accountNameSchema, cliToolSchema, idSchema, providerSchema, settingsSchema, toolSchema } from '../shared/validation';
import { Store, type Vault } from './core/store';
import { ConfigService } from './core/config';
import { SkillService } from './core/skills';
import { ToolService } from './tools';
import { testConnection } from './connections';
import { AccountService } from './core/accounts';
import { AcceptanceService } from './acceptance';

app.setName('ModelDock');
// 自动化运行显式指向隔离数据目录，不触碰真实用户配置。
if (process.env.MODELDOCK_DATA_DIR) app.setPath('userData', resolve(process.env.MODELDOCK_DATA_DIR));
let window: BrowserWindow | null = null;
const developmentUrl = process.env.ELECTRON_RENDERER_URL;
const indexPath = join(__dirname, '../renderer/index.html');
function trusted(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (!window || event.sender !== window.webContents || !frame || frame !== event.sender.mainFrame) return false;
  return developmentUrl ? new URL(frame.url).origin === new URL(developmentUrl).origin : frame.url.startsWith('file:') && decodeURIComponent(new URL(frame.url).pathname) === indexPath;
}
function handle<T>(channel: string, action: (...args: unknown[]) => Promise<T>): void {
  ipcMain.handle(`modeldock:${channel}`, async (event, ...args: unknown[]): Promise<Result<T>> => {
    try {
      if (!trusted(event)) throw new Error('调用来源无效');
      return { ok: true, value: await action(...args) };
    } catch (error) {
      const message = error instanceof z.ZodError ? error.issues[0]?.message ?? '输入参数无效' : error instanceof Error ? error.message : '操作失败';
      return { ok: false, error: message };
    }
  });
}
function createWindow(): void {
  window = new BrowserWindow({ width: 1240, height: 820, minWidth: 900, minHeight: 640, title: 'ModelDock · AI 接入管家', backgroundColor: '#f7f8fa', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 20 }, webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== window?.webContents.getURL()) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  if (developmentUrl) void window.loadURL(developmentUrl); else void window.loadFile(indexPath);
  window.on('closed', () => { window = null; });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { window?.show(); window?.focus(); });
  void app.whenReady().then(() => {
    const vault: Vault = {
      available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
      seal(value) { if (!this.available()) throw new Error('系统加密服务不可用'); return safeStorage.encryptString(value).toString('base64'); },
      reveal(value) { if (!this.available()) throw new Error('系统加密服务不可用'); try { return safeStorage.decryptString(Buffer.from(value, 'base64')); } catch { throw new Error('无法解密本地凭据，请重新保存 Key'); } },
    };
    const store = new Store(app.getPath('userData'), vault, process.env.MODELDOCK_TEST_HOME);
    const config = new ConfigService(store);
    const skills = new SkillService(store);
    const tools = new ToolService(store, { home: process.env.MODELDOCK_TEST_HOME });
    const accounts = new AccountService(store, config);
    const acceptance = new AcceptanceService(store);
    handle('state', async (): Promise<AppState> => {
      const data = await store.read();
      return { mode: 'desktop', version: app.getVersion(), encryptionAvailable: vault.available(), settings: data.settings, providers: data.providers.map((provider) => store.publicProvider(provider)), tools: await tools.statuses(), backups: data.backups.map(({ payload: _payload, afterDigests: _digests, ...backup }) => backup), skills: await skills.list(), installJobs: [...tools.jobs.values()], official: await accounts.state(), recoveryRequired: Boolean(data.pendingOperation) };
    });
    handle('save-provider', async (input) => { await store.saveProvider(providerSchema.parse(input)); config.invalidate(); });
    handle('delete-provider', async (id) => { const value = idSchema.parse(id); await store.update((data) => { data.providers = data.providers.filter((entry) => entry.id !== value); }); config.invalidate(); });
    handle('preview-switch', async (tool, id) => config.preview(toolSchema.parse(tool), idSchema.parse(id)));
    handle('apply-switch', async (token) => config.apply(idSchema.parse(token)));
    handle('restore-backup', async (id) => config.restore(idSchema.parse(id)));
    handle('save-settings', async (settings) => { await store.saveSettings(settingsSchema.parse(settings)); config.invalidate(); });
    handle('test-connection', async (id, tool) => testConnection(store, idSchema.parse(id), toolSchema.parse(tool)));
    handle('preview-acceptance', async (id) => acceptance.preview(idSchema.parse(id)));
    handle('run-acceptance', async (token) => acceptance.run(idSchema.parse(token)));
    handle('cancel-acceptance', async () => acceptance.cancel());
    handle('acceptance-reports', async () => acceptance.list());
    handle('install-tool', async (tool) => { const value = toolSchema.parse(tool); if (value === 'claudeDesktop') await shell.openExternal('https://claude.com/download'); else await tools.install(value); });
    handle('launch-tool', async (tool) => tools.launch(toolSchema.parse(tool)));
    handle('verify-tool', async (tool) => tools.verify(toolSchema.parse(tool)));
    handle('diagnose-tool', async (tool) => tools.diagnose(toolSchema.parse(tool)));
    handle('capture-official-account', async (name) => accounts.capture(accountNameSchema.parse(name)));
    handle('sync-official-account', async () => accounts.syncCurrent());
    handle('rename-official-account', async (id, name) => accounts.rename(idSchema.parse(id), accountNameSchema.parse(name)));
    handle('delete-official-account', async (id) => accounts.remove(idSchema.parse(id)));
    handle('preview-official-switch', async (id) => accounts.preview(idSchema.parse(id)));
    handle('recover-config', async () => config.recover());
    handle('import-skill', async (tool) => {
      const target = cliToolSchema.parse(tool);
      const result = await dialog.showOpenDialog(window!, { title: '导入 Skill ZIP', filters: [{ name: '技能包', extensions: ['zip'] }], properties: ['openFile'] });
      const path = result.filePaths[0];
      if (result.canceled || !path) return { cancelled: true };
      if ((await lstat(path)).size > 20 * 1024 * 1024) throw new Error('ZIP 不能超过 20 MB');
      const name = await skills.install(await readFile(path), target);
      return { cancelled: false, name };
    });
    handle('uninstall-skill', async (id) => skills.uninstall(idSchema.parse(id)));
    handle('open-path', async (input) => {
      const path = resolve(z.string().max(4096).parse(input));
      const data = await store.read();
      const allowed = [store.root, data.settings.codexHome, data.settings.claudeHome, data.settings.claudeDesktopHome, data.settings.claudeDesktopOfficialHome, join(data.settings.codexHome, 'config.toml'), join(data.settings.claudeHome, 'settings.json'), join(data.settings.claudeDesktopHome, 'configLibrary', '_meta.json'), ...data.skills.map((entry) => entry.path)];
      if (!allowed.some((entry) => resolve(entry) === path)) throw new Error('只能打开已登记的本地目录或配置');
      const error = await shell.openPath(path); if (error) throw new Error('目录或文件不存在，请先创建配置');
    });
    handle('choose-directory', async () => { const result = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'] }); return result.canceled ? null : result.filePaths[0] ?? null; });
    handle('choose-application', async () => { const result = await dialog.showOpenDialog(window!, { title: '选择 Claude Desktop 程序', properties: ['openFile'], filters: process.platform === 'darwin' ? [{ name: 'macOS 应用', extensions: ['app'] }] : process.platform === 'win32' ? [{ name: 'Windows 程序', extensions: ['exe'] }] : undefined }); return result.canceled ? null : result.filePaths[0] ?? null; });
    createWindow();
    app.on('activate', () => { if (!window) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
