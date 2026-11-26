import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdtemp, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Store, type Vault } from '../src/main/core/store';
import { ConfigService } from '../src/main/core/config';

export function fixtureVault(): Vault {
  const key = randomBytes(32);
  return { available: () => true, seal(value) { const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv); const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]); return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'); }, reveal(value) { const content = Buffer.from(value, 'base64'); const decipher = createDecipheriv('aes-256-gcm', key, content.subarray(0, 12)); decipher.setAuthTag(content.subarray(12, 28)); return Buffer.concat([decipher.update(content.subarray(28)), decipher.final()]).toString('utf8'); } };
}
export async function fixture(): Promise<{ root: string; store: Store; config: ConfigService }> {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'modeldock-v2-'));
  const store = new Store(join(root, 'data'), fixtureVault(), join(root, 'home'));
  return { root, store, config: new ConfigService(store) };
}
export function officialAuth(account = 'work-account', access = 'fixture-access'): string {
  const payload = { sub: `${account}-user`, email: `${account}@example.com`, exp: Math.floor(Date.now() / 1000) + 3600, 'https://api.openai.com/auth': { chatgpt_account_id: account, chatgpt_plan_type: 'plus' } };
  return JSON.stringify({ auth_mode: 'chatgpt', OPENAI_API_KEY: null, tokens: { id_token: `fixture.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.not-a-real-signature`, access_token: access, refresh_token: 'fixture-refresh', account_id: account }, last_refresh: new Date().toISOString() });
}
