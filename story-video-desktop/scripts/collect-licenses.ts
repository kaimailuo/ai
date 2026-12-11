import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

const entrySchema = z.object({ version: z.string().optional(), license: z.string().optional(), dev: z.boolean().optional(), optional: z.boolean().optional(), integrity: z.string().optional() }).passthrough();
async function main() {
const root = path.resolve('.');
const destination = path.resolve(process.argv[2] ?? 'docs/release-materials/20261203');
if (destination === root || !destination.startsWith(`${root}${path.sep}`) || destination.includes(`${path.sep}node_modules${path.sep}`)) throw new Error('输出必须是项目内新的独立目录。');
const lock = z.object({ lockfileVersion: z.number(), packages: z.record(entrySchema) }).parse(JSON.parse(await readFile('package-lock.json', 'utf8')));
await mkdir(destination, { recursive: false });
const digest = async (file: string) => { const hash = createHash('sha256'); for await (const bytes of createReadStream(file)) hash.update(bytes); return hash.digest('hex'); };
const hashText = (text: string) => createHash('sha256').update(text).digest('hex');
const notices: { source: string; file: string; sha256: string }[] = [];
async function notice(source: string) {
  const data = await readFile(source); const sha256 = createHash('sha256').update(data).digest('hex');
  const name = `${hashText(source).slice(0, 16)}-${path.basename(source)}`;
  await writeFile(path.join(destination, name), data, { flag: 'wx' });
  notices.push({ source, file: name, sha256 });
}
const packages: { location: string; name: string; version?: string; license?: string; integrity?: string; installed: boolean; matchesLock?: boolean; noticeCount: number }[] = [];
for (const [location, entry] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
  if (!location || (entry.dev && location !== 'node_modules/electron')) continue;
  if (!/^node_modules\/(?:[^/]+\/)*(?:@[^/]+\/)?[^/]+$/.test(location) || location.split('/').includes('..')) throw new Error('无效锁文件路径。');
  let installed;
  try { installed = z.object({ name: z.string(), version: z.string(), license: z.string().optional() }).parse(JSON.parse(await readFile(`${location}/package.json`, 'utf8'))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const before = notices.length;
  if (installed) for (const name of await readdir(location)) {
    if (/^(license|licence|copying|notice)([.\-_]|$)/i.test(name) && (await stat(path.join(location, name))).isFile()) await notice(path.join(location, name));
  }
  packages.push({ location, name: installed?.name ?? location.split('node_modules/').at(-1)!, version: entry.version, license: entry.license ?? installed?.license, integrity: entry.integrity, installed: Boolean(installed), ...(installed ? { matchesLock: installed.version === entry.version } : {}), noticeCount: notices.length - before });
}
for (const file of ['node_modules/electron/dist/LICENSE', 'node_modules/electron/dist/LICENSES.chromium.html', 'node_modules/ffmpeg-static/ffmpeg.LICENSE', 'node_modules/ffmpeg-static/ffmpeg.README', 'node_modules/@img/sharp-libvips-darwin-x64/README.md', 'node_modules/@img/sharp-libvips-darwin-x64/versions.json']) await notice(file);
const binaries = [];
for (const file of ['node_modules/ffmpeg-static/ffmpeg', 'node_modules/@img/sharp-darwin-x64/lib/sharp-darwin-x64.node', 'node_modules/@img/sharp-libvips-darwin-x64/lib/libvips-cpp.8.17.3.dylib', 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron']) binaries.push({ file, bytes: (await stat(file)).size, sha256: await digest(file) });
const ffmpeg = await promisify(execFile)('node_modules/ffmpeg-static/ffmpeg', ['-version'], { timeout: 10000, maxBuffer: 1_000_000 });
await writeFile(path.join(destination, 'ffmpeg-version.txt'), ffmpeg.stdout + ffmpeg.stderr, { flag: 'wx' });
const metadata = JSON.parse(await readFile('node_modules/ffmpeg-static/ffmpeg.README', 'utf8')) as { version?: string };
const observedVersion = (ffmpeg.stdout + ffmpeg.stderr).match(/ffmpeg version (\S+)/)?.[1];
const inventory = { format: 'yingxu-third-party-inventory', version: 1, createdAt: new Date().toISOString(), platform: process.platform, arch: process.arch, lockSha256: await digest('package-lock.json'), packages, notices, binaries, ffmpeg: { observedVersion, adjacentMetadataVersion: metadata.version, metadataMatchesBinary: Boolean(observedVersion && metadata.version && observedVersion.startsWith(`${metadata.version}-`)) }, limitations: ['本机已安装依赖与锁文件范围，未审计最终 DMG。', '未安装的可选平台包只登记锁文件，不视为当前分发内容。', '未获取或验证精确对应源码、构建脚本、修改说明、重链接材料或书面源码要约。', '不把软件包许可证声明等同于原生依赖全部许可证；保留 Electron Chromium 与 libvips 清单。', '不读取环境变量、缓存、模型配置或凭据；下载来源记录不证明本机二进制实际下载来源。'] };
await writeFile(path.join(destination, 'inventory.json'), JSON.stringify(inventory, null, 2), { flag: 'wx' });
const lines = ['# 第三方依赖与二进制材料', '', `生成时间：${inventory.createdAt}。本机 ${process.platform}/${process.arch}；锁文件 SHA-256：${inventory.lockSha256}。`, '', '许可证原文按原语言复制，详见 inventory.json 中的路径与 SHA-256。重跑必须传入新的输出目录。', '', '| 依赖 | 锁定版本 | 声明许可证 | 本机存在 | 本机版本匹配 | 顶层许可证数 |', '| --- | --- | --- | --- | --- | --- |', ...packages.map((pkg) => `| ${pkg.name} | ${pkg.version ?? '未知'} | ${(pkg.license ?? '未声明').replaceAll('|', '\\|')} | ${pkg.installed ? '是' : '否'} | ${pkg.matchesLock === undefined ? '不适用' : pkg.matchesLock ? '是' : '否'} | ${pkg.noticeCount} |`), '', '## 原生二进制', '', '| 文件 | 字节数 | SHA-256 |', '| --- | --- | --- |', ...binaries.map((binary) => `| ${binary.file} | ${binary.bytes} | ${binary.sha256} |`), '', `FFmpeg 实测版本 ${observedVersion}，相邻 README 声明 ${metadata.version}，匹配：${inventory.ffmpeg.metadataMatchesBinary ? '是' : '否'}。实测启用 GPL、version3、libx264；相邻 README 不能用作精确构建来源证据。`, '', '## 正式分发前仍需完成', '', '- 为精确 FFmpeg 构建及其启用依赖准备对应源码、构建配置和适用许可证义务的实际交付方式。核实 GPL 对组合分发的影响，并确定项目分发许可；当前项目尚未声明分发许可证。', '- 为 libvips 及其打包库核实完整许可文本、通知、对应源码与 LGPL 替换／重链接要求，README 仅是组件索引。', '- 将通知和适用源码材料纳入最终安装包或明确可获取的交付材料，核验实际 DMG，而非仅 npm 锁文件。', '- 保留字体授权边界；目前仅引用系统字体，不将其字体文件打包。', '', ...inventory.limitations.map((text) => `- ${text}`), ''];
await writeFile(path.join(destination, 'README.md'), lines.join('\n'), { flag: 'wx' });
console.log({ destination: path.relative(root, destination), packages: packages.length, installed: packages.filter((pkg) => pkg.installed).length, notices: notices.length, binaries: binaries.length, ffmpegMetadataMatches: inventory.ffmpeg.metadataMatchesBinary });
}
void main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : '收集失败'); process.exitCode = 1; });
