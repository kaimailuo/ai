import { join } from 'node:path';
import type { EnvironmentConflict, Settings, ToolId } from '../shared/types';
import { readText } from './core/files';

const variables: Record<ToolId, string[]> = {
  codex: ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_API_BASE', 'CODEX_HOME'],
  claude: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CONFIG_DIR'],
  claudeDesktop: [],
};
const shellFiles = ['.zshenv', '.zprofile', '.zshrc', '.bash_profile', '.bashrc', '.profile'];
export async function environmentConflicts(tool: ToolId, environment: NodeJS.ProcessEnv, home: string, settings: Settings): Promise<{ conflicts: EnvironmentConflict[]; warnings: string[] }> {
  const names = variables[tool]; const conflicts: EnvironmentConflict[] = []; const warnings: string[] = [];
  for (const name of names) {
    if (!environment[name]) continue;
    const expected = name === 'CODEX_HOME' ? settings.codexHome : name === 'CLAUDE_CONFIG_DIR' ? settings.claudeHome : null;
    if (expected && environment[name] === expected) continue;
    conflicts.push({ name, source: 'process', location: null, line: null, detail: expected ? '外部启动时可能使用不同配置目录；ModelDock 启动会显式设置所选目录' : '继承的环境变量可能覆盖认证、地址或模型；变量值不显示' });
  }
  if (process.platform !== 'win32' && names.length) {
    for (const file of shellFiles) {
      const path = join(home, file); let text: string | null;
      try { text = await readText(path, 256 * 1024); } catch { warnings.push(`未读取 ${file}：文件超限、不是普通文件或路径包含链接`); continue; }
      if (!text) continue;
      const seen = new Set<string>();
      for (const [index, line] of text.split(/\r?\n/).entries()) {
        if (/^\s*#/.test(line)) continue;
        for (const match of line.matchAll(/(?:^|[;\s])(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/g)) {
          const name = match[1]!; if (!names.includes(name) || seen.has(name)) continue; seen.add(name);
          conflicts.push({ name, source: 'shell', location: path, line: index + 1, detail: '静态发现赋值，可能在终端启动时生效；未执行 Shell，也未判断条件或变量值' });
        }
      }
    }
  }
  if (process.platform === 'win32') warnings.push('当前仅检查进程继承的环境变量，未扫描 Windows 注册表或终端配置');
  if (names.length) warnings.push('静态诊断不能覆盖 Shell 的 source、动态脚本或终端独有的环境；不会自动删除或修改任何环境变量');
  return { conflicts, warnings };
}
