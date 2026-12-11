/** 单实例验证模板截帧恢复与真实渲染；不连接应用桥、不替换原生对话框。 */
import { app, BrowserWindow, nativeImage } from 'electron';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { captureAnimationFrame } from '../src/main/animation-capture';
import { renderHtmlAnimation } from '../src/main/html-animation';
import { animationHtml, animationSize, type HTMLAnimation } from '../src/shared/html-animation';
import { resolveFfmpeg } from '../src/main/exporter';

async function main() {
  const directory = path.resolve(process.argv[2]); await mkdir(directory, { recursive: false });
  const request: HTMLAnimation = { template: 'steps', aspect: 'landscape', title: '同一帧恢复核对', body: '准备素材\n核对画面\n确认输出', background: '#172033', accent: '#60a5fa', duration: 1 };
  const size = animationSize(request.aspect);
  const owner = new BrowserWindow({ show: false, ...size, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: { useSharedTexture: false }, backgroundThrottling: false } });
  let captures = 0; let paints = 0; let released = 0;
  try {
    await owner.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(animationHtml(request, 15))}`);
    const contents = owner.webContents;
    const frame = await captureAnimationFrame<Electron.NativeImage>({
      capture: async () => { captures++; throw new Error('UnknownVizError'); },
      redraw: ready => {
        const painted = (_event: Electron.Event, dirty: Electron.Rectangle, image: Electron.NativeImage) => {
          console.log(JSON.stringify({ paint: { dirty, empty: image.isEmpty(), size: image.getSize() } }));
          if (!image.isEmpty()) { paints++; ready(nativeImage.createFromBuffer(image.toPNG())); }
        };
        contents.on('paint', painted); contents.invalidate();
        return () => { released++; contents.removeListener('paint', painted); };
      },
    }, new AbortController().signal);
    assert.equal(captures, 1); assert.equal(paints, 1); assert.equal(released, 1);
    assert.equal(frame.isEmpty(), false);
    await writeFile(path.join(directory, '恢复后同一帧.png'), frame.toPNG(), { flag: 'wx' });
  } finally { owner.destroy(); }
  const encodes = []; const binary = await resolveFfmpeg();
  for (const [template, aspect] of [['list', 'portrait'], ['steps', 'landscape']] as const) {
    const result = await renderHtmlAnimation({ ...request, template, aspect }, path.join(directory, 'encoded'), new AbortController().signal);
    const decoded = await promisify(execFile)(binary, ['-nostdin', '-v', 'error', '-xerror', '-i', result.path, '-vf', 'scale=160:90', '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 2_000_000, timeout: 30000 });
    const bytesPerFrame = 160 * 90 * 3; assert.equal(decoded.stdout.length, bytesPerFrame * 30);
    assert.notDeepEqual(decoded.stdout.subarray(0, bytesPerFrame), decoded.stdout.subarray(29 * bytesPerFrame));
    encodes.push({ template, aspect, path: result.path, frames: 30, completeDecode: true, animationMoves: true });
  }
  const result = { recovery: { injectedVizFailures: 1, captures, realNewPaints: paints, released, actualImageCaptured: true }, encodes, bridgeInjection: false, internalIpc: false, actualNativeVizFailureReproduced: false };
  await writeFile(path.join(directory, '截帧恢复与实际编码.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(result, null, 2));
}
let host: BrowserWindow | undefined;
void app.whenReady().then(async () => { host = new BrowserWindow({ show: false }); await main(); }).then(() => { host?.destroy(); app.quit(); }).catch((error: unknown) => { console.error(error); process.exitCode = 1; host?.destroy(); app.quit(); });
