import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePodcastScript, podcastSchema, podcastScript, speechVoiceForSpeaker } from './podcast';

test('双人播客按标签或交替规则解析，并保留角色顺序', () => {
  const scenes = parsePodcastScript('主持人：开场\n主讲人: 这里是正文\n没有标签的一段');
  assert.deepEqual(scenes, [
    { speaker: 'host', text: '开场' },
    { speaker: 'guest', text: '这里是正文' },
    { speaker: 'host', text: '没有标签的一段' },
  ]);
  assert.equal(podcastScript(scenes), '主持人：开场\n主讲人：这里是正文\n主持人：没有标签的一段');
});

test('双人播客要求两种角色，voice 映射遵守启用状态', () => {
  assert.throws(() => parsePodcastScript('只有一段'), /主持人和主讲人/);
  const podcast = podcastSchema.parse({ enabled: true, hostVoice: 'host-v', guestVoice: 'guest-v', coverMode: 'single' });
  assert.equal(speechVoiceForSpeaker('host', { voice: 'fallback' }, podcast), 'host-v');
  assert.equal(speechVoiceForSpeaker('guest', { voice: 'fallback' }, podcast), 'guest-v');
  assert.equal(speechVoiceForSpeaker(undefined, { voice: 'fallback' }, { ...podcast, enabled: false }), 'fallback');
});
