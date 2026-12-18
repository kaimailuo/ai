import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { scenePlanSchema } from '../src/shared/scene-plan';

async function check(page: Page) {
  const label = (name: string) => page.getByLabel(name, { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const json = label('分镜协作 JSON');
  const plan = async () => scenePlanSchema.parse(JSON.parse(await json.inputValue()));
  const script = label('视频文案');
  await script.fill('原视频文案');
  const original = await plan();
  const source = '第一段。\n\n第二段。';
  await label('导入 Markdown 建稿').setInputFiles({ name: '晨港.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
  assert.equal(await label('稿件正文').inputValue(), source);
  await button('用此稿设置制作计划').click();
  assert.equal(await label('制作视频文案').inputValue(), source);
  await label('制作执行模式').selectOption('direct');
  await button('检查设置并查看计划').click();
  const confirm = async (name: string, message: RegExp) => {
    const [actual] = await Promise.all([
      page.waitForEvent('dialog').then(async dialog => {
        const value = dialog.message();
        if (message.test(value)) await dialog.accept(); else await dialog.dismiss();
        return value;
      }),
      button(name).click(),
    ]);
    assert.match(actual, message);
  };
  await confirm('确认计划并进入手动工作台', /直接分句.*2 个分镜/u);
  const split = await plan(); assert.equal(split.scenes.length, 2);
  const incoming = structuredClone(split);
  incoming.scenes[0].prompt = '港口'; incoming.scenes[1].prompt = '灯塔'; incoming.scenes.reverse();
  await json.fill(JSON.stringify(incoming)); await button('校验并预览').click();
  await label('采用分镜 1 的提示词').uncheck(); await button('只覆盖提示词').click();
  const after = await plan(); assert.deepEqual(after.scenes, [split.scenes[0], { ...split.scenes[1], prompt: '灯塔' }]);
  await confirm('撤销最近一次分镜替换', /将恢复最近一次替换前的分镜/u);
  assert.deepEqual((await plan()).scenes, original.scenes);
  assert.equal(await script.inputValue(), source);
  await label('稿件对照版本').selectOption({ index: 1 });
  assert.equal(await label('对照原文').textContent(), original.script);
  const sentences = [{ id: 42, cap: '第一句', desc_prompt: '港口' }, { id: 99, cap: '第二句', desc_prompt: '桥' }];
  const preview = async () => { await json.fill(JSON.stringify(sentences)); await button('校验并预览').click(); };
  await preview(); await confirm('替换分句并清理媒体', /替换当前/);
  const before = await plan();
  sentences.reverse(); sentences[1].cap = '晨光'; sentences[1].desc_prompt = '晨港';
  await preview(); await confirm('只覆盖提示词', /文字不同/);
  assert.deepEqual((await plan()).scenes[0], { ...before.scenes[0], prompt: '晨港' });
  await preview(); await confirm('按编号更新分句和提示词', /更新全部 2 镜/);
  assert.deepEqual((await plan()).scenes[0], { ...before.scenes[0], text: '晨光', prompt: '晨港' });
  assert.equal(await script.inputValue(), before.script);
  sentences[0].id = 1; await preview();
  assert.ok(await button('只覆盖提示词').isDisabled());
  assert.equal(await button('按编号更新分句和提示词').count(), 0);
  await button('丢弃导入内容').click();
  await button('复制分镜').click(); await button('上移分镜').click();
  sentences[0].id = 99; sentences.push({ id: 1, cap: '晨光', desc_prompt: '灯光' });
  await preview(); await button('只覆盖提示词').click();
  assert.deepEqual((await plan()).scenes.map(scene => scene.prompt), ['灯光', '晨港', '桥']);
  await page.getByText('逐镜核对并编辑提示词', { exact: true }).click();
  await page.getByText('粘贴分句数组', { exact: true }).click();
  const review = label('审核提示词 JSON');
  await review.fill(JSON.stringify(sentences.slice(1))); await button('预览导入提示词').click();
  await page.getByText(/请保持分句数量和编号不变/).waitFor();
  const unedited = await plan();
  sentences[0].cap = '忽略这句'; sentences[0].desc_prompt = '山林';
  await review.fill(JSON.stringify(sentences)); await button('预览导入提示词').click();
  assert.equal(await label('审核第 3 镜提示词').inputValue(), '山林');
  await label('审核第 1 镜提示词').fill('晚霞');
  assert.deepEqual(await plan(), unedited);
  await button('采用提示词修改').click();
  const applied = await plan();
  assert.deepEqual(applied.scenes.map(row => row.prompt), ['晚霞', '晨港', '山林']);
  assert.deepEqual(applied.scenes.map(row => row.text), unedited.scenes.map(row => row.text));
  await label('审核第 1 镜提示词').fill('旧回复'); await label('当前分镜字幕').fill('已在别处修改');
  assert.ok(await button('采用提示词修改').isDisabled()); await button('丢弃提示词预览').click();
  await page.locator('.detail-panel').getByRole('button', { name: '删除', exact: true }).click();
  await button('复制分镜').click();
  await review.fill(JSON.stringify(sentences)); await button('预览导入提示词').click();
  await page.getByText(/请保持分句数量和编号不变/).waitFor();
  return { checks: ['Markdown 建稿', '制作计划直接分句', '重排后逐镜覆盖提示词', '撤销恢复分镜且保留计划文案', '原文入版本', '分句数组替换', '重排仅改提示词', '按编号更新且保留全文', '异号禁用覆盖', '复制后移动', '审核提示词预览与逐镜修改', '忽略文案差异', '过期禁用', '删除再复制拒绝旧文件'] };
}

async function main() {
  const server = await createServer({ cacheDir: path.resolve('node_modules/.vite-script-browser'),
    server: { host: '127.0.0.1', port: 5193, strictPort: false, open: false } });
  let browser: Browser | undefined;
  try {
    await server.listen();
    const url = server.resolvedUrls!.local[0];
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
    const page = await browser.newPage(); page.setDefaultTimeout(12000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
    await page.goto(url, { timeout: 45000 });
    const result = await check(page);
    assert.deepEqual(errors, []);
    const dir = path.resolve('artifacts/browser-script'); await mkdir(dir, { recursive: true });
    const file = path.join(dir, '稿件到分镜-' + Date.now() + '.json');
    await writeFile(file, JSON.stringify({ ...result, errors }, null, 2), { flag: 'wx' }); console.log(file);
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
