import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { alignmentLines, forcedAlignmentSchema, parseForcedAlignment } from '../shared/forced-alignment';
import { recognizedSrt } from '../shared/local-asr';
import { createProject } from '../shared/project';
import { importSubtitleText } from '../shared/subtitle-files';
import { compileProjectCaptions } from '../shared/captions';
import { createDemoWave } from './demo';
import { runForcedAlignment } from './forced-alignment';

const fixture = { start: 0, end: 3, tiers: { words: { type: 'IntervalTier', entries: [[0, 0.2, ''], [0.2, 0.9, '你好'], [0.9, 1.1, ''], [1.1, 1.8, '世界'], [1.8, 2, ''], [2, 2.7, '你好'], [2.7, 3, '']] }, phones: { type: 'IntervalTier', entries: [] } } };
test('MFA 稀疏 JSON 只取完整词边界，跨静音／重复词保留稿件行和标点，不改源项目', () => {
  const original = structuredClone(fixture); const result = parseForcedAlignment(fixture, 3, '你好，世界！\n你好。');
  assert.deepEqual(result, { wordCount: 3, cues: [{ start: 0.2, end: 1.8, text: '你好，世界！' }, { start: 2, end: 2.7, text: '你好。' }] });
  assert.deepEqual(fixture, original);
  const project = createProject(); project.scenes[0].duration = 3; const before = structuredClone(project);
  const candidate = importSubtitleText(project, recognizedSrt(result.cues), 'srt');
  assert.deepEqual(project, before); assert.equal(candidate.scenes[0].text, project.scenes[0].text);
  assert.deepEqual(compileProjectCaptions(candidate).map(({ startFrame, endFrame }) => [startFrame, endFrame]), [[6, 54], [60, 81]]);
});
test('MFA 缺字／多字／错序／词内换行／未知词和缺 words 拒绝，不猜正文或插值', () => {
  for (const transcript of ['你好世界', '你好世界你好多字', '世界你好你好', '你\n好世界你好']) assert.throws(() => parseForcedAlignment(fixture, 3, transcript), /不完全一致|词 内/);
  for (const label of ['<unk>', '[spn]', 'sil']) {
    const invalid = structuredClone(fixture); invalid.tiers.words.entries[1][2] = label;
    assert.throws(() => parseForcedAlignment(invalid, 3, '你好世界你好'));
  }
  assert.throws(() => parseForcedAlignment({ ...fixture, tiers: { phones: fixture.tiers.phones } }, 3, '你好世界你好'));
});
test('MFA 重叠／倒置／越界／非有限数／过短和音频范围错配均拒绝', () => {
  for (const entry of [[0.1, 0.8, '你好'], [0.2, 0.1, '你好'], [0.2, 5, '你好'], [NaN, 0.8, '你好'], [0.2, 0.201, '你好']]) {
    const invalid = structuredClone(fixture); invalid.tiers.words.entries[1] = entry;
    assert.throws(() => parseForcedAlignment(invalid, 3, '你好世界你好'));
  }
  for (const seconds of [NaN, 0.01, 61, 2]) assert.throws(() => parseForcedAlignment(fixture, seconds, '你好世界你好'));
  for (const text of ['', '。', '字'.repeat(181), '正文\u0000', '正文\u202e']) assert.throws(() => alignmentLines(text));
  assert.throws(() => forcedAlignmentSchema.parse({ engine: 'a', model: 'b', dictionary: 'c', audio: 'd', transcript: '稿件', extra: true }));
});
test('仅 MFA 适配协议：真实音频转码／独立根目录与参数、全片预览及源文件保护；不是模型准确度', { timeout: 15000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/forced-alignment-adapter-'));
  try {
    const engine = path.join(directory, '测试 MFA'); const dictionary = path.join(directory, '词典.dict'); const model = path.join(directory, '模型.zip'); const audio = path.join(directory, '源.wav'); const work = path.join(directory, 'work');
    await writeFile(audio, createDemoWave(3)); await writeFile(dictionary, '你好 n i h ao\n世界 sh i j ie'); await writeFile(model, 'test-only-not-a-model');
    const inputs = await Promise.all([audio, dictionary, model].map((file) => readFile(file)));
    await writeFile(engine, `#!${process.execPath}\nconst fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const args=process.argv.slice(2);assert.equal(args[0],'align_one');assert.deepEqual(args.slice(6),['--output_format','json','--no_tokenization']);const wave=fs.readFileSync(args[1]);assert.equal(wave.readUInt32LE(24),16000);assert.equal(wave.readUInt16LE(22),1);assert.equal(fs.readFileSync(args[2],'utf8'),'你好 世界！\\n你好。');assert.equal(process.env.MFA_ROOT_DIR,path.join(process.cwd(),'mfa'));assert.equal(process.env.HF_HUB_OFFLINE,'1');assert.equal(process.env.OPENBLAS_NUM_THREADS,'2');assert.equal(process.env.HF_TOKEN,undefined);assert.equal(process.env.GITHUB_TOKEN,undefined);fs.writeFileSync(args[5],JSON.stringify(${JSON.stringify(fixture)}));\n`); await chmod(engine, 0o700);
    const request = { engine, dictionary, model, audio, transcript: '你好 世界！\n你好。' };
    const result = await runForcedAlignment(request, work, new AbortController().signal);
    assert.equal(result.engine, 'mfa-align-one'); assert.equal(result.wordCount, 3); assert.equal(result.cues.length, 2); assert.equal(result.seconds, 3); assert.match(result.audioSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(await Promise.all([audio, dictionary, model].map((file) => readFile(file))), inputs); assert.deepEqual(await readdir(work), []);
    await assert.rejects(runForcedAlignment({ ...request, model: 'remote-model-name' }, work, new AbortController().signal), /明确选择/);
    await writeFile(engine, `#!${process.execPath}\nprocess.exit(2);\n`);
    await assert.rejects(runForcedAlignment(request, work, new AbortController().signal), /失败/); assert.deepEqual(await readdir(work), []);
    await writeFile(engine, `#!${process.execPath}\nconst fs=require('node:fs');fs.writeFileSync(process.argv[7],'{invalid json');\n`);
    await assert.rejects(runForcedAlignment(request, work, new AbortController().signal)); assert.deepEqual(await readdir(work), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('MFA 取消必须等待外部程序退出才清理；预取消不启动，延迟退出不提前释放', { timeout: 15000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/forced-alignment-cancel-'));
  try {
    const engine = path.join(directory, '延迟退出程序'); const model = path.join(directory, '模型.zip'); const dictionary = path.join(directory, '词典.dict'); const audio = path.join(directory, '源.wav'); const work = path.join(directory, 'work'); const ready = path.join(directory, 'ready'); const exited = path.join(directory, 'exited');
    await writeFile(audio, createDemoWave(3)); await writeFile(model, 'test-only'); await writeFile(dictionary, '你好 n i h ao');
    await writeFile(engine, `#!${process.execPath}\nconst fs=require('node:fs');process.on('SIGTERM',()=>{setTimeout(()=>{fs.writeFileSync(${JSON.stringify(exited)},'exit');process.exit(0);},200);});fs.writeFileSync(${JSON.stringify(ready)},process.cwd());setInterval(()=>{},1000);\n`); await chmod(engine, 0o700);
    const request = { engine, model, dictionary, audio, transcript: '你好' }; const preCancelled = new AbortController(); preCancelled.abort();
    await assert.rejects(runForcedAlignment(request, work, preCancelled.signal)); await assert.rejects(readFile(ready));
    const controller = new AbortController(); let settled = false;
    const promise = runForcedAlignment(request, work, controller.signal).finally(() => { settled = true; });
    const rejected = assert.rejects(promise); let working = '';
    for (let i = 0; i < 100 && !working; i++) { try { working = await readFile(ready, 'utf8'); } catch { await new Promise((resolve) => setTimeout(resolve, 20)); } }
    if (!working) { controller.abort(); await rejected; assert.fail('夹具未就绪'); }
    controller.abort(); assert.equal(settled, false); assert.ok((await readdir(working)).includes('input.wav'));
    await rejected; assert.equal(await readFile(exited, 'utf8'), 'exit'); assert.deepEqual(await readdir(work), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
