import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeCandidateItems, PreparedTask, TaskCancellationScope } from './task-control';
import { TextRunControl, runTextWork } from './text-run';
import { planText } from './text-plan';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test('准备阶段取消：检查点完成后不提交，不发送无效取消 IPC', async () => {
  const checkpoint = deferred<string>(); const task = new PreparedTask('task');
  let submitted = 0; let cancelled = 0;
  const result = task.run(() => checkpoint.promise, async () => { submitted++; return 'result'; });
  await task.cancel(async () => { cancelled++; });
  checkpoint.resolve('workspace');
  assert.equal(await result, null); assert.equal(submitted, 0); assert.equal(cancelled, 0);
});

test('尚未开始即取消：不执行检查点或生成', async () => {
  const task = new PreparedTask('task');
  await task.cancel(async () => assert.fail('尚未提交，不应发送取消'));
  assert.equal(await task.run(async () => { assert.fail('不应写检查点'); }, async () => assert.fail('不应生成')), null);
});

test('正常提交仅一次，保留工作区与结果；禁止复用任务重发', async () => {
  const task = new PreparedTask('task'); let submitted = 0;
  assert.equal(await task.run(async () => 'workspace', async (id) => { submitted++; assert.equal(id, 'workspace'); return 'candidate'; }), 'candidate');
  await assert.rejects(task.run(async () => 'workspace', async () => 'duplicate'), /不能重复提交/);
  assert.equal(submitted, 1);
});

test('提交后取消转发原任务编号，不丢弃已经成功的结果', async () => {
  const task = new PreparedTask('task'); const pending = deferred<string>(); const entered = deferred<void>();
  const result = task.run(async () => 'workspace', async () => { entered.resolve(); return pending.promise; });
  await entered.promise;
  const ids: string[] = []; await task.cancel(async (id) => { ids.push(id); });
  pending.resolve('completed');
  assert.deepEqual(ids, ['task']); assert.equal(await result, 'completed'); assert.equal(task.isCancelled, true);
});

test('检查点失败不提交；提交或取消失败不自动重试', async () => {
  const task = new PreparedTask('prepare-failed');
  await assert.rejects(task.run(async () => { throw new Error('checkpoint'); }, async () => assert.fail('不应提交')), /checkpoint/);
  const submitted = new PreparedTask('submit-failed'); let calls = 0;
  await assert.rejects(submitted.run(async () => 'workspace', async () => { calls++; throw new Error('request'); }), /request/);
  await assert.rejects(submitted.cancel(async () => { throw new Error('cancel'); }), /cancel/);
  assert.equal(calls, 1);
});

interface Item { sceneId: string; ok: boolean; result: string }
const item = (sceneId: string, ok: boolean, result: string): Item => ({ sceneId, ok, result });

test('同镜后续失败保留成功候选并独立显示错误，重复失败不累积', () => {
  const success = item('s1', true, 'candidate'); const failure = item('s1', false, 'failure');
  const old = [success]; const incoming = [failure];
  const result = mergeCandidateItems(old, incoming);
  assert.deepEqual(result, [success, failure]); assert.deepEqual(old, [success]); assert.deepEqual(incoming, [failure]);
  assert.deepEqual(mergeCandidateItems(result, [item('s1', false, 'latest')]), [success, item('s1', false, 'latest')]);
});

test('新成功替换同镜旧候选与失败，不影响其他镜头或未执行项', () => {
  const untouched = item('s2', true, 'other'); const latest = item('s1', true, 'latest');
  assert.deepEqual(mergeCandidateItems([item('s1', true, 'old'), item('s1', false, 'error'), untouched], [latest]), [untouched, latest]);
  assert.deepEqual(mergeCandidateItems([untouched], []), [untouched]);
});

test('集中停止同步取消所有准备任务，保存完成后零提交；释放的已完成任务不再取消', async () => {
  const scope = new TaskCancellationScope(); const checkpoint = deferred<string>(); let submissions = 0; let calls = 0;
  const tasks = ['rewrite', 'image', 'speech'].map((id) => new PreparedTask(id));
  const results = tasks.map((task) => {
    scope.track(() => task.cancel(async () => { calls++; }));
    return task.run(() => checkpoint.promise, async () => { submissions++; return '不应提交'; });
  });
  const release = scope.track(async () => { assert.fail('已释放任务不应收到取消'); }); release();
  const stopping = scope.stop(); assert.ok(tasks.every((task) => task.isCancelled));
  checkpoint.resolve('workspace'); await stopping;
  assert.deepEqual(await Promise.all(results), [null, null, null]); assert.equal(submissions, 0); assert.equal(calls, 0);
});

test('一项取消失败也转发其余取消，等待全部回执；不会自动重试或丢弃已返回成功候选', async () => {
  const scope = new TaskCancellationScope(); const ids: string[] = []; const pending = deferred<string>(); const entered = deferred<void>();
  const task = new PreparedTask('submitted'); const result = task.run(async () => 'workspace', async () => { entered.resolve(); return pending.promise; });
  await entered.promise;
  scope.track(() => { ids.push('first'); throw new Error('PRIVATE'); });
  scope.track(() => task.cancel(async (id) => { ids.push(id); }));
  const stopping = scope.stop(); assert.deepEqual(ids, ['first', 'submitted']);
  await assert.rejects(stopping, /^Error: 部分取消请求未确认/);
  pending.resolve('已完成候选'); assert.equal(await result, '已完成候选'); assert.equal(task.isCancelled, true);
  assert.deepEqual(ids, ['first', 'submitted']);
});

test('长文集中停止覆盖首段检查点，后续各段不提交且取消状态检查点保留', async () => {
  const scope = new TaskCancellationScope(); const control = new TextRunControl(); const checkpoint = deferred<string>();
  const work = { sourceScript: '本地测试。'.repeat(250), category: 'story' as const, instructions: '', kind: 'storyboard' as const, parts: planText('本地测试。'.repeat(250), 'storyboard') };
  let requests = 0; let checkpoints = 0;
  scope.track(() => control.cancel(async () => { assert.fail('准备阶段不发送取消'); }));
  const running = runTextWork({ work, indices: work.parts.map((_, i) => i), control, checkpoint: async () => { checkpoints++; return checkpoints === 1 ? checkpoint.promise : 'workspace'; }, onWork() {}, request: async () => { requests++; throw new Error('不应提交'); } });
  await scope.stop(); checkpoint.resolve('workspace'); const final = await running;
  assert.equal(requests, 0); assert.equal(control.cancelled, true); assert.equal(checkpoints, 2);
  assert.match(final.parts[0].error!, /已取消/); assert.ok(final.parts.slice(1).every((part) => !part.result && !part.error));
});
