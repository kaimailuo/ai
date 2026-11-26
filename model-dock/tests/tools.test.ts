import { afterEach, describe, expect, it } from 'vitest';
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fixture } from './fixtures';
import { ToolService, shellQuote } from '../src/main/tools';

const roots: string[] = [];
async function setup() { const result = await fixture(); roots.push(result.root); const home = (await result.store.read()).settings.codexHome; const executable = join(result.store.root, 'tools', 'codex', 'node_modules', '.bin', 'codex'); await mkdir(dirname(executable), { recursive: true }); await writeFile(executable, '#!/bin/sh\necho "codex-fixture 1.2.3"\n'); await chmod(executable, 0o755); return { ...result, home, executable }; }
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
describe('CLI 进程编排', () => {
  it('调用独立目录中的程序进行无计费版本检查', async () => { const { store, executable } = await setup(); const service = new ToolService(store); const result = await service.verify('codex'); expect(result.ok).toBe(true); expect(result.executable).toBe(executable); expect(result.version).toBe('codex-fixture 1.2.3'); });
  it('终端启动携带所选配置目录和安全引号', async () => {
    const { store, home, executable } = await setup(); let command = ''; let environment: NodeJS.ProcessEnv = {}; const service = new ToolService(store, { launchTerminal: async (value, env) => { command = value; environment = env; } }); await service.launch('codex'); expect(command).toContain(shellQuote(executable)); expect(command).toContain(shellQuote(home)); expect(command).toContain(`export PATH=${shellQuote(environment.PATH ?? '')}`); expect(environment.CODEX_HOME).toBe(home); expect(shellQuote("/path/a'b")).toBe("'/path/a'\\''b'");
  });
  it('安装工作使用各自目录与私有缓存，完成后验证 CLI', async () => {
    const { store, root } = await setup(); const npm = join(root, 'fake-npm');
    await writeFile(npm, `#!${process.execPath}\nconst fs=require('fs'),path=require('path'); const args=process.argv.slice(2); const prefix=args[args.indexOf('--prefix')+1]; if(!args.includes('--cache') || !args.includes('--include=optional')) process.exit(9); const bin=path.join(prefix,'node_modules','.bin'); fs.mkdirSync(bin,{recursive:true}); fs.writeFileSync(path.join(bin,'codex'),'#!/bin/sh\\necho "codex-fixture 2.0.0"\\n',{mode:0o755}); console.log('fixture install done');\n`); await chmod(npm, 0o755);
    const service = new ToolService(store, { installCommand: npm, installTimeoutMs: 5000 }); await service.install('codex'); for (let i = 0; i < 100 && service.jobs.get('codex')?.status === 'running'; i++) await new Promise((resolve) => setTimeout(resolve, 30)); expect(service.jobs.get('codex')?.status).toBe('done'); expect(service.jobs.get('codex')?.detail).toContain('2.0.0');
  });
  it('安装失败不会显示成功', async () => {
    const { store, root } = await setup(); const npm = join(root, 'failing-npm'); await writeFile(npm, '#!/bin/sh\nexit 7\n'); await chmod(npm, 0o755); const service = new ToolService(store, { installCommand: npm }); await service.install('codex'); for (let i = 0; i < 50 && service.jobs.get('codex')?.status === 'running'; i++) await new Promise((resolve) => setTimeout(resolve, 20)); expect(service.jobs.get('codex')?.status).toBe('failed');
  });
  it('版本检查使用隔离配置目录，原生依赖缺失给出明确提示', async () => {
    const { store, home, executable } = await setup();
    await writeFile(executable, '#!/bin/sh\nif [ "$CODEX_HOME" != "$EXPECTED_HOME" ]; then exit 8; fi\necho "Missing optional dependency @openai/codex-darwin-x64" >&2\nexit 1\n');
    const service = new ToolService(store, { environment: { ...process.env, EXPECTED_HOME: home } });
    expect((await service.verify('codex')).detail).toContain('原生依赖');
    const status = (await service.statuses()).find((tool) => tool.id === 'codex'); expect(status?.installed).toBe(true); expect(status?.runnable).toBe(false); expect(status?.verificationDetail).toContain('原生依赖');
  });
});
