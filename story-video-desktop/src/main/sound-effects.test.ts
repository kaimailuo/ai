import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createProject, projectSchema } from '../shared/project';
import { packageProject, readProjectFile } from './project-package';
import { renderAudioPreview } from './audio/preview';
import { exportVideo, resolveFfmpeg } from './exporter';
import sharp from 'sharp';
import { pcmTone } from '../../scripts/helpers/mock-speech';
import { audioWindow, decodeAudio } from '../../scripts/helpers/check-speech-audio';

async function fixture(action: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.resolve('artifacts/sound-effects-unit-'));
  try { await action(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('单镜音效按起点、音量和淡化进入试听混音，旧项目仍可解析', { timeout: 30000 }, async () => {
  await fixture(async (directory) => {
    const effectPath = path.join(directory, '提示音.wav'); await writeFile(effectPath, pcmTone(3, 880));
    const project = createProject(); project.captions = false; project.scenes = [{
      ...project.scenes[0], duration: 3, imagePath: null,
      soundEffects: [{ id: crypto.randomUUID(), path: effectPath, start: 0.75, volume: 0.8, fadeIn: 0.2, fadeOut: 0.2 }],
    }];
    const preview = await renderAudioPreview(project, directory, new AbortController().signal);
    const audio = await decodeAudio(await resolveFfmpeg(), preview.file);
    assert.ok(audioWindow(audio, 0.05, 0.65, 880).rms < 0.002, '音效起点前保持静音');
    const middle = audioWindow(audio, 1.05, 1.25, 880);
    assert.ok(middle.amplitude > 0.05, '音效中段按音量进入混音');
    assert.ok(audioWindow(audio, 0.77, 0.84, 880).amplitude < middle.amplitude / 2, '音效淡入生效');
    assert.ok(audioWindow(audio, 2.94, 2.99, 880).amplitude < middle.amplitude / 2, '音效淡出生效');
    const legacy = projectSchema.parse({ ...project, scenes: [{ ...project.scenes[0], soundEffects: undefined }] });
    assert.equal(legacy.scenes[0].soundEffects, undefined, '旧项目缺少音效字段时保持兼容');
  });
});

test('只有短音效时按实际片尾淡出，试听和 MP4 补齐全片静音', { timeout: 30000 }, async () => {
  await fixture(async (directory) => {
    const effectPath = path.join(directory, '短音效.wav');
    const imagePath = path.join(directory, '背景.png');
    const outputPath = path.join(directory, '短音效.mp4');
    await writeFile(effectPath, pcmTone(0.4, 660));
    await sharp({ create: { width: 160, height: 160, channels: 3, background: '#123456' } }).png().toFile(imagePath);
    const project = createProject();
    project.captions = false;
    project.scenes = [{ ...project.scenes[0], imagePath, duration: 3,
      soundEffects: [{ id: crypto.randomUUID(), path: effectPath, start: 0.25, volume: 1, fadeOut: 0.2 }],
    }];
    const signal = new AbortController().signal;
    const binary = await resolveFfmpeg();
    const preview = await renderAudioPreview(project, directory, signal);
    const audio = await decodeAudio(binary, preview.file);
    const middle = audioWindow(audio, 0.3, 0.43, 660).amplitude;
    assert.ok(middle > 0.05);
    assert.ok(audioWindow(audio, 0.615, 0.645, 660).amplitude < middle / 4);
    assert.ok(audioWindow(audio, 2.95, 3).rms < 0.001);
    await exportVideo({ project, outputPath, size: { width: 160, height: 160 }, signal, onProgress() {} });
    assert.deepEqual(await decodeAudio(binary, outputPath), audio);
  });
});

test('音效素材进入项目包并在迁移后重开，越界起点拒绝检查', async () => {
  await fixture(async (directory) => {
    const effectPath = path.join(directory, '音效.wav'); await writeFile(effectPath, pcmTone(0.4, 660));
    const project = createProject(); project.captions = false; project.scenes[0].soundEffects = [{ id: crypto.randomUUID(), path: effectPath, start: 0, volume: 1, fadeIn: 0, fadeOut: 0 }];
    const output = await packageProject(project, directory, { signal: new AbortController().signal });
    const reopened = await readProjectFile(output);
    assert.ok(reopened.scenes[0].soundEffects?.[0].path.includes('/assets/'));
    assert.equal(reopened.scenes[0].soundEffects?.[0].volume, 1);
    const invalid = structuredClone(project); invalid.scenes[0].soundEffects![0].start = invalid.scenes[0].duration;
    await assert.rejects(renderAudioPreview(invalid, directory, new AbortController().signal), /音效起点超过镜头时长/);
    assert.equal(await readFile(effectPath).then((buffer) => buffer.length > 44), true);
  });
});
