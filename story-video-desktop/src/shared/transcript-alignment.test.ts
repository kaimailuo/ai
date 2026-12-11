import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignTranscript } from './transcript-alignment';
import { recognizedSrt, type LocalASRResult } from './local-asr';
import { importSubtitleText } from './subtitle-files';
import { createProject } from './project';

const result: LocalASRResult = { engine: 'whisper.cpp', level: 'tokens', seconds: 9, elapsedMs: 1, audioSha256: '0'.repeat(64), cues: [
  { start: 0.2, end: 1.1, text: '你好' }, { start: 1.2, end: 2.2, text: '世界' },
  { start: 3.2, end: 4.1, text: '你好' }, { start: 4.2, end: 5.2, text: '世界' },
  { start: 6.2, end: 7.1, text: 'Good' }, { start: 7.2, end: 8.2, text: ' day' },
] };
test('稿件／重复歌词逐行匹配真实token边界，保留标点、跨静音且不估算时间', () => {
  const source = structuredClone(result);
  assert.deepEqual(alignTranscript(result, '你好，世界！\n\n你好世界\nGOOD DAY.'), [
    { start: 0.2, end: 2.2, text: '你好，世界！' }, { start: 3.2, end: 5.2, text: '你好世界' }, { start: 6.2, end: 8.2, text: 'GOOD DAY.' },
  ]); assert.deepEqual(result, source);
  for (const text of ['你好世界\nGOOD DAY.', '你好世界\n你好朋友\nGood day', 'Good day\n你好世界\n你好世界', '你\n好世界你好世界Good day']) assert.throws(() => alignTranscript(result, text), /不完全一致|token 内/);
});
test('无真实token、非法偏移和无法分行内容明确拒绝，不生成近似字幕', () => {
  const text = '你好世界你好世界Good day';
  assert.throws(() => alignTranscript({ ...result, level: 'segments' }, text), /token/);
  assert.throws(() => alignTranscript({ ...result, cues: [{ start: 0, end: 10, text }] }, text), /越界/);
  assert.throws(() => alignTranscript({ ...result, cues: [{ start: NaN, end: 1, text }] }, text), /时间戳/);
  assert.throws(() => alignTranscript(result, '。\n'), /正文/); assert.throws(() => alignTranscript(result, '字'.repeat(181)), /180/);
});
test('真实边界经既有字幕预览导入后保留配音稿，未采用时不修改项目', () => {
  const project = createProject(); project.scenes[0].duration = 9; project.scenes[0].text = '原配音稿'; const original = structuredClone(project);
  const cues = alignTranscript(result, '你好世界\n你好世界\nGood day'); const candidate = importSubtitleText(project, recognizedSrt(cues), 'srt');
  assert.deepEqual(project, original); assert.equal(candidate.scenes[0].text, '原配音稿'); assert.equal(candidate.scenes[0].subtitleTimeline!.cues.length, 3);
});
