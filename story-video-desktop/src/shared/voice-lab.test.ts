import test from 'node:test';
import assert from 'node:assert/strict';
import { addVoiceHistory, addVoiceProfile, activateVoiceProfile, emptyVoiceLab, mergeVoiceHistory, removeVoiceHistory, removeVoiceProfile, voiceLabSchema, type VoiceHistoryEntry, type VoiceProfile } from './voice-lab';

function profile(overrides: Partial<VoiceProfile> = {}): VoiceProfile {
  return {
    id: crypto.randomUUID(),
    name: '晨读女声',
    voice: 'local-morning',
    provider: '本地记录',
    language: 'zh-CN',
    samplePath: null,
    consentRecorded: true,
    notes: '仅用于本地试听记录。',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function history(overrides: Partial<VoiceHistoryEntry> = {}): VoiceHistoryEntry {
  return {
    id: crypto.randomUUID(),
    name: '本地配音.wav',
    path: '/tmp/本地配音.wav',
    voice: 'local-morning',
    provider: '本地记录',
    createdAt: new Date().toISOString(),
    manifestVersion: null,
    ...overrides,
  };
}

test('配音实验室资料可新增、启用并随项目结构往返', () => {
  const first = profile();
  const second = profile({ name: '暮桥男声', voice: 'local-evening' });
  const added = addVoiceProfile(addVoiceProfile(emptyVoiceLab, first), second);
  const active = activateVoiceProfile(added, second.id);
  const parsed = voiceLabSchema.parse(active);
  assert.equal(parsed.profiles.length, 2);
  assert.equal(parsed.activeProfileId, second.id);
  assert.equal(parsed.profiles[0].samplePath, null);
});

test('配音实验室拒绝重复音色标识并在移除当前资料时清空启用项', () => {
  const first = profile();
  const added = addVoiceProfile(emptyVoiceLab, first);
  assert.throws(() => addVoiceProfile(added, profile({ id: crypto.randomUUID() })), /音色标识已存在/);
  assert.deepEqual(removeVoiceProfile({ ...added, activeProfileId: first.id }, first.id), emptyVoiceLab);
});

test('配音实验室最多保留 30 个本地资料', () => {
  let lab = emptyVoiceLab;
  for (let i = 0; i < 30; i += 1) lab = addVoiceProfile(lab, profile({ id: crypto.randomUUID(), name: `音色 ${i + 1}`, voice: `voice-${i + 1}` }));
  assert.throws(() => addVoiceProfile(lab, profile({ id: crypto.randomUUID(), voice: 'voice-31' })), /最多保存 30/);
});

test('配音历史按路径去重、可移除并随项目结构往返', () => {
  const first = history();
  const added = addVoiceHistory(emptyVoiceLab, first);
  const parsed = voiceLabSchema.parse(added);
  assert.equal(parsed.history.length, 1);
  assert.equal(parsed.history[0].path, first.path);
  assert.throws(() => addVoiceHistory(added, history({ id: crypto.randomUUID() })), /已在配音历史/);
  assert.deepEqual(removeVoiceHistory(added, first.id), emptyVoiceLab);
});

test('配音历史最多保留 100 条', () => {
  let lab = emptyVoiceLab;
  for (let i = 0; i < 100; i += 1) lab = addVoiceHistory(lab, history({ id: crypto.randomUUID(), name: `配音-${i + 1}.wav`, path: `/tmp/配音-${i + 1}.wav` }));
  assert.throws(() => addVoiceHistory(lab, history({ id: crypto.randomUUID(), path: '/tmp/配音-101.wav' })), /最多保存 100/);
});

test('配音历史扫描结果明确导入时按路径去重并保护容量', () => {
  const first = history();
  const second = history({ id: crypto.randomUUID(), name: '第二条.mp3', path: '/tmp/第二条.mp3', manifestVersion: 'voicelab_manifest_v1' });
  const merged = mergeVoiceHistory(addVoiceHistory(emptyVoiceLab, first), [history({ id: crypto.randomUUID() }), second]);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 1);
  assert.equal(merged.lab.history.length, 2);
  assert.equal(merged.lab.history[1].manifestVersion, 'voicelab_manifest_v1');
});
