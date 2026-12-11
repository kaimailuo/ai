interface AnimationCaptureSource<T> {
  capture(): Promise<T>;
  /** 先监听新画面，再请求重绘；返回解除监听的方法。 */
  redraw(ready: (image: T) => void): () => void;
}

function waitForRedraw<T>(source: AnimationCaptureSource<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    let release = () => {}; let settled = false;
    const finish = (result: { image: T } | { error: unknown }) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal.removeEventListener('abort', abort); release();
      if ('error' in result) reject(result.error); else resolve(result.image);
    };
    const abort = () => finish({ error: signal.reason });
    const timer = setTimeout(() => finish({ error: new Error('模板画面重绘超时，未继续采集或编码。') }), 1000);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    try { release = source.redraw(image => finish({ image })); if (settled) release(); }
    catch (error) { finish({ error }); }
  });
}

/** Viz 截图故障时取同一页面下一次离屏 paint 位图；不重复截图、重载页面或推进时间轴。 */
export async function captureAnimationFrame<T>(source: AnimationCaptureSource<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  try { const image = await source.capture(); signal.throwIfAborted(); return image; }
  catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof Error) || error.message !== 'UnknownVizError') throw error;
    const image = await waitForRedraw(source, signal); signal.throwIfAborted(); return image;
  }
}
