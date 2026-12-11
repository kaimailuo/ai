import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VideoPreviewStore } from './video-preview';

test('仅随机授权成片可读，支持完整／区间／后缀／HEAD、回收和无效区间', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/video-preview-unit-'));
  try {
    const file = path.join(directory, '成片.mp4'); await writeFile(file, '0123456789');
    const store = new VideoPreviewStore(); const url = await store.grant(file);
    assert.ok(!url.includes(file));
    let response = await store.respond(new Request(url)); assert.equal(response.status, 200); assert.equal(await response.text(), '0123456789');
    response = await store.respond(new Request(url, { headers: { Range: 'bytes=2-5' } }));
    assert.equal(response.status, 206); assert.equal(response.headers.get('content-range'), 'bytes 2-5/10'); assert.equal(await response.text(), '2345');
    response = await store.respond(new Request(url, { headers: { Range: 'bytes=-3' } })); assert.equal(await response.text(), '789');
    response = await store.respond(new Request(url, { headers: { Range: 'bytes=8-' } })); assert.equal(await response.text(), '89');
    response = await store.respond(new Request(url, { method: 'HEAD' })); assert.equal(response.headers.get('content-length'), '10'); assert.equal(await response.text(), '');
    for (const range of ['bytes=99-', 'bytes=5-2', 'bytes=-0', 'bytes=0-1,5-8', 'bytes=9007199254740992-', 'wrong']) {
      assert.equal((await store.respond(new Request(url, { headers: { Range: range } }))).status, 416, range);
    }
    assert.equal((await store.respond(new Request(url, { method: 'POST' }))).status, 405);
    assert.equal((await store.respond(new Request('yingxu-media://output/etc/passwd'))).status, 404);
    assert.equal((await store.respond(new Request(url + '?file=/etc/passwd'))).status, 404);
    store.revoke(url); assert.equal((await store.respond(new Request(url))).status, 404);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('文件外部替换后拒绝原授权，流取消释放文件句柄', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/video-preview-change-'));
  try {
    const file = path.join(directory, '成片.mp4'); await writeFile(file, Buffer.alloc(1024 * 1024, 1));
    const store = new VideoPreviewStore(); const first = await store.grant(file);
    const response = await store.respond(new Request(first)); await response.body?.cancel();
    await rm(file); await writeFile(file, Buffer.alloc(1024 * 1024, 2));
    assert.equal((await store.respond(new Request(first))).status, 410);
    assert.equal((await store.respond(new Request(first))).status, 404);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
