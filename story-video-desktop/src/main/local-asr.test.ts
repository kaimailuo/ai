import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseWhisperResult, recognizedSrt } from '../shared/local-asr';
import { createProject } from '../shared/project';
import { importSubtitleText } from '../shared/subtitle-files';
import { compileProjectCaptions } from '../shared/captions';
import { inspectLocalASRFiles, runLocalASR, scanLocalASRDirectory } from './local-asr';
import { createDemoWave } from './demo';

const fixture = { transcription: [{ text: '你好，世界', offsets: { from: 200, to: 2600 }, tokens: [{ text: '你好', offsets: { from: 200, to: 1000 } }, { text: '世界', offsets: { from: 1100, to: 2600 } }] }] };
test('本地程序与 GGML 模型重新检查只读文件状态，不启动外部程序', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-asr-inspection-'));
  try {
    const engine = path.join(directory, 'whisper-test'); const model = path.join(directory, 'model.bin');
    await writeFile(engine, '#!/bin/sh\nexit 0\n'); await chmod(engine, 0o700); await writeFile(model, 'test-model');
    assert.deepEqual(await inspectLocalASRFiles({ engine, model }), { engine: 'ready', model: 'ready', modelBytes: 10 });
    assert.deepEqual(await inspectLocalASRFiles({ engine: path.join(directory, 'missing'), model: path.join(directory, 'bad.txt') }), { engine: 'invalid', model: 'invalid' });
    assert.deepEqual(await inspectLocalASRFiles({ engine: '', model: '' }), { engine: 'missing', model: 'missing' });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('本地识别目录扫描只发现可执行程序与有效模型，不跟随链接或启动候选', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/local-asr-scan-'));
  try {
    const nested = path.join(directory, 'models'); await mkdir(nested);
    const engine = path.join(directory, 'whisper-cli-test'); const model = path.join(nested, 'model.bin'); const bad = path.join(nested, 'bad.bin');
    await writeFile(engine, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(path.join(directory, 'started'))}, 'bad');\n`); await chmod(engine, 0o700);
    await writeFile(model, 'valid-model'); await writeFile(bad, '');
    const result = await scanLocalASRDirectory(directory);
    assert.deepEqual(result.candidates.map((item) => [item.kind, item.path]).sort((a, b) => a[0].localeCompare(b[0])), [['engine', engine], ['model', model]]);
    assert.equal(result.candidates.some((item) => item.path === bad), false); assert.equal(result.warnings.length, 1); assert.match(result.warnings[0] ?? '', /1 项/); assert.deepEqual((await readdir(directory)).sort(), ['models', 'whisper-cli-test']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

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
