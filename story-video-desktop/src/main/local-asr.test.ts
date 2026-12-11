import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseWhisperResult, recognizedSrt } from '../shared/local-asr';
import { createProject } from '../shared/project';
import { importSubtitleText } from '../shared/subtitle-files';
import { compileProjectCaptions } from '../shared/captions';
import { runLocalASR } from './local-asr';
import { createDemoWave } from './demo';

const fixture = { transcription: [{ text: '你好，世界', offsets: { from: 200, to: 2600 }, tokens: [{ text: '你好', offsets: { from: 200, to: 1000 } }, { text: '世界', offsets: { from: 1100, to: 2600 } }] }] };
test('whisper.cpp 实际字段结构转换句段／token偏移，明确采用跨镜字幕且不改原稿；缺失／重叠／越界不估算', () => {
  const segments = parseWhisperResult(fixture, 3, 'segments'); const tokens = parseWhisperResult(fixture, 3, 'tokens');
  assert.deepEqual(segments, [{ text: '你好，世界', start: 0.2, end: 2.6 }]); assert.equal(tokens.length, 2);
  const project = createProject(); project.scenes = [{ ...project.scenes[0], duration: 1 }, { ...project.scenes[0], id: 'next', duration: 2 }]; const original = JSON.stringify(project);
  const adopted = importSubtitleText(project, recognizedSrt(tokens), 'srt');
  assert.deepEqual(compileProjectCaptions(adopted).map(({ startFrame, endFrame }) => [startFrame, endFrame]), [[6, 30], [33, 78]]);
  assert.equal(JSON.stringify(project), original); assert.equal(adopted.scenes[0].text, project.scenes[0].text);
  assert.throws(() => parseWhisperResult({ transcription: [{ text: '无 token', offsets: { from: 0, to: 1000 } }] }, 3, 'tokens'), /没有返回/);
  assert.throws(() => parseWhisperResult(fixture, 2, 'segments'), /越界/);
  assert.throws(() => parseWhisperResult({ transcription: [{ text: '过短', offsets: { from: 0, to: 1 } }] }, 3, 'segments'), /过短/);
  const overlap = structuredClone(fixture); overlap.transcription[0].tokens[1].offsets.from = 500; assert.throws(() => parseWhisperResult(overlap, 3, 'tokens'), /重叠/);
  const officialShape = { transcription: [{ text: '正文', offsets: { from: 0, to: 2000 }, tokens: [{ text: '[_BEG_]' }, { text: '[正文]', offsets: { from: 0, to: 2000 } }, { text: '[_EOT_]' }] }] };
  assert.equal(parseWhisperResult(officialShape, 3, 'segments')[0].text, '正文');
  assert.deepEqual(parseWhisperResult(officialShape, 3, 'tokens'), [{ text: '[正文]', start: 0, end: 2 }]);
  assert.throws(() => parseWhisperResult({ transcription: [{ text: '缺偏移', offsets: { from: 0, to: 2000 }, tokens: [{ text: '缺偏移' }] }] }, 3, 'tokens'), /没有返回/);
});

test('仅适配器协议验证：真实音频转16k／本地子进程参数／取消清理，不是模型识别准确度验收', { timeout: 15000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-asr-adapter-'));
  try {
    const engine = path.join(directory, '仅测试程序'); const model = path.join(directory, '仅协议测试.bin'); const audio = path.join(directory, '真实PCM.wav'); const work = path.join(directory, 'work');
    await writeFile(audio, createDemoWave(3)); const original = await readFile(audio); await writeFile(model, 'test-only-not-a-model');
    await writeFile(engine, `#!${process.execPath}\nconst fs=require('node:fs'); const args=process.argv.slice(2); const at=(key)=>args[args.indexOf(key)+1]; const bytes=fs.readFileSync(at('-f')); if(bytes.readUInt32LE(24)!==16000||bytes.readUInt16LE(22)!==1||!args.includes('-ojf')||at('-t')!=='2')process.exit(3); fs.writeFileSync(at('-of')+'.json',JSON.stringify(${JSON.stringify(fixture)}));\n`); await chmod(engine, 0o700);
    const result = await runLocalASR({ engine, model, audio, language: 'zh', level: 'tokens' }, work, new AbortController().signal);
    assert.equal(result.seconds, 3); assert.equal(result.cues.length, 2); assert.match(result.audioSha256, /^[a-f0-9]{64}$/); assert.deepEqual(await readFile(audio), original); assert.deepEqual(await readdir(work), []);
    await writeFile(engine, `#!${process.execPath}\nsetInterval(()=>{},1000);\n`);
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 500);
    try { await assert.rejects(runLocalASR({ engine, model, audio, language: 'zh', level: 'segments' }, work, controller.signal)); } finally { clearTimeout(timer); }
    assert.deepEqual(await readdir(work), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
