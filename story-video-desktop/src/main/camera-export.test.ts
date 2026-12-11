import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createProject } from '../shared/project';
import { cameraAt } from '../shared/camera';
import { exportVideo, resolveFfmpeg } from './exporter';
import { defaultCaptionStyle } from '../shared/caption-style';

const size = { width: 320, height: 180 };
async function frames(file: string): Promise<Buffer> {
  return (await promisify(execFile)(await resolveFfmpeg(), ['-v', 'error', '-xerror', '-i', file, '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 20_000_000 })).stdout;
}
function pixel(data: Buffer, frame: number): number[] {
  const offset = ((frame * size.height + 90) * size.width + 160) * 3;
  return [...data.subarray(offset, offset + 3)];
}
test('自定义平移缩放真实 MP4 的起中末采样与共用游标数学一致，旧镜头仍兼容', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/camera-unit-'));
  try {
    const buffer = Buffer.alloc(size.width * size.height * 3);
    for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) buffer[(y * size.width + x) * 3] = Math.round(x / (size.width - 1) * 255);
    const image = path.join(directory, '渐变.png'); await sharp(buffer, { raw: { ...size, channels: 3 } }).png().toFile(image);
    const project = createProject(); project.transition = 'cut'; project.captions = false; project.scenes[0] = { ...project.scenes[0], imagePath: image, duration: 1, camera: { from: { zoom: 1.1, x: 0, y: 0 }, to: { zoom: 1.5, x: 1, y: 1 } } };
    const output = path.join(directory, '运镜.mp4');
    await exportVideo({ project, outputPath: output, size, signal: new AbortController().signal, onProgress() {} });
    const data = await frames(output); assert.equal(data.length, 30 * size.width * size.height * 3);
    for (const frame of [0, 15, 29]) {
      const camera = cameraAt(project.scenes[0].camera!, frame, 30);
      const expected = ((size.width - size.width / camera.zoom) * camera.x + 160 / camera.zoom) / (size.width - 1) * 255;
      assert.ok(Math.abs(pixel(data, frame)[0] - expected) < 6, `第 ${frame} 帧 ${pixel(data, frame)[0]} vs ${expected}`);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('真实尾帧叠化保留60帧时间轴，边界像素混合及相邻缓存依赖正确', { timeout: 30000 }, async () => {
  const directory = await mkdtemp(path.resolve('artifacts/dissolve-unit-'));
  try {
    const red = path.join(directory, '红.png'); const blue = path.join(directory, '蓝.png');
    for (const [file, background] of [[red, '#ff0000'], [blue, '#0000ff']]) await sharp({ create: { ...size, channels: 3, background } }).png().toFile(file);
    const project = createProject(); project.transition = 'dissolve'; project.captions = false;
    project.scenes = [red, blue].map((imagePath, index) => ({ ...project.scenes[0], id: `transition-${index}`, imagePath, motion: 'still', duration: 1 }));
    const output = path.join(directory, '叠化.mp4');
    async function render() {
      const events: string[] = []; await exportVideo({ project, outputPath: output, size, signal: new AbortController().signal, cacheDirectory: path.join(directory, '缓存'), onCache: (event) => events.push(event.result), onProgress() {} }); return events;
    }
    assert.deepEqual(await render(), ['saved', 'saved']); const data = await frames(output);
    assert.equal(data.length, 60 * size.width * size.height * 3);
    assert.ok(pixel(data, 29)[0] > 240 && pixel(data, 29)[2] < 10);
    assert.ok(pixel(data, 30)[0] > 240 && pixel(data, 30)[2] < 10);
    const middle = pixel(data, 34); assert.ok(middle[0] > 60 && middle[2] > 60, `叠化中间像素 ${middle}`);
    assert.ok(pixel(data, 39)[0] < 10 && pixel(data, 39)[2] > 240);
    assert.deepEqual(await render(), ['reused', 'reused']);
    await sharp({ create: { ...size, channels: 3, background: '#00ff00' } }).png().toFile(red);
    assert.deepEqual(await render(), ['saved', 'saved']);
    const changed = await frames(output); assert.ok(pixel(changed, 30)[1] > 240 && pixel(changed, 30)[0] < 10);
    project.captions = true; project.captionStyle = { ...defaultCaptionStyle, color: '#ff0000', position: 'top' };
    project.scenes[0].text = '前镜字幕'; project.scenes[1].text = '无字幕';
    project.scenes[1].subtitleTimeline = { sourceText: '无字幕', sourceMode: 'global', sourceSpeechId: null, timing: 'manual', cues: [] };
    await render(); const captioned = await frames(output);
    function redCaption(frame: number) { let count = 0; for (let y = 0; y < 90; y++) for (let x = 0; x < 320; x++) { const offset = ((frame * 180 + y) * 320 + x) * 3; if (captioned[offset] > 180 && captioned[offset + 1] < 80 && captioned[offset + 2] < 80) count++; } return count; }
    assert.ok(redCaption(29) > 20); assert.ok(redCaption(30) < 5, '前镜字幕不能随尾帧泄漏到后镜');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
