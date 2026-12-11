import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const inventorySchema = z.object({
  format: z.literal('yingxu-third-party-inventory'), version: z.literal(1), platform: z.string(), arch: z.string(), lockSha256: sha256,
  packages: z.array(z.object({ location: z.string(), name: z.string(), version: z.string(), installed: z.boolean() })).min(1).max(10000),
  notices: z.array(z.object({ source: z.string(), file: z.string(), sha256 })).min(1).max(10000),
  binaries: z.array(z.object({ file: z.string(), bytes: z.number().int().positive(), sha256 })).min(1).max(1000),
  ffmpeg: z.object({ observedVersion: z.string(), adjacentMetadataVersion: z.string(), metadataMatchesBinary: z.boolean() }),
});
const packageSchema = z.object({ build: z.object({ extraResources: z.array(z.object({ from: z.string(), to: z.string(), filter: z.array(z.string()) })) }) });
async function digest(file: string): Promise<string> {
  const hash = createHash('sha256'); for await (const bytes of createReadStream(file)) hash.update(bytes); return hash.digest('hex');
}
function relativeFile(root: string, name: string): string {
  if (!name || path.isAbsolute(name) || name.includes('\\') || name.split('/').some((part) => !part || part === '..' || part === '.')) throw new Error('材料含越界或非规范路径。');
  const file = path.resolve(root, name); if (!file.startsWith(`${root}${path.sep}`)) throw new Error('材料路径越界。'); return file;
}
async function localFile(root: string, name: string): Promise<string> {
  const file = relativeFile(root, name); const canonical = await realpath(file);
  if (!canonical.startsWith(`${root}${path.sep}`) || !(await lstat(file)).isFile()) throw new Error('材料必须是项目内普通文件，不允许符号链接。');
  return file;
}

/** 只读核对通知配置／本机指纹；不构建，也不把材料匹配称为许可审查通过。 */
export async function checkReleaseNotices(rawRoot: string, snapshot = 'docs/release-materials/20261203') {
  const root = await realpath(rawRoot); const directory = relativeFile(root, snapshot);
  if (!(await lstat(directory)).isDirectory() || !(await realpath(directory)).startsWith(`${root}${path.sep}`)) throw new Error('通知目录必须在项目内。');
  const inventory = inventorySchema.parse(JSON.parse(await readFile(await localFile(root, `${snapshot}/inventory.json`), 'utf8')));
  if (inventory.platform !== process.platform || inventory.arch !== process.arch) throw new Error('通知材料平台与本机不匹配，请为目标平台重新收集。');
  const pkg = packageSchema.parse(JSON.parse(await readFile(await localFile(root, 'package.json'), 'utf8')));
  const entries = pkg.build.extraResources.filter((entry) => entry.to === 'third-party');
  if (entries.length !== 1 || entries[0].from !== snapshot || JSON.stringify(entries[0].filter) !== '["**/*"]') throw new Error('安装包 third-party 资源映射与已核验材料不一致。');
  if (await digest(await localFile(root, 'package-lock.json')) !== inventory.lockSha256) throw new Error('锁文件与通知快照不匹配，需收集新材料，不能覆盖旧证据。');
  const allowed = new Set(['inventory.json', 'README.md', 'ffmpeg-version.txt']); const sources = new Set<string>();
  for (const notice of inventory.notices) {
    if (notice.file !== path.basename(notice.file) || allowed.has(notice.file) || sources.has(notice.source)) throw new Error('通知清单有重复或越界路径。');
    allowed.add(notice.file); sources.add(notice.source);
    const copied = await localFile(root, `${snapshot}/${notice.file}`); const source = await localFile(root, notice.source);
    if (await digest(copied) !== notice.sha256 || await digest(source) !== notice.sha256) throw new Error(`通知内容已变化：${notice.file}`);
  }
  const actual = await readdir(directory, { withFileTypes: true });
  if (actual.length !== allowed.size || actual.some((entry) => !entry.isFile() || !allowed.has(entry.name))) throw new Error('材料目录包含未登记内容／符号链接或缺文件，拒绝将其打入安装包。');
  const installed = new Set<string>();
  for (const dependency of inventory.packages) {
    if (!dependency.location.startsWith('node_modules/') || installed.has(dependency.location)) throw new Error('依赖路径无效或重复。');
    installed.add(dependency.location);
    const location = relativeFile(root, `${dependency.location}/package.json`);
    if (!dependency.installed) {
      try { await lstat(location); } catch (cause) { if ((cause as NodeJS.ErrnoException).code === 'ENOENT') continue; throw cause; }
      throw new Error('原本缺失的可选包现已安装，需收集新通知材料。');
    }
    const current = z.object({ name: z.string(), version: z.string() }).parse(JSON.parse(await readFile(await localFile(root, `${dependency.location}/package.json`), 'utf8')));
    if (current.name !== dependency.name || current.version !== dependency.version) throw new Error(`已安装依赖与材料不匹配：${dependency.name}`);
  }
  const binaries = new Set<string>();
  for (const binary of inventory.binaries) {
    if (binaries.has(binary.file)) throw new Error('二进制清单重复。'); binaries.add(binary.file);
    const file = await localFile(root, binary.file);
    if ((await lstat(file)).size !== binary.bytes || await digest(file) !== binary.sha256) throw new Error(`二进制已变化：${binary.file}`);
  }
  return { snapshot, resourceDestination: 'Contents/Resources/third-party', packages: inventory.packages.length, notices: inventory.notices.length, binaries: inventory.binaries.length, fileCount: actual.length, ffmpegMetadataMatchesBinary: inventory.ffmpeg.metadataMatchesBinary, coverage: '仅通知资源映射、版本与本机字节核对；未构建或审计安装包，精确源码与分发许可仍待完成。' };
}
