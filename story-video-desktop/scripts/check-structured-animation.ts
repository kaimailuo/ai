/** 独立固定模板窗口，不连接应用桥／IPC；保留真实边界、PNG 与四个实际编码结果。 */
import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { animationHtml, animationSize, type HTMLAnimation } from '../src/shared/html-animation';
import { renderHtmlAnimation } from '../src/main/html-animation';
import { resolveFfmpeg } from '../src/main/exporter';

async function main() {
  const directory = path.resolve(process.argv[2]); await mkdir(directory, { recursive: false });
  const layouts: unknown[] = []; const encodes: unknown[] = []; const binary = await resolveFfmpeg(); const run = promisify(execFile);
  for (const template of ['list', 'steps'] as const) for (const aspect of ['portrait', 'landscape'] as const) {
    const size = animationSize(aspect); const owner = new BrowserWindow({ show: false, ...size, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true } });
    try {
      for (const [name, title, body] of [
        ['short', '要点与步骤', '收集素材\n核对内容\n明确制作'],
        ['maximum', '标题'.repeat(40), Array.from({ length: 6 }, (_, i) => `${i + 1} ${'正文'.repeat(18)}`).join('\n')],
        ['escaped', '<标题>&', '第一项 <script>不执行</script>\n第二项 & 引语'],
      ] as const) {
        const request: HTMLAnimation = { template, aspect, title, body, background: '#172033', accent: '#60a5fa', duration: 1 };
        for (const frame of [0, 15, 29]) {
          await owner.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(animationHtml(request, frame))}`);
          const bounds = await owner.webContents.executeJavaScript(`(() => [...document.querySelectorAll('h1,.row,.row p')].map(e => { const r=e.getBoundingClientRect();return {tag:e.tagName,left:r.left,right:r.right,top:r.top,bottom:r.bottom,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth}; }))()`) as { left: number; right: number; top: number; bottom: number; clientWidth: number; scrollWidth: number }[];
          assert.ok(bounds.every((r) => r.left >= 60 && r.right <= size.width - 40 && r.top >= 60 && r.bottom <= size.height - 60 && r.scrollWidth <= r.clientWidth), `${template}/${aspect}/${name}/${frame}: ${JSON.stringify(bounds)}`);
          layouts.push({ template, aspect, name, frame, bounds });
          if (name === 'maximum' && frame === 29) await writeFile(path.join(directory, `${template}-${aspect}.png`), (await owner.webContents.capturePage()).toPNG(), { flag: 'wx' });
        }
        if (name === 'maximum') {
          const source = await renderHtmlAnimation(request, path.join(directory, 'encoded'), new AbortController().signal);
          const frames = (await run(binary, ['-v', 'error', '-xerror', '-i', source.path, '-vf', 'scale=160:90', '-an', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer', maxBuffer: 2_000_000 })).stdout;
          const frameSize = 160 * 90 * 3; assert.equal(frames.length, frameSize * 30);
          assert.notDeepEqual(frames.subarray(0, frameSize), frames.subarray(frameSize * 29));
          assert.ok(frames.subarray(frameSize * 29).some((value) => value > 180));
          encodes.push({ template, aspect, path: source.path, frames: 30, completeDecode: true, movingFramesDiffer: true });
        }
      }
    } finally { owner.destroy(); }
  }
  await writeFile(path.join(directory, '结构模板验收.json'), JSON.stringify({ layouts, encodes, desktopAdoptionTested: false, note: '独立固定模板采集，DOM仅只读布局，无应用桥／IPC；不覆盖V84历史综合桌面失败。' }, null, 2), { flag: 'wx' });
}
let host: BrowserWindow | undefined;
void app.whenReady().then(async () => { host = new BrowserWindow({ show: false }); await main(); }).then(() => { host?.destroy(); app.quit(); }).catch((cause: unknown) => { console.error(cause); process.exitCode = 1; host?.destroy(); app.quit(); });
