import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureAnimationFrame } from './animation-capture';

test('Viz 故障取下一次重绘位图，移除监听且保留原始图像，不重复调用截图', async () => {
  let captures = 0; let redraws = 0; let releases = 0; const image = Buffer.from('native-frame');
  const result = await captureAnimationFrame<Buffer>({
    capture: async () => { captures++; throw new Error('UnknownVizError'); },
    redraw: ready => { redraws++; queueMicrotask(() => ready(image)); return () => { releases++; }; },
  }, new AbortController().signal);
  assert.equal(result, image); assert.equal(captures, 1); assert.equal(redraws, 1); assert.equal(releases, 1);
});

test('其他错误一次即终止，不触发重绘', async () => {
  for (const message of ['Object has been destroyed', '磁盘错误', 'UnknownVizError: unrelated']) {
    let captures = 0; let redraws = 0;
    const cause = new Error(message);
    await assert.rejects(captureAnimationFrame({
      capture: async () => { captures++; throw cause; },
      redraw: () => { redraws++; return () => {}; },
    }, new AbortController().signal), error => error === cause);
    assert.equal(captures, 1); assert.equal(redraws, 0);
  }
});

test('等待重绘期间取消会释放监听，不进行下一次截帧', async () => {
  const controller = new AbortController(); const cause = new Error('明确取消'); let captures = 0; let releases = 0;
  const pending = captureAnimationFrame({
    capture: async () => { captures++; throw new Error('UnknownVizError'); },
    redraw: () => { queueMicrotask(() => controller.abort(cause)); return () => { releases++; }; },
  }, controller.signal);
  await assert.rejects(pending, error => error === cause); assert.equal(captures, 1); assert.equal(releases, 1);
});

test('已取消及截帧返回前取消都不返回候选', async () => {
  const controller = new AbortController(); controller.abort(); let captures = 0;
  await assert.rejects(captureAnimationFrame({ capture: async () => { captures++; }, redraw: () => () => {} }, controller.signal), { name: 'AbortError' });
  assert.equal(captures, 0);
  const during = new AbortController();
  await assert.rejects(captureAnimationFrame({ capture: async () => { during.abort(); return Buffer.alloc(1); }, redraw: () => () => {} }, during.signal), { name: 'AbortError' });
});

test('无新画面一秒内失败并解除监听，不忙循环截帧', async () => {
  let captures = 0; let releases = 0;
  await assert.rejects(captureAnimationFrame({ capture: async () => { captures++; throw new Error('UnknownVizError'); }, redraw: () => () => { releases++; } }, new AbortController().signal), /重绘超时/);
  assert.equal(captures, 1); assert.equal(releases, 1);
});

test('同步重绘也解除监听，重绘抛错保持原错误', async () => {
  let captures = 0; let releases = 0;
  assert.equal(await captureAnimationFrame<number>({ capture: async () => { captures++; throw new Error('UnknownVizError'); }, redraw: ready => { ready(7); return () => { releases++; }; } }, new AbortController().signal), 7);
  assert.equal(captures, 1);
  assert.equal(releases, 1);
  const cause = new Error('重绘窗口已关闭');
  await assert.rejects(captureAnimationFrame({ capture: async () => { throw new Error('UnknownVizError'); }, redraw: () => { throw cause; } }, new AbortController().signal), error => error === cause);
});
