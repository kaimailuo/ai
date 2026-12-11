import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkReleaseNotices } from './release-notices';

const snapshot = 'docs/release-materials/test'; const hash = (text: string) => createHash('sha256').update(text).digest('hex');
async function setup() {
  const root = await mkdtemp(path.resolve('artifacts/release-notices-test-')); const directory = path.join(root, snapshot);
  await mkdir(directory, { recursive: true }); await mkdir(path.join(root, 'node_modules/fixture'), { recursive: true });
  const pkg = { build: { extraResources: [{ from: snapshot, to: 'third-party', filter: ['**/*'] }] } };
  const inventory = { format: 'yingxu-third-party-inventory', version: 1, platform: process.platform, arch: process.arch, lockSha256: hash('lock'), packages: [{ location: 'node_modules/fixture', name: 'fixture', version: '1.0.0', installed: true }], notices: [{ source: 'node_modules/fixture/LICENSE', file: 'fixture-LICENSE', sha256: hash('notice') }], binaries: [{ file: 'node_modules/fixture/binary', bytes: 6, sha256: hash('binary') }], ffmpeg: { observedVersion: '6.1.1-tessus', adjacentMetadataVersion: '8.0', metadataMatchesBinary: false } };
  await Promise.all([writeFile(path.join(root, 'package.json'), JSON.stringify(pkg)), writeFile(path.join(root, 'package-lock.json'), 'lock'), writeFile(path.join(root, 'node_modules/fixture/package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0' })), writeFile(path.join(root, 'node_modules/fixture/LICENSE'), 'notice'), writeFile(path.join(root, 'node_modules/fixture/binary'), 'binary'), writeFile(path.join(directory, 'fixture-LICENSE'), 'notice'), writeFile(path.join(directory, 'inventory.json'), JSON.stringify(inventory)), writeFile(path.join(directory, 'README.md'), '材料范围'), writeFile(path.join(directory, 'ffmpeg-version.txt'), 'version')]);
  return { root, directory, pkg, inventory };
}
test('安装包通知映射、版本／锁／通知及二进制字节核对通过仍保留 FFmpeg 来源缺口，检查不改材料', async () => {
  const { root, directory } = await setup();
  try {
    const before = await readFile(path.join(directory, 'inventory.json')); const result = await checkReleaseNotices(root, snapshot);
    assert.equal(result.notices, 1); assert.equal(result.binaries, 1); assert.equal(result.fileCount, 4); assert.equal(result.ffmpegMetadataMatchesBinary, false); assert.match(result.coverage, /未构建/);
    assert.deepEqual(await readFile(path.join(directory, 'inventory.json')), before);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('锁、原始／复制通知、二进制、安装版本、资源映射变化逐一拒绝', async () => {
  for (const target of ['package-lock.json', 'node_modules/fixture/LICENSE', `${snapshot}/fixture-LICENSE`, 'node_modules/fixture/binary', 'node_modules/fixture/package.json', 'package.json']) {
    const { root } = await setup();
    try { await writeFile(path.join(root, target), target.endsWith('package.json') ? '{}' : 'changed'); await assert.rejects(checkReleaseNotices(root, snapshot)); }
    finally { await rm(root, { recursive: true, force: true }); }
  }
});
test('未登记文件、通知符号链接、路径遍历／重复与缺失通知拒绝，不复制其他项目文件', async () => {
  for (const scenario of ['extra', 'symlink', 'traversal', 'duplicate', 'missing']) {
    const { root, directory, inventory } = await setup();
    try {
      if (scenario === 'extra') await writeFile(path.join(directory, '未登记文件'), 'private');
      if (scenario === 'symlink') { await rm(path.join(directory, 'fixture-LICENSE')); await symlink(path.join(root, 'node_modules/fixture/LICENSE'), path.join(directory, 'fixture-LICENSE')); }
      if (scenario === 'traversal') inventory.notices[0].source = '../outside';
      if (scenario === 'duplicate') inventory.notices.push({ ...inventory.notices[0] });
      if (scenario === 'missing') await rm(path.join(directory, 'fixture-LICENSE'));
      await writeFile(path.join(directory, 'inventory.json'), JSON.stringify(inventory)); await assert.rejects(checkReleaseNotices(root, snapshot));
    } finally { await rm(root, { recursive: true, force: true }); }
  }
});
