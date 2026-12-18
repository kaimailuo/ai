import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AISettingsStore, type SecretCodec } from './settings-store';
import { projectSchema, createProject } from '../../shared/project';

function testCodec(): SecretCodec {
  const key = randomBytes(32);
  return {
    isEncryptionAvailable: () => true,
    encryptString(value) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
    },
    decryptString(value) {
      const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12));
      decipher.setAuthTag(value.subarray(12, 28));
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
}

async function directoryTest(action: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(tmpdir(), 'yingxu-ai-store-'));
  try { await action(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

const settings = { baseUrl: 'https://example.com/v1', model: 'test-model', timeoutSeconds: 60 };
const apiKey = 'sk-unit-test-not-a-real-key';

test('配置持久化：密文、0600、视图无 Key，重建 store 可读', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    assert.equal((await store.getView()).hasKey, false);
    const view = await store.save({ settings, apiKey });
    assert.equal(view.hasKey, true);
    assert.ok(!JSON.stringify(view).includes(apiKey));
    const filePath = path.join(directory, 'ai-settings.json');
    assert.ok(!(await readFile(filePath, 'utf8')).includes(apiKey));
    assert.equal((await stat(filePath)).mode & 0o777, 0o600);
    assert.equal((await new AISettingsStore(directory, codec).getCredentials()).apiKey, apiKey);
    assert.deepEqual(await readdir(directory), ['ai-settings.json']);
  });
});

test('思考策略：文本档案保存并在重建 store 后回读，旧配置默认为自动', async () => {
  await directoryTest(async (directory) => {
    const store = new AISettingsStore(directory, testCodec());
    assert.equal((await store.getView()).settings.thinkingStrategy, 'auto');
    const saved = await store.save({ settings: { ...settings, thinkingStrategy: 'off' }, apiKey });
    assert.equal(saved.settings.thinkingStrategy, 'off');
    assert.equal((await new AISettingsStore(directory, testCodec()).getView()).settings.thinkingStrategy, 'off');
  });
});

test('图片平台与默认尺寸：独立图片档案持久化，旧档案缺省兼容', async () => {
  await directoryTest(async (directory) => {
    const store = new AISettingsStore(directory, testCodec(), 'image-settings.json');
    assert.equal((await store.getView()).settings.imagePlatform, 'openai_compatible');
    assert.equal((await store.getView()).settings.imageDefaultSize, '1024x1024');
    const saved = await store.save({ settings: { ...settings, imagePlatform: 'runninghub', imageDefaultSize: '1536x1024' }, apiKey });
    assert.equal(saved.settings.imagePlatform, 'runninghub');
    assert.equal(saved.settings.imageDefaultSize, '1536x1024');
    const reopened = await new AISettingsStore(directory, testCodec(), 'image-settings.json').getView();
    assert.equal(reopened.settings.imagePlatform, 'runninghub');
    assert.equal(reopened.settings.imageDefaultSize, '1536x1024');
  });
});

test('系统加密不可用时拒绝保存 Key，允许无 Key 设置且不回退明文', async () => {
  await directoryTest(async (directory) => {
    const codec: SecretCodec = { isEncryptionAvailable: () => false, encryptString() { throw new Error('不应调用'); }, decryptString() { throw new Error('不应调用'); } };
    const store = new AISettingsStore(directory, codec);
    await assert.rejects(store.save({ settings, apiKey }), /不.*明文/);
    assert.deepEqual(await readdir(directory), []);
    assert.equal((await store.save({ settings })).hasKey, false);
    await assert.rejects(store.getCredentials(), /请先/);
  });
});

test('空 Key 保持不变，变更地址必须显式换 Key 或删除', async () => {
  await directoryTest(async (directory) => {
    const store = new AISettingsStore(directory, testCodec());
    await store.save({ settings, apiKey });
    await store.save({ settings: { ...settings, model: 'new-model' }, apiKey: '' });
    assert.equal((await store.getCredentials()).apiKey, apiKey);
    const changed = { ...settings, baseUrl: 'https://another.example/v1' };
    await assert.rejects(store.save({ settings: changed }), /重新输入 Key/);
    assert.equal((await store.getView()).settings.baseUrl, settings.baseUrl);
    const cleared = await store.save({ settings: changed, clearKey: true });
    assert.equal(cleared.hasKey, false);
    await assert.rejects(store.getCredentials(), /请先/);
  });
});

test('加密失败／配置损坏保留原文件，不透传敏感错误', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    await store.save({ settings, apiKey });
    const filePath = path.join(directory, 'ai-settings.json');
    const original = await readFile(filePath, 'utf8');
    codec.encryptString = () => { throw new Error(`敏感：${apiKey}`); };
    await assert.rejects(store.save({ settings, apiKey }), (error: unknown) => error instanceof Error && !error.message.includes(apiKey) && error.message.includes('原配置未修改'));
    assert.equal(await readFile(filePath, 'utf8'), original);
    await writeFile(filePath, '损坏配置');
    await assert.rejects(store.save({ settings }), /损坏/);
    assert.equal(await readFile(filePath, 'utf8'), '损坏配置');
  });
});

test('解密失败不向调用者暴露 codec 错误或密钥', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    await store.save({ settings, apiKey });
    codec.decryptString = () => { throw new Error(apiKey); };
    await assert.rejects(store.getCredentials(), (error: unknown) => error instanceof Error && !error.message.includes(apiKey));
    assert.equal((await store.save({ settings, clearKey: true })).hasKey, false);
  });
});

test('旧项目可迁移默认字段；项目不会保存 API Key／服务配置', () => {
  const project = createProject();
  const legacy = { ...project } as Record<string, unknown>;
  delete legacy.rewriteHistory;
  legacy.scenes = project.scenes.map((scene) => { const value = { ...scene } as Record<string, unknown>; delete value.description; return value; });
  legacy.apiKey = apiKey;
  legacy.aiSettings = settings;
  const parsed = projectSchema.parse(legacy);
  assert.deepEqual(parsed.rewriteHistory, []);
  assert.equal(parsed.scenes[0].description, '');
  assert.ok(!JSON.stringify(parsed).includes(apiKey));
  assert.ok(!('aiSettings' in parsed));
});

test('首次新建仅写有效档案，兼容旧版误写的空白占位项，原文件保留到明确保存', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    const initial = await store.getView();
    const first = await store.mutate({ action: 'create', name: '默认配置', settings, apiKey });
    assert.equal(first.profiles.length, 1);
    const reopened = new AISettingsStore(directory, codec);
    assert.deepEqual(await reopened.getView(), first);
    const file = path.join(directory, 'ai-settings.json');
    const legacy = JSON.parse(await readFile(file, 'utf8'));
    legacy.profiles.unshift({ id: initial.activeProfileId, name: '默认配置', settings: initial.settings, encryptedKey: null });
    const saved = JSON.stringify(legacy);
    await writeFile(file, saved);
    assert.equal((await reopened.getCredentials(first.activeProfileRevision)).apiKey, apiKey);
    assert.equal(await readFile(file, 'utf8'), saved);
  });
});

test('长名称和大档案复制后重开可读，拒绝写入不能回读的密文', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    const first = await store.mutate({ action: 'create', name: '长'.repeat(80), settings, apiKey: 'x'.repeat(8192) });
    await store.mutate({ action: 'copy', profileId: first.activeProfileId });
    for (let index = 2; index < 20; index++) {
      await store.mutate({ action: 'copy', profileId: first.activeProfileId, name: '副本' + index });
    }
    const reopened = new AISettingsStore(directory, codec);
    const before = await reopened.getView();
    assert.equal(before.profiles.length, 20);
    codec.encryptString = () => Buffer.alloc(70_000);
    await assert.rejects(reopened.save({ settings, apiKey }), /配置无效/);
    assert.deepEqual(await reopened.getView(), before);
  });
});

test('确认后切换档案、原位修改协议或换 Key 时在解密前拒绝旧请求', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const store = new AISettingsStore(directory, codec);
    const first = await store.save({ settings, apiKey });
    const copy = await store.mutate({ action: 'copy', profileId: first.activeProfileId });
    const decrypt = codec.decryptString;
    let calls = 0;
    codec.decryptString = (bytes) => { calls++; return decrypt(bytes); };
    await assert.rejects(store.getCredentials(first.activeProfileRevision), /配置已改变/);
    const anthropic = { ...settings, protocol: 'anthropic' };
    const changed = await store.save({ settings: anthropic });
    await assert.rejects(store.getCredentials(copy.activeProfileRevision), /配置已改变/);
    const replaced = await store.save({ settings: anthropic, apiKey: 'fake-two' });
    await assert.rejects(store.getCredentials(changed.activeProfileRevision), /配置已改变/);
    assert.equal(calls, 0);
    assert.equal((await store.getCredentials(replaced.activeProfileRevision)).apiKey, 'fake-two');
  });
});

test('模型配置档案：v1 迁移、复制、重命名、启用、备用与删除', async () => {
  await directoryTest(async (directory) => {
    const codec = testCodec();
    const filePath = path.join(directory, 'ai-settings.json');
    await writeFile(filePath, JSON.stringify({ version: 1, settings, encryptedKey: null }));
    const store = new AISettingsStore(directory, codec);
    const migrated = await store.getView();
    assert.equal(migrated.profiles.length, 1);
    assert.equal(migrated.profiles[0]?.name, '默认配置');
    assert.equal(migrated.activeProfileId, migrated.profiles[0]?.id);
    const copied = await store.mutate({ action: 'copy', profileId: migrated.activeProfileId, name: '备用服务' });
    assert.equal(copied.profiles.length, 2);
    assert.equal(copied.profiles.find((profile) => profile.name === '备用服务')?.hasKey, false);
    const renamed = await store.mutate({ action: 'rename', profileId: copied.activeProfileId, name: '备用服务重命名' });
    assert.equal(renamed.profiles.find((profile) => profile.id === copied.activeProfileId)?.name, '备用服务重命名');
    const fallback = await store.mutate({ action: 'fallback', profileId: migrated.profiles[0]!.id });
    assert.equal(fallback.fallbackProfileId, migrated.profiles[0]!.id);
    await assert.rejects(store.mutate({ action: 'fallback', profileId: fallback.activeProfileId }), /备用配置必须/);
    const activated = await store.mutate({ action: 'activate', profileId: migrated.profiles[0]!.id });
    assert.equal(activated.activeProfileId, migrated.profiles[0]!.id);
    assert.equal(activated.fallbackProfileId, null);
    await assert.rejects(store.mutate({ action: 'rename', profileId: activated.activeProfileId, name: '备用服务重命名' }), /名称已存在/);
    const deleted = await store.mutate({ action: 'delete', profileId: copied.activeProfileId });
    assert.equal(deleted.profiles.length, 1);
    await assert.rejects(store.mutate({ action: 'delete', profileId: deleted.activeProfileId }), /至少保留/);
    const persisted = JSON.parse(await readFile(filePath, 'utf8')) as { version: number; profiles: unknown[] };
    assert.equal(persisted.version, 2);
    assert.equal(persisted.profiles.length, 1);
  });
});

test('模型配置档案：每个档案独立加密 Key，复制不回显', async () => {
  await directoryTest(async (directory) => {
    const store = new AISettingsStore(directory, testCodec());
    const first = await store.save({ settings, apiKey });
    const copied = await store.mutate({ action: 'copy', profileId: first.activeProfileId, name: '复制配置' });
    assert.equal(copied.profiles.find((profile) => profile.name === '复制配置')?.hasKey, true);
    assert.ok(!JSON.stringify(copied).includes(apiKey));
    assert.equal((await store.getCredentials()).apiKey, apiKey);
    const active = copied.activeProfileId;
    await store.mutate({ action: 'activate', profileId: first.activeProfileId });
    await store.mutate({ action: 'update', profileId: active, settings: { ...settings, model: 'copy-model' }, clearKey: true });
    await store.mutate({ action: 'activate', profileId: active });
    await assert.rejects(store.getCredentials(), /请先/);
    const file = await readFile(path.join(directory, 'ai-settings.json'), 'utf8');
    assert.ok(!file.includes(apiKey));
  });
});
