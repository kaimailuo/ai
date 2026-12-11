import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDemo } from './demo';
import { exportVideo, resolveFfmpeg } from './exporter';
import { renderAudioPreview } from './audio/preview';
import { defaultAudioEdit } from '../shared/audio-edit';
import { projectSchema, type Project } from '../shared/project';
import { applyProductionPlan, applyProductionReview, productionInput, productionOutputSnapshot, productionReviewSnapshot, productionReviewState } from '../shared/production';
import { pcmTone } from '../../scripts/helpers/mock-speech';
import { audioWindow, decodeAudio } from '../../scripts/helpers/check-speech-audio';

async function fixture(run: (directory: string, project: Project, audio: string) => Promise<void>) {
  const directory = await mkdtemp(path.resolve('artifacts/audio-edit-'));
  try {
    const project = await createDemo(path.join(directory, '原媒体'));
    project.scenes = [{ ...project.scenes[0], duration: 4, motion: 'still' }]; project.captions = false; project.transition = 'cut';
    const buffer = pcmTone(4, 220); const tail = pcmTone(2, 880); tail.subarray(44).copy(buffer, 44 + 2 * 24000 * 2);
    const audio = path.join(directory, '先低后高.wav'); await writeFile(audio, buffer);
    project.narrationPath = audio; project.bgmPath = null; project.audioEdit = structuredClone(defaultAudioEdit);
    await run(directory, project, audio);
  } finally { await rm(directory, { recursive: true, force: true }); }
}

test('全片裁切与淡化的整轨试听和真实 MP4 解码一致，原始音频保持', { timeout: 30000 }, async () => {
  await fixture(async (directory, project, source) => {
    const before = await readFile(source); const binary = await resolveFfmpeg();
    project.audioEdit!.narration = { start: 2, end: 4, fadeIn: 1, fadeOut: 1 }; project.scenes[0].duration = 2;
    const preview = await renderAudioPreview(project, directory, new AbortController().signal);
    const output = path.join(directory, '音轨成片.mp4');
    await exportVideo({ project, outputPath: output, signal: new AbortController().signal, size: { width: 160, height: 284 }, onProgress() {} });
    const a = await decodeAudio(binary, preview.file); const b = await decodeAudio(binary, output);
    for (const samples of [a, b]) {
      const middle = audioWindow(samples, 0.8, 1.0, 880);
      assert.ok(middle.amplitude > 0.1); assert.ok(audioWindow(samples, 0.8, 1.0, 220).amplitude < 0.005);
      assert.ok(audioWindow(samples, 0.01, 0.08).rms < middle.rms / 5); assert.ok(audioWindow(samples, 1.92, 1.99).rms < middle.rms / 5);
    }
    assert.equal(a.length, b.length);
    let difference = 0; for (let i = 0; i < a.length; i++) difference += (a[i] - b[i]) ** 2;
    assert.ok(Math.sqrt(difference / a.length) < 0.001, '试听与成片使用同一混音参数');
    assert.deepEqual(await readFile(source), before);
  });
});

test('背景音乐先裁切再循环，关闭循环后补静音；越界失败和取消不覆盖旧输出或留试听临时目录', { timeout: 30000 }, async () => {
  await fixture(async (directory, project, source) => {
    const binary = await resolveFfmpeg(); project.narrationPath = null; project.bgmPath = source; project.bgmVolume = 1;
    project.audioEdit!.bgm = { start: 2, end: 2.5, fadeIn: 0, fadeOut: 0 };
    const looping = await renderAudioPreview(project, directory, new AbortController().signal); const a = await decodeAudio(binary, looping.file);
    assert.ok(audioWindow(a, 3.1, 3.4, 880).amplitude > 0.1); assert.ok(audioWindow(a, 3.1, 3.4, 220).amplitude < 0.005);
    project.audioEdit!.bgmLoop = false;
    const once = await renderAudioPreview(project, directory, new AbortController().signal); const b = await decodeAudio(binary, once.file);
    assert.ok(audioWindow(b, 0.1, 0.3, 880).amplitude > 0.1); assert.ok(audioWindow(b, 1, 2).rms < 0.001);
    const before = await readdir(directory); project.audioEdit!.bgm = { start: 20, end: 21, fadeIn: 0, fadeOut: 0 };
    await assert.rejects(renderAudioPreview(project, directory, new AbortController().signal), /没有可播放/);
    assert.deepEqual(await readdir(directory), before);
    const output = path.join(directory, '旧成片.mp4'); await writeFile(output, '旧文件');
    await assert.rejects(exportVideo({ project, outputPath: output, signal: new AbortController().signal, size: { width: 160, height: 284 }, onProgress() {} }), /没有可播放/);
    assert.equal(await readFile(output, 'utf8'), '旧文件');
    const controller = new AbortController(); controller.abort();
    await assert.rejects(renderAudioPreview(project, directory, controller.signal));
    assert.ok(!(await readdir(directory)).some((file) => file.startsWith('.yingxu-export-')));
  });
});

test('音轨参数随项目往返，改动使配音及下游审核／输出过期，保持分镜和图片批准', async () => {
  await fixture(async (_directory, project) => {
    let planned = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    for (const stage of ['storyboard', 'images', 'speech', 'captions', 'export'] as const) {
      planned = applyProductionReview(planned, stage, { id: randomUUID(), approvedAt: new Date().toISOString(), snapshot: productionReviewSnapshot(planned, stage) });
    }
    const before = productionOutputSnapshot(planned); planned.audioEdit!.narration.fadeIn = 1;
    const reopened = projectSchema.parse(JSON.parse(JSON.stringify(planned)));
    assert.equal(reopened.audioEdit!.narration.fadeIn, 1);
    assert.equal(productionReviewState(reopened, 'storyboard'), 'approved'); assert.equal(productionReviewState(reopened, 'images'), 'approved');
    for (const stage of ['speech', 'captions', 'export'] as const) assert.equal(productionReviewState(reopened, stage), 'stale');
    assert.notEqual(productionOutputSnapshot(reopened), before);
  });
});
