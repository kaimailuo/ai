import { BrowserWindow, nativeImage } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { animationHtml, animationSize, htmlAnimationSchema, type HTMLAnimation, type GeneratedAnimation } from '../shared/html-animation';
import { assertDiskBudget, DISK_RESERVE } from './resources';
import { resolveFfmpeg, runFfmpeg } from './exporter';
import { captureAnimationFrame } from './animation-capture';

/** 隔离窗口只加载本应用固定模板；逐帧静态布局后采集，不执行用户脚本。 */
export async function renderHtmlAnimation(raw: HTMLAnimation, parent: string, signal: AbortSignal): Promise<GeneratedAnimation> {
  const request = htmlAnimationSchema.parse(raw); signal.throwIfAborted();
  const { width, height } = animationSize(request.aspect); const frames = Math.round(request.duration * 30);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  await assertDiskBudget(parent, DISK_RESERVE + width * height * 4 * frames);
  const directory = await mkdtemp(path.join(parent, 'html-animation-'));
  let owner: BrowserWindow | undefined;
  try {
    owner = new BrowserWindow({ show: false, width, height, useContentSize: true,
      webPreferences: { partition: `html-animation-${randomUUID()}`, offscreen: { useSharedTexture: false }, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false, zoomFactor: 1, spellcheck: false },
    });
    owner.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    owner.webContents.on('will-navigate', (event) => event.preventDefault());
    owner.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    owner.webContents.session.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith('data:text/html;') }));
    owner.webContents.setFrameRate(30);
    const abort = () => { owner?.destroy(); };
    signal.addEventListener('abort', abort, { once: true });
    let preview = '';
    try {
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted();
        if (frame % 30 === 0) await assertDiskBudget(directory, DISK_RESERVE);
        await owner.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(animationHtml(request, frame))}`);
        signal.throwIfAborted();
        const contents = owner.webContents;
        const image = await captureAnimationFrame({
          capture: () => contents.capturePage({ x: 0, y: 0, width, height }),
          redraw: (ready) => {
            const paint = (_event: Electron.Event, _dirty: Electron.Rectangle, image: Electron.NativeImage) => {
              if (!image.isEmpty()) ready(nativeImage.createFromBuffer(image.toPNG()));
            };
            contents.on('paint', paint);
            try { contents.invalidate(); } catch (error) { contents.removeListener('paint', paint); throw error; }
            return () => { contents.removeListener('paint', paint); };
          },
        }, signal);
        if (image.isEmpty()) throw new Error('模板帧为空，未继续采集或编码。');
        const capture = image.toPNG();
        const png = await sharp(capture, { limitInputPixels: 8_000_000 }).resize(width, height).png().toBuffer();
        await writeFile(path.join(directory, `frame-${String(frame).padStart(4, '0')}.png`), png, { flag: 'wx', mode: 0o600 });
        if (frame === Math.floor(frames / 2)) preview = `data:image/jpeg;base64,${(await sharp(png).resize(640, 640, { fit: 'inside' }).jpeg().toBuffer()).toString('base64')}`;
      }
    } finally { signal.removeEventListener('abort', abort); if (!owner.isDestroyed()) owner.destroy(); }
    const binary = await resolveFfmpeg();
    await runFfmpeg(binary, ['-framerate', '30', '-i', 'frame-%04d.png', '-frames:v', String(frames), '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '2', '-maxrate', '12M', '-bufsize', '24M', '-movflags', '+faststart', 'animation.mp4'], { signal, cwd: directory, duration: frames / 30, progress() {} });
    signal.throwIfAborted();
    // 只保留最终本地素材，失败则清理本次独立目录。
    const file = `${directory}.mp4`; await rename(path.join(directory, 'animation.mp4'), file); await rm(directory, { recursive: true });
    return { path: file, duration: frames / 30, preview };
  } catch (error) { if (owner && !owner.isDestroyed()) owner.destroy(); await rm(directory, { recursive: true, force: true }); throw error; }
}
