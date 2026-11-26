import { execFile, spawn } from 'node:child_process';
import { access, lstat, mkdir, readdir, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { delimiter, dirname, join, sep } from 'node:path';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import { parse } from 'smol-toml';
import type { CliToolId, ExecutableCandidate, InstallJob, ToolDiagnostics, ToolId, ToolStatus, ToolVerification } from '../shared/types';
import { toolLabels } from '../shared/tool-info';
import { readText } from './core/files';
import { Store } from './core/store';
import { objectValue } from './core/json';
import { desktopRoute } from './core/desktop';
import { environmentConflicts } from './diagnostics';

const exec = promisify(execFile);
const packages: Record<CliToolId, string> = { codex: '@openai/codex', claude: '@anthropic-ai/claude-code' };
interface Options { home?: string; environment?: NodeJS.ProcessEnv; installCommand?: string; installTimeoutMs?: number; launchTerminal?: (command: string, environment: NodeJS.ProcessEnv) => Promise<void> }
export class ToolService {
  readonly jobs = new Map<ToolId, InstallJob>();
  private readonly installing = new Set<CliToolId>();
  constructor(private readonly store: Store, private readonly options: Options = {}) {}
  private async environment(): Promise<NodeJS.ProcessEnv> {
    const base = this.options.environment ?? process.env; const home = this.options.home ?? homedir();
    const extras = [join(this.store.root, 'tools', 'codex', 'node_modules', '.bin'), join(this.store.root, 'tools', 'claude', 'node_modules', '.bin'), join(this.store.root, 'tools', 'node_modules', '.bin'), base.NVM_BIN ?? '', '/opt/homebrew/bin', '/usr/local/bin', join(home, '.local', 'bin')];
    const nvm = join(home, '.nvm', 'versions', 'node');
    try { const versions = (await readdir(nvm)).filter((version) => /^v\d+\.\d+\.\d+$/.test(version)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })); for (const version of versions) extras.push(join(nvm, version, 'bin')); } catch { /* 无 NVM 时使用已知安装位置。 */ }
    const environment: NodeJS.ProcessEnv = { ...base, PATH: [...new Set([...extras, base.PATH ?? ''].filter(Boolean))].join(delimiter) };
    delete environment.ELECTRON_RUN_AS_NODE;
    const settings = (await this.store.read()).settings;
    environment.CODEX_HOME = settings.codexHome;
    environment.CLAUDE_CONFIG_DIR = settings.claudeHome;
    if (this.options.home) environment.HOME = this.options.home;
    return environment;
  }
  private async locate(name: string, environment: NodeJS.ProcessEnv): Promise<string | null> {
    return (await this.candidates(name, environment))[0]?.path ?? null;
  }
  private async candidates(name: string, environment: NodeJS.ProcessEnv): Promise<ExecutableCandidate[]> {
    const paths = [...new Set((environment.PATH ?? '').split(delimiter).filter(Boolean).flatMap((path) => process.platform === 'win32' ? [join(path, `${name}.cmd`), join(path, `${name}.exe`)] : [join(path, name)]))];
    const found: ExecutableCandidate[] = [];
    for (const path of paths) try {
      await access(path, process.platform === 'win32' ? constants.F_OK : constants.X_OK); if (!(await stat(path)).isFile()) continue;
      const target = await realpath(path); found.push({ path, realPath: target, selected: !found.length, managed: path.startsWith(join(this.store.root, 'tools') + sep) });
    } catch { /* 只展示实际可访问的程序，不执行其他候选路径。 */ }
    return found;
  }
  async diagnose(tool: ToolId): Promise<ToolDiagnostics> {
    const verification = await this.verify(tool); const data = await this.store.read();
    const candidates = tool === 'claudeDesktop' ? verification.executable ? [{ path: verification.executable, realPath: verification.executable, selected: true, managed: false }] : [] : await this.candidates(tool, await this.environment());
    const diagnostics = await environmentConflicts(tool, this.options.environment ?? process.env, this.options.home ?? homedir(), data.settings);
    if (new Set(candidates.map((candidate) => candidate.realPath)).size > 1) diagnostics.warnings.unshift('发现多处 CLI 安装；ModelDock 使用标记为“当前选择”的路径，外部终端可能使用另一版本');
    if (tool === 'claudeDesktop') diagnostics.warnings.push('这里只检查桌面程序位置；设备管理策略和网关采纳情况需要在 Claude Desktop 中核对');
    return { tool, verification, candidates, ...diagnostics };
  }
  async executable(tool: ToolId): Promise<string | null> {
    if (tool !== 'claudeDesktop') return this.locate(tool, await this.environment());
    const path = (await this.store.read()).settings.claudeDesktopAppPath;
    if (!path) return null;
    try { const stat = await lstat(path); if (process.platform === 'darwin' ? stat.isDirectory() && path.endsWith('.app') : stat.isFile()) return path; } catch { /* 未安装或路径不可访问。 */ }
    return null;
  }
  async verify(tool: ToolId): Promise<ToolVerification> {
    const executable = await this.executable(tool);
    if (!executable) return { tool, ok: false, detail: '未找到程序，请先安装或设置程序位置', executable: null, version: null };
    if (tool === 'claudeDesktop') {
      try {
        const version = process.platform === 'darwin' ? (await exec('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', join(executable, 'Contents', 'Info.plist')], { timeout: 5000 })).stdout.trim() : null;
        return { tool, ok: true, detail: '已找到桌面程序；网关配置是否被采纳需在 Claude 内核对', executable, version };
      } catch { return { tool, ok: false, detail: '应用包元数据无法读取，请检查 Claude 程序位置', executable, version: null }; }
    }
    try {
      const version = (await exec(executable, ['--version'], { env: await this.environment(), timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true, shell: process.platform === 'win32' })).stdout.trim().slice(0, 160);
      if (!version || !/\d+\.\d+/.test(version)) throw new Error('版本无效');
      return { tool, ok: true, detail: 'CLI 可执行并返回版本；此检查不调用模型', executable, version };
    } catch (error) {
      const stderr = error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : '';
      const detail = tool === 'codex' && stderr.includes('Missing optional dependency') ? 'Codex 平台原生依赖未下载完整，请检查 npm 网络连接后重新安装' : 'CLI 启动检查失败，请检查 Node.js、程序权限或重新安装';
      return { tool, ok: false, detail, executable, version: null };
    }
  }
  async statuses(): Promise<ToolStatus[]> {
    const data = await this.store.read();
    return Promise.all((['codex', 'claude', 'claudeDesktop'] as const).map(async (id) => {
      const verification = await this.verify(id);
      const configPath = id === 'claudeDesktop' ? join(data.settings.claudeDesktopHome, 'configLibrary', '_meta.json') : join(id === 'codex' ? data.settings.codexHome : data.settings.claudeHome, id === 'codex' ? 'config.toml' : 'settings.json');
      let currentProvider: string | null = null; let model: string | null = null; let configError: string | null = null;
      try {
        if (id === 'claudeDesktop') { const route = await desktopRoute(data.settings); currentProvider = route.provider; model = route.model; }
        else {
          const content = await readText(configPath);
          if (content && id === 'codex') {
            const config = parse(content); currentProvider = typeof config.model_provider === 'string' ? config.model_provider : '官方 / 默认'; model = typeof config.model === 'string' ? config.model : null;
            const own = data.providers.find((provider) => `modeldock_${provider.id.replaceAll('-', '')}` === currentProvider); if (own) currentProvider = own.name;
          } else if (content) {
            const config = objectValue(JSON.parse(content), 'Claude settings'); const env = config.env === undefined ? {} : objectValue(config.env, 'Claude env');
            const base = typeof env.ANTHROPIC_BASE_URL === 'string' ? env.ANTHROPIC_BASE_URL : null;
            currentProvider = data.providers.find((provider) => provider.baseUrl.replace(/\/v1$/, '') === base)?.name ?? (base ? '外部服务商' : '官方 / 默认'); model = typeof config.model === 'string' ? config.model : typeof env.ANTHROPIC_MODEL === 'string' ? env.ANTHROPIC_MODEL : null;
          }
        }
      } catch { configError = '配置无法解析，请检查文件后再切换'; }
      return { id, name: toolLabels[id], installed: Boolean(verification.executable), runnable: verification.ok, verificationDetail: verification.detail, executable: verification.executable, version: verification.version, configPath, currentProvider, model, configError };
    }));
  }
  async install(tool: CliToolId): Promise<void> {
    if (this.installing.has(tool)) throw new Error('该工具正在安装');
    this.installing.add(tool);
    try {
      const environment = await this.environment();
      const npm = this.options.installCommand ?? await this.locate('npm', environment);
      if (!npm) throw new Error('未找到 npm，请安装 Node.js 或检查程序路径');
      const root = join(this.store.root, 'tools', tool); const cache = join(this.store.root, 'npm-cache');
      await mkdir(root, { recursive: true, mode: 0o700 }); await mkdir(cache, { recursive: true, mode: 0o700 });
      this.jobs.set(tool, { tool, status: 'running', detail: '正在下载并安装到该工具的独立目录…' });
      const child = spawn(npm, ['install', '--prefix', root, '--cache', cache, '--include=optional', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org', packages[tool]], { env: environment, windowsHide: true, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; const update = (chunk: Buffer): void => {
        output = (output + chunk.toString()).slice(-3000); const last = output.trim().split('\n').at(-1);
        if (last) this.jobs.set(tool, { tool, status: 'running', detail: last.replace(/(?:sk-|Bearer\s+)[\w.-]+/g, '[REDACTED]').slice(0, 250) });
      };
      child.stdout.on('data', update); child.stderr.on('data', update);
      const timeout = setTimeout(() => { child.kill(); this.installing.delete(tool); this.jobs.set(tool, { tool, status: 'failed', detail: '安装超时，请检查网络后重试' }); }, this.options.installTimeoutMs ?? 5 * 60_000);
      child.on('error', () => { clearTimeout(timeout); this.installing.delete(tool); this.jobs.set(tool, { tool, status: 'failed', detail: '无法启动 npm，请检查 Node.js' }); });
      child.on('close', (code) => {
        clearTimeout(timeout);
        if (this.jobs.get(tool)?.status !== 'running') return;
        if (code !== 0) { this.installing.delete(tool); this.jobs.set(tool, { tool, status: 'failed', detail: '安装失败，原有工具目录保留，请检查网络后重试' }); return; }
        this.jobs.set(tool, { tool, status: 'running', detail: '下载完成，正在检查 CLI 版本…' });
        void this.verify(tool).then((result) => { const own = result.ok && result.executable?.startsWith(root + sep); this.jobs.set(tool, { tool, status: own ? 'done' : 'failed', detail: own ? `安装与启动检查完成 · ${result.version}` : result.ok ? '安装器未生成独立目录中的程序，请检查后重试' : result.detail }); }).catch(() => { this.jobs.set(tool, { tool, status: 'failed', detail: '安装后检查失败，请重新检测' }); }).finally(() => this.installing.delete(tool));
      });
    } catch (error) { this.installing.delete(tool); throw error; }
  }
  async launch(tool: ToolId): Promise<void> {
    const executable = await this.executable(tool); if (!executable) throw new Error('未检测到工具，请先安装或设置程序位置');
    if (tool === 'claudeDesktop') {
      if (process.platform === 'darwin') await exec('/usr/bin/open', ['-a', executable], { timeout: 10_000 });
      else { const child = spawn(executable, [], { detached: true, stdio: 'ignore' }); await spawned(child); child.unref(); }
      return;
    }
    const data = await this.store.read(); const environment: NodeJS.ProcessEnv = { ...await this.environment(), CODEX_HOME: data.settings.codexHome, CLAUDE_CONFIG_DIR: data.settings.claudeHome };
    const configVariable = tool === 'codex' ? `CODEX_HOME=${shellQuote(data.settings.codexHome)}` : `CLAUDE_CONFIG_DIR=${shellQuote(data.settings.claudeHome)}`;
    const command = `export PATH=${shellQuote(environment.PATH ?? '')}; export ${configVariable}; ${shellQuote(executable)}`;
    if (this.options.launchTerminal) { await this.options.launchTerminal(command, environment); return; }
    if (process.platform === 'darwin') await exec('/usr/bin/osascript', ['-e', 'tell application "Terminal" to activate', '-e', `tell application "Terminal" to do script ${JSON.stringify(command)}`], { timeout: 10_000 });
    else if (process.platform === 'win32') { const child = spawn('cmd.exe', ['/d', '/k', executable], { cwd: dirname(executable), env: environment, detached: true, stdio: 'ignore', windowsHide: false }); await spawned(child); child.unref(); }
    else { const child = spawn('x-terminal-emulator', ['-e', executable], { env: environment, detached: true, stdio: 'ignore' }); await spawned(child); child.unref(); }
  }
}
function spawned(child: ReturnType<typeof spawn>): Promise<void> { return new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', () => reject(new Error('无法打开程序或系统终端，请检查路径'))); }); }
export function shellQuote(value: string): string { return `'${value.replaceAll("'", "'\\''")}'`; }
