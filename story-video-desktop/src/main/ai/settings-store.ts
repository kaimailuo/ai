import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  aiProfileMutationSchema,
  aiSettingsSchema,
  defaultAISettings,
  normalizeBaseUrl,
  saveAISettingsSchema,
  type AIProfileMutation,
  type AISettings,
  type AISettingsProfileView,
  type AISettingsView,
} from '../../shared/ai';

export interface SecretCodec {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

const legacyProfileId = '00000000-0000-4000-8000-000000000001';
const maxProfiles = 20;
const maxSettingsBytes = 2 * 1024 ** 2;

const storedProfileSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  settings: aiSettingsSchema,
  encryptedKey: z.string().max(65536).nullable(),
}).strict();
const storedV1Schema = z.object({
  version: z.literal(1),
  settings: aiSettingsSchema,
  encryptedKey: z.string().max(65536).nullable(),
}).strict();
const storedV2Schema = z.object({
  version: z.literal(2),
  profiles: z.array(storedProfileSchema).min(1).max(maxProfiles),
  activeProfileId: z.string().uuid(),
  fallbackProfileId: z.string().uuid().nullable(),
}).strict().superRefine((value, context) => {
  const ids = new Set(value.profiles.map((profile) => profile.id));
  if (ids.size !== value.profiles.length) context.addIssue({ code: z.ZodIssueCode.custom, message: '模型配置编号重复。' });
  const names = new Set<string>();
  for (const profile of value.profiles) {
    if (names.has(profile.name)) context.addIssue({ code: z.ZodIssueCode.custom, message: '模型配置名称重复。' });
    names.add(profile.name);
  }
  if (!ids.has(value.activeProfileId)) context.addIssue({ code: z.ZodIssueCode.custom, message: '当前模型配置不存在。' });
  if (value.fallbackProfileId && (!ids.has(value.fallbackProfileId) || value.fallbackProfileId === value.activeProfileId)) context.addIssue({ code: z.ZodIssueCode.custom, message: '备用模型配置无效。' });
});
type StoredProfile = z.infer<typeof storedProfileSchema>;
type Stored = z.infer<typeof storedV2Schema>;

function profileRevision(profile: StoredProfile): string {
  return createHash('sha256').update(JSON.stringify([profile.id, profile.settings, profile.encryptedKey])).digest('hex');
}

export class ProfileChangedError extends Error {
  constructor() { super('模型配置已改变，请重新打开设置核对后再确认发送。'); }
}

function emptyStored(): Stored {
  return { version: 2, profiles: [{ id: legacyProfileId, name: '默认配置', settings: { ...defaultAISettings }, encryptedKey: null }], activeProfileId: legacyProfileId, fallbackProfileId: null };
}

function migrate(value: z.infer<typeof storedV1Schema>): Stored {
  return {
    version: 2,
    profiles: [{ id: legacyProfileId, name: '默认配置', settings: value.settings, encryptedKey: value.encryptedKey }],
    activeProfileId: legacyProfileId,
    fallbackProfileId: null,
  };
}

export class AISettingsStore {
  private readonly filePath: string;
  private writing = false;

  constructor(private readonly directory: string, private readonly codec: SecretCodec, fileName: 'ai-settings.json' | 'image-settings.json' | 'speech-settings.json' = 'ai-settings.json') {
    this.filePath = path.join(directory, fileName);
  }

  private async read(): Promise<Stored | null> {
    let bytes: Buffer;
    try { bytes = await readFile(this.filePath); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new Error('无法读取 AI 配置，请检查文件权限。');
    }
    if (bytes.length > maxSettingsBytes) throw new Error('AI 配置文件异常，未自动覆盖。');
    let raw: unknown;
    try { raw = JSON.parse(bytes.toString('utf8')) as unknown; } catch { throw new Error('AI 配置文件损坏或版本不支持，未自动覆盖。'); }
    const v2 = storedV2Schema.safeParse(raw);
    if (v2.success) return v2.data;
    // 早期版本首次“新建”时曾写入空白占位项，仅在完全匹配时跳过。
    const legacy = z.object({ version: z.literal(2), profiles: z.array(z.unknown()).min(2) }).passthrough().safeParse(raw);
    if (legacy.success && isDeepStrictEqual(legacy.data.profiles[0], emptyStored().profiles[0])) {
      const recovered = storedV2Schema.safeParse({ ...legacy.data, profiles: legacy.data.profiles.slice(1) });
      if (recovered.success) return recovered.data;
    }
    const v1 = storedV1Schema.safeParse(raw);
    if (v1.success) return migrate(v1.data);
    throw new Error('AI 配置文件损坏或版本不支持，未自动覆盖。');
  }

  private active(stored: Stored): StoredProfile {
    const profile = stored.profiles.find((item) => item.id === stored.activeProfileId);
    if (!profile) throw new Error('当前模型配置不存在，请重新选择配置。');
    return profile;
  }

  private view(stored: Stored | null): AISettingsView {
    const value = stored ?? emptyStored();
    const active = this.active(value);
    const profiles: AISettingsProfileView[] = value.profiles.map((profile) => ({ id: profile.id, name: profile.name, settings: profile.settings, hasKey: Boolean(profile.encryptedKey) }));
    return {
      settings: active.settings,
      hasKey: Boolean(active.encryptedKey),
      encryptionAvailable: this.codec.isEncryptionAvailable(),
      profiles,
      activeProfileId: value.activeProfileId,
      activeProfileRevision: profileRevision(active),
      fallbackProfileId: value.fallbackProfileId,
    };
  }

  async getView(): Promise<AISettingsView> { return this.view(await this.read()); }

  private async write(stored: Stored): Promise<AISettingsView> {
    const validated = storedV2Schema.safeParse(stored);
    if (!validated.success) throw new Error('模型配置无效，请检查名称、地址和模型。');
    const contents = JSON.stringify(validated.data, null, 2);
    if (Buffer.byteLength(contents) > maxSettingsBytes) throw new Error('模型配置文件过大，原配置未修改。');
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.filePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
      await rename(temporary, this.filePath);
    } catch { throw new Error('保存 AI 配置失败，请检查目录权限或磁盘空间。'); }
    finally { await rm(temporary, { force: true }); }
    return this.view(validated.data);
  }

  private async encryptedKey(previous: string | null, input: { apiKey?: string; clearKey?: boolean }): Promise<string | null> {
    let encryptedKey = previous;
    if (input.clearKey) encryptedKey = null;
    if (input.apiKey) {
      if (!this.codec.isEncryptionAvailable()) throw new Error('系统安全存储不可用，未保存 Key；不会回退到明文。');
      try { encryptedKey = this.codec.encryptString(input.apiKey).toString('base64'); }
      catch { throw new Error('系统密钥加密失败，原配置未修改。'); }
    }
    return encryptedKey;
  }

  async save(raw: unknown): Promise<AISettingsView> {
    if (this.writing) throw new Error('正在保存模型设置，请稍后重试。');
    this.writing = true;
    try {
      const parsed = saveAISettingsSchema.safeParse(raw);
      if (!parsed.success) throw new Error('模型设置无效，请检查地址、模型、超时和 Key 格式。');
      const input = parsed.data;
      const settings = { ...input.settings, baseUrl: normalizeBaseUrl(input.settings.baseUrl) };
      const stored = (await this.read()) ?? emptyStored();
      const active = this.active(stored);
      if (active.encryptedKey && active.settings.baseUrl !== settings.baseUrl && !input.apiKey && !input.clearKey) {
        throw new Error('更换 API 地址时，请重新输入 Key 或删除已保存的 Key，避免向新服务误发凭据。');
      }
      const encryptedKey = await this.encryptedKey(active.encryptedKey, input);
      const next: Stored = { ...stored, profiles: stored.profiles.map((profile) => profile.id === active.id ? { ...profile, settings, encryptedKey } : profile) };
      return await this.write(next);
    } finally { this.writing = false; }
  }

  async mutate(raw: unknown): Promise<AISettingsView> {
    if (this.writing) throw new Error('正在保存模型设置，请稍后重试。');
    this.writing = true;
    try {
      const action = aiProfileMutationSchema.parse(raw) as AIProfileMutation;
      const stored = await this.read();
      if (!stored && action.action !== 'create') throw new Error('请先保存模型设置或新建配置。');
      let next: Stored = stored ?? { ...emptyStored(), profiles: [] };
      const find = (id: string): StoredProfile => {
        const profile = next.profiles.find((item) => item.id === id);
        if (!profile) throw new Error('模型配置不存在。');
        return profile;
      };
      const ensureName = (name: string, exceptId?: string) => {
        if (next.profiles.some((profile) => profile.id !== exceptId && profile.name === name)) throw new Error('模型配置名称已存在，请换一个名称。');
      };
      if (action.action === 'create') {
        if (next.profiles.length >= maxProfiles) throw new Error(`最多保存 ${maxProfiles} 个模型配置。`);
        ensureName(action.name);
        const settings = { ...action.settings, baseUrl: normalizeBaseUrl(action.settings.baseUrl) };
        const encryptedKey = await this.encryptedKey(null, { apiKey: action.apiKey, clearKey: action.clearKey });
        const profile: StoredProfile = { id: randomUUID(), name: action.name, settings, encryptedKey };
        next = { ...next, profiles: [...next.profiles, profile], activeProfileId: profile.id };
      } else if (action.action === 'copy') {
        if (next.profiles.length >= maxProfiles) throw new Error(`最多保存 ${maxProfiles} 个模型配置。`);
        const source = find(action.profileId);
        const name = action.name ?? source.name.slice(0, 77) + ' 副本';
        ensureName(name);
        const profile: StoredProfile = { ...source, id: randomUUID(), name };
        next = { ...next, profiles: [...next.profiles, profile], activeProfileId: profile.id };
      } else if (action.action === 'update') {
        const profile = find(action.profileId);
        const settings = { ...action.settings, baseUrl: normalizeBaseUrl(action.settings.baseUrl) };
        if (profile.encryptedKey && profile.settings.baseUrl !== settings.baseUrl && !action.apiKey && !action.clearKey) throw new Error('更换 API 地址时，请重新输入 Key 或删除已保存的 Key。');
        const encryptedKey = await this.encryptedKey(profile.encryptedKey, { apiKey: action.apiKey, clearKey: action.clearKey });
        next = { ...next, profiles: next.profiles.map((item) => item.id === profile.id ? { ...item, settings, encryptedKey } : item) };
      } else if (action.action === 'rename') {
        const profile = find(action.profileId); ensureName(action.name, profile.id);
        next = { ...next, profiles: next.profiles.map((item) => item.id === profile.id ? { ...item, name: action.name } : item) };
      } else if (action.action === 'activate') {
        find(action.profileId);
        next = { ...next, activeProfileId: action.profileId, fallbackProfileId: next.fallbackProfileId === action.profileId ? null : next.fallbackProfileId };
      } else if (action.action === 'fallback') {
        if (action.profileId) {
          find(action.profileId);
          if (action.profileId === next.activeProfileId) throw new Error('备用配置必须与当前配置不同。');
        }
        next = { ...next, fallbackProfileId: action.profileId };
      } else if (action.action === 'delete') {
        find(action.profileId);
        if (next.profiles.length <= 1) throw new Error('至少保留一个模型配置。');
        if (action.profileId === next.activeProfileId) throw new Error('不能删除当前正在使用的模型配置，请先切换。');
        next = { ...next, profiles: next.profiles.filter((item) => item.id !== action.profileId), fallbackProfileId: next.fallbackProfileId === action.profileId ? null : next.fallbackProfileId };
      }
      return await this.write(next);
    } finally { this.writing = false; }
  }

  async getCredentials(expectedRevision?: unknown): Promise<{ settings: AISettings; apiKey: string }> {
    const stored = await this.read();
    if (!stored) throw new Error('请先在模型设置中保存 API 地址、模型和 Key。');
    const active = this.active(stored);
    if (expectedRevision !== undefined && expectedRevision !== profileRevision(active)) throw new ProfileChangedError();
    if (!active.encryptedKey) throw new Error('请先在模型设置中保存 API 地址、模型和 Key。');
    if (!this.codec.isEncryptionAvailable()) throw new Error('系统安全存储不可用，无法解密 Key。');
    let apiKey: string;
    try { apiKey = this.codec.decryptString(Buffer.from(active.encryptedKey, 'base64')); }
    catch { throw new Error('无法解密已保存的 Key，请在模型设置中重新输入。'); }
    if (!apiKey || /\s/u.test(apiKey)) throw new Error('已保存的 Key 无效，请重新输入。');
    return { settings: active.settings, apiKey };
  }
}
