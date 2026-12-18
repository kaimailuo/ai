import { createHash } from 'node:crypto';
import { aiRequestSchema, aiSettingsSchema, normalizeBaseUrl, textRecoveryRequestSchema, type AISettings, type TextRecoveryRequest } from '../shared/ai';
import { imageRequestSchema, type ImageRequest } from '../shared/images';
import { speechRequestSchema } from '../shared/speech';
import { generationParametersSchema, type GenerationParameters } from '../shared/generation-parameters';
import type { Project } from '../shared/project';
import { sceneImageInput } from '../shared/visual-library';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]));
  return value;
}
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
function settingsDigest(raw: AISettings, text: boolean) {
  const settings = aiSettingsSchema.parse(raw);
  return hash({ baseUrl: normalizeBaseUrl(settings.baseUrl), model: settings.model, timeoutSeconds: settings.timeoutSeconds,
    ...(text ? { protocol: settings.protocol ?? 'openai', thinkingOff: settings.thinkingStrategy === 'off' } : {}) });
}

/** 调用入口传入已实际采用的参数；请求身份不进入内容指纹，便于跨会话显式复用。 */
export function generationParameters(kind: GenerationParameters['kind'], raw: unknown, settings: AISettings): GenerationParameters {
  let input: unknown; let items: GenerationParameters['items'] = [];
  if (kind === 'image') {
    const request = imageRequestSchema.parse(raw);
    items = request.scenes.map(({ sceneId, prompt, visualContext }) => ({ sceneId, inputSha256: hash({ prompt, visualContext, size: request.size }) }));
    input = { size: request.size, scenes: request.scenes };
  } else if (kind === 'speech') {
    const request = speechRequestSchema.parse(raw);
    items = request.scenes.map(({ sceneId, text, voice }) => ({ sceneId, inputSha256: hash({ text, voice: voice?.trim() || request.voice, speed: request.speed }) }));
    input = { voice: request.voice, speed: request.speed, scenes: request.scenes };
  } else {
    const request = aiRequestSchema.parse(raw);
    if (request.kind !== kind) throw new Error('任务类型与参数不一致。');
    if (request.kind === 'manuscript') input = { kind, script: request.script, source: request.source, history: request.history, instructions: request.instructions,
      references: request.references, summary: request.summary, compress: request.compress, skill: request.skill, images: request.images?.map(data => hash(data)) };
    else input = request.kind === 'test' ? { kind: request.kind } : { kind: request.kind, script: request.script, category: request.category, instructions: request.instructions, ...('segment' in request ? { segment: request.segment } : {}) };
  }
  const text = kind !== 'image' && kind !== 'speech';
  const adapter = !text ? 'openai-compatible-v1-20261203' : settings.protocol === 'anthropic' ? 'anthropic-messages-v2' : 'openai-chat-v2';
  return generationParametersSchema.parse({ version: 1, adapter, kind, settingsSha256: settingsDigest(settings, text), requestSha256: hash(input), items });
}

export function assertCachedGeneration(context: GenerationParameters | undefined, kind: 'image' | 'speech', originalSceneId: string | null, project: Project, targetId: string, size: ImageRequest['size'], settings: AISettings): void {
  if (!context) throw new Error('旧任务没有生成参数指纹，无法确认为匹配缓存；可另用普通核验关联并人工核对。');
  const saved = generationParametersSchema.parse(context);
  const target = project.scenes.find((scene) => scene.id === targetId);
  if (!target || saved.kind !== kind) throw new Error('目标分镜或任务类型不匹配。');
  const identity = { id: '00000000-0000-4000-8000-000000000001' };
  const request = kind === 'image'
    ? { ...identity, size, scenes: [{ sceneId: target.id, ...sceneImageInput(project, target) }] }
    : { ...identity, voice: project.speechOptions?.voice ?? '', speed: project.speechOptions?.speed ?? 1, scenes: [{ sceneId: target.id, text: target.text, ...(target.speaker && project.podcast?.enabled ? { voice: target.speaker === 'host' ? project.podcast.hostVoice : project.podcast.guestVoice } : {}) }] };
  const current = generationParameters(kind, request, settings);
  if (saved.settingsSha256 !== current.settingsSha256 || !saved.items.some((item) => item.sceneId === originalSceneId && item.inputSha256 === current.items[0].inputSha256)) throw new Error('当前素材要求、尺寸／音色／语速或模型配置已改变，未作为匹配缓存复用；可修复参数，或用普通关联另行人工核对。');
}

export function assertCachedText(context: GenerationParameters | undefined, raw: TextRecoveryRequest, settings: AISettings): void {
  if (!context) throw new Error('旧任务没有生成参数指纹，不能恢复为当前候选；原文件保留供人工查看。');
  const request = textRecoveryRequestSchema.parse(raw);
  const saved = generationParametersSchema.parse(context); const current = generationParameters(request.kind, request, settings);
  // 旧任务没有记录协议，仍按原来的配置字段核对，预览前提示人工核实。
  const sameSettings = saved.adapter === 'openai-compatible-v1-20261203'
    ? settings.thinkingStrategy !== 'off' && saved.settingsSha256 === settingsDigest(settings, false)
    : saved.adapter === current.adapter && saved.settingsSha256 === current.settingsSha256;
  if (saved.version !== current.version || saved.kind !== current.kind || !sameSettings || saved.requestSha256 !== current.requestSha256) throw new Error('当前原文、视频类别、补充要求或模型配置与历史任务不匹配，未恢复候选。');
}
