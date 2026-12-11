/** 独立 Electron 检查固定模板的实际 DOM 边界，并编码四种模板／比例组合。 */
import { app, BrowserWindow } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { animationHtml, animationSize, htmlAnimationSchema, type HTMLAnimation } from '../src/shared/html-animation';
import { renderHtmlAnimation } from '../src/main/html-animation';
import { resolveFfmpeg } from '../src/main/exporter';

async function main() {
  const directory = path.resolve(process.argv[2]); await mkdir(directory, { recursive: true });
  const results: unknown[] = []; const encodes: unknown[] = [];
  const binary = await resolveFfmpeg();
  for (const template of ['title', 'quote'] as const) for (const aspect of ['portrait', 'landscape'] as const) {
    const size = animationSize(aspect);
    const window = new BrowserWindow({ show: false, ...size, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true } });
    try {
      for (const [name, title, body] of [['short', '可读标题', '段落正文'], ['maximum', '标题'.repeat(40), '正文'.repeat(120)], ['multiline', '逐行\n标题', '第一段\n第二段\n第三段']] as const) {
        const request: HTMLAnimation = { template, aspect, title, body, background: '#172033', accent: '#60a5fa', duration: 1 };
        for (const frame of [0, 15, 29]) {
          await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(animationHtml(request, frame))}`);
          const bounds = await window.webContents.executeJavaScript(`(() => [...document.querySelectorAll('h1,p')].map(e => {const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth,font:getComputedStyle(e).fontSize}}))()` ) as { left: number; right: number; top: number; bottom: number; clientWidth: number; scrollWidth: number; font: string }[];
          assert.ok(bounds.every(r => r.left >= 60 && r.right <= size.width - 60 && r.top >= 60 && r.bottom <= size.height - 60 && r.scrollWidth <= r.clientWidth), `${template}/${aspect}/${name}/${frame}: ${JSON.stringify(bounds)}`);
          results.push({ template, aspect, name, frame, bounds });
          if (name === 'maximum' && frame === 15) await writeFile(path.join(directory, `${template}-${aspect}.png`), (await window.webContents.capturePage()).toPNG(), { flag: 'wx' });
        }
        if (name === 'maximum') {
          const source = await renderHtmlAnimation(request, path.join(directory, 'encoded'), new AbortController().signal);
          await promisify(execFile)(binary, ['-v', 'error', '-xerror', '-i', source.path, '-map', '0:v:0', '-f', 'null', '-']);
          encodes.push({ template, aspect, file: source.path, completeDecode: true });
        }
      }
      assert.equal(htmlAnimationSchema.safeParse({ template, aspect, title: '标题', body: '\n'.repeat(200), background: '#172033', accent: '#60a5fa', duration: 1 }).success, false);
    } finally { window.destroy(); }
  }
  await writeFile(path.join(directory, '真实模板布局结果.json'), JSON.stringify({ results, encodes, excessiveNewlinesRejected: true, note: '固定模板测试窗口，executeJavaScript只读取布局；不连接应用桌面桥或IPC。字体仅本机验证。' }, null, 2), { flag: 'wx' });
}
let host: BrowserWindow | undefined;
void app.whenReady().then(async () => { host = new BrowserWindow({ show: false }); await main(); }).then(() => { host?.destroy(); app.quit(); }).catch(async (error: unknown) => {
  console.error(error); process.exitCode = 1; await writeFile(path.resolve(process.argv[2], '布局失败.txt'), String(error)).catch(() => undefined); host?.destroy(); app.quit();
});
