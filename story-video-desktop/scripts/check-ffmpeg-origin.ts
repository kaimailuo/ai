import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

const releaseSchema = z.object({
  tag_name: z.string(), html_url: z.string().url(), published_at: z.string(),
  assets: z.array(z.object({ name: z.string(), size: z.number().int().positive(), digest: z.string().nullable(), browser_download_url: z.string().url() })),
});

/** 只核对公开发布摘要与本机文件，不下载／执行远端程序、不替换依赖或历史材料。 */
async function main() {
  const root = process.cwd();
  const destination = path.resolve(process.argv[2] ?? 'artifacts/ffmpeg-origin-v103-20261203');
  assert.ok(destination.startsWith(`${path.join(root, 'artifacts')}${path.sep}`), '证据须写入项目 artifacts 内的新目录');
  const packageFile = path.join(root, 'node_modules/ffmpeg-static/package.json');
  const pkg = z.object({ version: z.string(), 'ffmpeg-static': z.object({ 'binary-release-tag': z.string().regex(/^b[\d.]+$/) }) }).parse(JSON.parse(await readFile(packageFile, 'utf8')));
  const tag = pkg['ffmpeg-static']['binary-release-tag'];
  assert.equal(process.platform, 'darwin'); assert.equal(process.arch, 'x64');
  const endpoint = `https://api.github.com/repos/eugeneware/ffmpeg-static/releases/tags/${tag}`;
  const response = await fetch(endpoint, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'yingxu-public-source-check' }, signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, `公开发布元数据 HTTP ${response.status}`);
  const raw = await response.text(); const release = releaseSchema.parse(JSON.parse(raw));
  assert.equal(release.tag_name, tag);
  assert.equal(release.html_url, `https://github.com/eugeneware/ffmpeg-static/releases/tag/${tag}`);
  const files = [
    { asset: 'ffmpeg-darwin-x64', local: 'node_modules/ffmpeg-static/ffmpeg' },
    { asset: 'darwin-x64.README', local: 'node_modules/ffmpeg-static/ffmpeg.README' },
    { asset: 'darwin-x64.LICENSE', local: 'node_modules/ffmpeg-static/ffmpeg.LICENSE' },
  ];
  const matches = [];
  for (const item of files) {
    const assets = release.assets.filter(asset => asset.name === item.asset); assert.equal(assets.length, 1);
    const asset = assets[0]; const url = `https://github.com/eugeneware/ffmpeg-static/releases/download/${tag}/${item.asset}`;
    assert.equal(asset.browser_download_url, url);
    assert.match(asset.digest ?? '', /^sha256:[a-f0-9]{64}$/, '发布资产须提供 SHA-256，缺失时不宣称来源匹配');
    const file = path.join(root, item.local); const bytes = await readFile(file);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert.equal((await stat(file)).size, asset.size); assert.equal(sha256, asset.digest!.slice('sha256:'.length));
    matches.push({ ...item, url, bytes: bytes.length, sha256, publicAssetBytesMatch: true });
  }
  const version = await promisify(execFile)(path.join(root, files[0].local), ['-version'], { timeout: 10000 });
  const observedVersion = /^ffmpeg version (\S+)/.exec(version.stdout)?.[1]; assert.ok(observedVersion);
  const metadataVersion = z.object({ version: z.string() }).parse(JSON.parse(await readFile(path.join(root, files[1].local), 'utf8'))).version;
  const evidence = {
    checkedAt: new Date().toISOString(), endpoint, packageVersion: pkg.version, tag, publishedAt: release.published_at,
    matches, observedVersion, adjacentMetadataVersion: metadataVersion,
    metadataMatchesBinary: observedVersion === metadataVersion || observedVersion.startsWith(`${metadataVersion}-`),
    binaryEnablesGpl: /(?:^|\s)--enable-gpl(?:\s|$)/m.test(version.stdout),
    binaryEnablesVersion3: /(?:^|\s)--enable-version3(?:\s|$)/m.test(version.stdout),
    exactBuildSourcesVerified: false, finalDistributionLicenseReviewed: false,
    scope: '公开 GitHub 发布资产的大小／SHA-256 与本机三个文件匹配；不证明安装时下载来源、发布者签名或精确源码／依赖构建可重现。相邻 README 版本冲突仍保留。未下载二进制、源码或模型，未修改依赖及既有通知材料。',
  };
  await mkdir(destination, { recursive: false });
  await writeFile(path.join(destination, '公开发布元数据.json'), raw, { flag: 'wx' });
  await writeFile(path.join(destination, '本机版本与构建参数.txt'), version.stdout, { flag: 'wx' });
  await writeFile(path.join(destination, '公开资产与本机字节核对.json'), JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(evidence, null, 2));
}
void main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : '来源核对失败'); process.exitCode = 1; });
