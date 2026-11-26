import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import type { Settings } from '../../shared/types';
import { modelFor } from '../../shared/tool-info';
import { readText } from './files';
import { readJson } from './json';
import type { StoredProvider } from './store';
import type { FileChange } from './config';

const metaSchema = z.object({ appliedId: z.string(), entries: z.array(z.object({ id: z.string().uuid(), name: z.string() }).passthrough()) }).passthrough();
export function desktopProfileId(providerId: string): string {
  const hex = createHash('sha256').update(`modeldock:claude-desktop:${providerId}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}
export async function renderDesktopChanges(settings: Settings, provider: StoredProvider, key: string): Promise<FileChange[]> {
  const library = join(settings.claudeDesktopHome, 'configLibrary');
  const id = desktopProfileId(provider.id);
  const profilePath = join(library, `${id}.json`);
  const markerPath = join(library, `${id}.modeldock.json`);
  const metaPath = join(library, '_meta.json');
  const profileBefore = await readText(profilePath); const markerBefore = await readText(markerPath); const metaBefore = await readText(metaPath);
  if (profileBefore !== null) {
    const marker = readJson(markerBefore, 'Desktop profile 管理标记');
    if (marker.managedBy !== 'ModelDock' || marker.providerId !== provider.id) throw new Error('同名 Desktop profile 已被其他配置占用，不会覆盖');
  } else if (markerBefore !== null) throw new Error('Desktop profile 与管理标记不一致，请检查配置目录');
  const profile = readJson(profileBefore, 'Desktop profile');
  const model = modelFor(provider.models, 'claudeDesktop');
  Object.assign(profile, { inferenceProvider: 'gateway', inferenceGatewayBaseUrl: provider.baseUrl.replace(/\/v1$/, ''), inferenceGatewayApiKey: key, inferenceGatewayAuthScheme: provider.anthropicAuth ?? 'bearer', inferenceCredentialKind: 'static', modelDiscoveryEnabled: false, inferenceModels: [{ name: model }], disableDeploymentModeChooser: false });
  let meta: z.infer<typeof metaSchema>;
  try { meta = metaBefore === null ? { appliedId: '', entries: [] } : metaSchema.parse(JSON.parse(metaBefore)); } catch { throw new Error('Desktop _meta.json 不是受支持的配置库格式'); }
  const previous = meta.entries.find((entry) => entry.id === id);
  if (previous && markerBefore === null) throw new Error('Desktop profile 标识已在配置库中被占用');
  const entry = { ...previous, id, name: `ModelDock · ${provider.name}` };
  meta.entries = previous ? meta.entries.map((item) => item.id === id ? entry : item) : [...meta.entries, entry];
  meta.appliedId = id;
  // 官方客户端在手动应用本地 profile 时也会清除旧云端配置指针。
  delete meta.hybridPointer;
  const files: FileChange[] = [
    { path: profilePath, before: profileBefore, after: JSON.stringify(profile, null, 2) + '\n' },
    { path: markerPath, before: markerBefore, after: JSON.stringify({ managedBy: 'ModelDock', providerId: provider.id, version: 1 }, null, 2) + '\n' },
    { path: metaPath, before: metaBefore, after: JSON.stringify(meta, null, 2) + '\n' },
  ];
  for (const root of [settings.claudeDesktopOfficialHome, settings.claudeDesktopHome]) {
    const path = join(root, 'claude_desktop_config.json'); const before = await readText(path); const config = readJson(before, 'Claude Desktop 配置');
    config.deploymentMode = '3p'; files.push({ path, before, after: JSON.stringify(config, null, 2) + '\n' });
  }
  return files;
}
export async function desktopRoute(settings: Settings): Promise<{ provider: string | null; model: string | null }> {
  const library = join(settings.claudeDesktopHome, 'configLibrary');
  const content = await readText(join(library, '_meta.json')); if (content === null) return { provider: null, model: null };
  const meta = metaSchema.parse(JSON.parse(content)); if (!meta.appliedId) return { provider: '官方 / 默认', model: null };
  const selected = meta.entries.find((entry) => entry.id === meta.appliedId);
  if (!selected) throw new Error('已应用的 Desktop profile 不在配置库清单中');
  const config = readJson(await readText(join(library, `${selected.id}.json`)), 'Desktop profile');
  const first: unknown = Array.isArray(config.inferenceModels) ? config.inferenceModels[0] : undefined;
  const model = typeof first === 'string' ? first : first && typeof first === 'object' && 'name' in first && typeof first.name === 'string' ? first.name : null;
  return { provider: selected.name.replace(/^ModelDock · /, ''), model };
}
