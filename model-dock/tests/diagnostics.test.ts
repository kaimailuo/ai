import { afterEach, describe, expect, it } from 'vitest';
import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from './fixtures';
import { environmentConflicts } from '../src/main/diagnostics';
import { ToolService } from '../src/main/tools';

const roots: string[] = [];
async function setup() { const result = await fixture(); roots.push(result.root); const home = join(result.root, 'shell-home'); await mkdir(home, { recursive: true }); return { ...result, home, settings: (await result.store.read()).settings }; }
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('只读运行诊断', () => {
  it('检测适用工具的进程与 Shell 赋值，不回传任何变量值', async () => {
    const { home, settings } = await setup(); await writeFile(join(home, '.zshrc'), '# export OPENAI_API_KEY=ignored\nexport OPENAI_API_KEY="shell-fixture-secret"\nif false; then export OPENAI_BASE_URL="https://hidden.example.com"; fi\nexport OTHER_TOKEN="unrelated"\n');
    const result = await environmentConflicts('codex', { OPENAI_API_KEY: 'process-fixture-secret', ANTHROPIC_API_KEY: 'not-applicable' }, home, settings);
    expect(result.conflicts.map((item) => item.name)).toEqual(['OPENAI_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL']); expect(result.conflicts[1]?.line).toBe(2); expect(JSON.stringify(result)).not.toMatch(/fixture-secret|hidden\.example|unrelated|not-applicable/);
  });
  it('匹配所选配置目录不警告，未知目录提示仅外部启动可能不同', async () => {
    const { home, settings } = await setup(); expect((await environmentConflicts('codex', { CODEX_HOME: settings.codexHome }, home, settings)).conflicts).toHaveLength(0);
    expect((await environmentConflicts('codex', { CODEX_HOME: '/different' }, home, settings)).conflicts[0]?.detail).toContain('外部启动');
  });
  it('Shell 文件不可读时不执行、跟随链接或使诊断失败', async () => {
    const { home, root, settings } = await setup(); const external = join(root, 'external'); await writeFile(external, 'export OPENAI_API_KEY=hidden'); await symlink(external, join(home, '.zshrc'));
    const result = await environmentConflicts('codex', {}, home, settings); expect(result.conflicts).toHaveLength(0); expect(result.warnings.join(' ')).toContain('.zshrc');
  });
  it('显示独立安装与外部安装、实际路径及当前选择，不执行其他候选', async () => {
    const { store, root, home } = await setup(); const own = join(store.root, 'tools', 'codex', 'node_modules', '.bin'); const external = join(root, 'external-bin'); await mkdir(own, { recursive: true }); await mkdir(external);
    await writeFile(join(own, 'codex'), '#!/bin/sh\necho "codex-fixture 1.2.3"\n'); await chmod(join(own, 'codex'), 0o755); await writeFile(join(external, 'codex'), '#!/bin/sh\nexit 99\n'); await chmod(join(external, 'codex'), 0o755);
    const result = await new ToolService(store, { home, environment: { PATH: external, OPENAI_API_KEY: 'diagnostic-secret' } }).diagnose('codex');
    expect(result.verification.ok).toBe(true); expect(result.candidates).toHaveLength(2); expect(result.candidates[0]?.selected).toBe(true); expect(result.candidates[0]?.managed).toBe(true); expect(result.warnings.join(' ')).toContain('多处 CLI'); expect(JSON.stringify(result)).not.toContain('diagnostic-secret');
  });
});
