/** 真实 Electron 固定模板采集／FFmpeg 验证，不连接应用 IPC 或既有桌面档案。 */
import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderHtmlAnimation } from '../src/main/html-animation';
import { animationHtml, type HTMLAnimation } from '../src/shared/html-animation';
import { resolveFfmpeg, exportVideo } from '../src/main/exporter';
import { createProject } from '../src/shared/project';

async function main() {
  const directory = path.resolve(process.argv[2]); await mkdir(directory, { recursive: true });
  const request: HTMLAnimation = { template: 'title', title: '固定模板验收', body: '<script>不会执行</script>', background: '#172033', accent: '#60a5fa', duration: 1, aspect: 'landscape' };
  assert.ok(!animationHtml(request, 15).includes('<script>')); assert.ok(animationHtml(request, 15).includes('&lt;script&gt;'));
  const source = await renderHtmlAnimation(request, path.join(directory, 'generated'), new AbortController().signal);
  const binary = await resolveFfmpeg(); const run = promisify(execFile);
  const frames = (await run(binary, ['-v', 'error', '-xerror', '-i', source.path, '-vf', 'scale=320:180', '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 8_000_000 })).stdout;
  const frameSize = 320 * 180 * 3; assert.equal(frames.length, frameSize * 30); assert.notDeepEqual(frames.subarray(0, frameSize), frames.subarray(frameSize * 20, frameSize * 21));
  assert.ok(frames.subarray(frameSize * 20, frameSize * 21).some((value) => value > 180), '实际标题／强调条存在');
  const project = createProject(); project.captions = false; project.transition = 'cut'; project.bgmPath = null;
  project.scenes = [{ ...project.scenes[0], imagePath: null, motion: 'still', duration: 1, video: { path: source.path, start: 0, volume: 0, speed: 1 } }];
  const outputPath = path.join(directory, '模板正式合成.mp4'); await exportVideo({ project, outputPath, size: { width: 320, height: 180 }, signal: new AbortController().signal, onProgress() {} });
  await run(binary, ['-v', 'error', '-xerror', '-i', outputPath, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-']);
  const controller = new AbortController(); const pending = renderHtmlAnimation({ ...request, duration: 10 }, path.join(directory, 'cancelled'), controller.signal);
  const timer = setTimeout(() => controller.abort(), 150); try { await assert.rejects(pending); } finally { clearTimeout(timer); }
  assert.deepEqual(await readdir(path.join(directory, 'cancelled')), []);
  await writeFile(path.join(directory, '真实HTML采集结果.json'), JSON.stringify({ source: source.path, outputPath, frames: 30, width: 1280, height: 720, staticHtmlEscaped: true, movingFramesDiffer: true, muxVideoAndAudioDecoded: true, cancelledDirectoryEmpty: true, desktopWorkflowTested: false }, null, 2), { flag: 'wx' });
}
// 保持真实宿主窗口，避免独立检查最后一个采集窗口销毁触发默认退出。
let host: BrowserWindow | undefined;
void app.whenReady().then(async () => { host = new BrowserWindow({ show: false, webPreferences: { sandbox: true, nodeIntegration: false } }); await main(); }).then(() => { host?.destroy(); app.quit(); }).catch(async (error: unknown) => {
  console.error(error); process.exitCode = 1;
  await writeFile(path.resolve(process.argv[2], '失败.txt'), String(error)).catch(() => undefined); host?.destroy(); app.quit();
});
