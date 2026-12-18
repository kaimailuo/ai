import assert from 'node:assert/strict';
import test from 'node:test';
import { appendPlaygroundJob, attachPlaygroundAsset, cancelPlaygroundJob, queryPlaygroundTask, queuePlaygroundJob, retryPlaygroundJob } from './playground';
import { createProject, projectSchema } from './project';

function job(index: number) {
  return {
    id: crypto.randomUUID(), mode: 'text' as const, prompt: `本地预览 ${index}`,
    style: 'cinematic' as const, customStyle: '', styleStrength: 0.7, aspect: 'portrait' as const, referencePaths: [] as string[], sourceSceneId: null, createdAt: new Date(1_700_000_000_000 + index * 1000).toISOString(),
    status: 'local-preview' as const, attempt: 0, assets: [],
  };
}

test('画图实验室预览历史随项目 JSON 保存并回读', () => {
  const project = createProject();
  project.playgroundJobs = [{ ...job(1), referencePaths: ['/tmp/reference.png'] }];
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.playgroundJobs, project.playgroundJobs);
  assert.deepEqual(reopened.playgroundJobs?.[0]?.referencePaths, ['/tmp/reference.png']);
});

test('画图实验室只保留最近 50 条本地预览记录', () => {
  const jobs = Array.from({ length: 51 }, (_, index) => job(index));
  const result = appendPlaygroundJob(jobs.slice(0, 50), jobs[50]);
  assert.equal(result.length, 50);
  assert.equal(result[0].prompt, '本地预览 1');
  assert.equal(result.at(-1)?.prompt, '本地预览 50');
});

test('旧画图实验记录缺少参考图字段时兼容为空数组', () => {
  const project = createProject();
  const oldJob = { ...job(2) } as Record<string, unknown>;
  delete oldJob.referencePaths;
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify({ ...project, playgroundJobs: [oldJob] })));
  assert.deepEqual(reopened.playgroundJobs?.[0]?.referencePaths, []);
  assert.equal(reopened.playgroundJobs?.[0]?.style, 'cinematic');
});

test('画图实验室风格随候选和项目 JSON 保存，旧记录默认电影感', () => {
  const project = createProject();
  const oldJob = { ...job(21) } as Record<string, unknown>;
  delete oldJob.style;
  const modern = { ...job(22), style: 'ink' as const };
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify({ ...project, playgroundJobs: [oldJob, modern] })));
  assert.equal(reopened.playgroundJobs?.[0]?.style, 'cinematic');
  assert.equal(reopened.playgroundJobs?.[1]?.style, 'ink');
  assert.equal(appendPlaygroundJob([], modern)[0].style, 'ink');
});

test('风格化转绘保存源图、风格和强度，并要求恰好一张源图', () => {
  const transfer = { ...job(23), mode: 'style-transfer' as const, style: 'sketch' as const, customStyle: '暖色工笔人物', styleStrength: 0.85, referencePaths: ['/tmp/source.png'] };
  const parsed = projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), playgroundJobs: [transfer] })));
  assert.equal(parsed.playgroundJobs?.[0]?.mode, 'style-transfer');
  assert.equal(parsed.playgroundJobs?.[0]?.customStyle, '暖色工笔人物');
  assert.equal(parsed.playgroundJobs?.[0]?.styleStrength, 0.85);
  assert.throws(() => appendPlaygroundJob([], { ...transfer, referencePaths: [] }), /必须选择 1 张/);
  assert.throws(() => appendPlaygroundJob([], { ...transfer, referencePaths: ['/tmp/a.png', '/tmp/b.png'] }), /必须选择 1 张/);
});

test('旧项目的四张参考图仍可回读，新建或追加资料最多三张', () => {
  const project = createProject();
  const tooMany = { ...job(3), referencePaths: ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png', '/tmp/d.png'] };
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify({ ...project, playgroundJobs: [tooMany] })));
  assert.equal(reopened.playgroundJobs?.[0]?.referencePaths.length, 4);
  assert.throws(() => appendPlaygroundJob([], tooMany), /3 张/u);
  assert.equal(appendPlaygroundJob([], { ...tooMany, referencePaths: tooMany.referencePaths.slice(0, 3) }).at(-1)?.referencePaths.length, 3);
});

test('本地绘图配置支持排队、取消和有限重试，并兼容旧记录', () => {
  const queued = queuePlaygroundJob([], job(4));
  assert.equal(queued[0].status, 'queued');
  assert.equal(queued[0].attempt, 0);
  const cancelled = cancelPlaygroundJob(queued, queued[0].id);
  assert.equal(cancelled[0].status, 'cancelled');
  const retried = retryPlaygroundJob(cancelled, queued[0].id);
  assert.equal(retried[0].status, 'queued');
  assert.equal(retried[0].attempt, 1);
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), playgroundJobs: retried }))).playgroundJobs, retried);
});

test('本地绘图配置最多重试三次', () => {
  let jobs = queuePlaygroundJob([], job(5));
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    jobs = retryPlaygroundJob(cancelPlaygroundJob(jobs, jobs[0].id), jobs[0].id);
    assert.equal(jobs[0].attempt, attempt);
  }
  assert.throws(() => retryPlaygroundJob(cancelPlaygroundJob(jobs, jobs[0].id), jobs[0].id), /最多重试 3 次/u);
});

test('本地产物登记按图片／视频各保留一份，移除记录不影响路径字段', () => {
  const current = appendPlaygroundJob([], job(6));
  const image = { kind: 'image' as const, path: '/tmp/playground.png', createdAt: new Date().toISOString() };
  const video = { kind: 'video' as const, path: '/tmp/playground.mp4', createdAt: new Date().toISOString() };
  const withImage = attachPlaygroundAsset(current, current[0].id, image);
  const withBoth = attachPlaygroundAsset(withImage, current[0].id, video);
  assert.deepEqual(withBoth[0].assets.map((item) => item.kind), ['image', 'video']);
  const replaced = attachPlaygroundAsset(withBoth, current[0].id, { ...image, path: '/tmp/playground-2.png' });
  assert.deepEqual(replaced[0].assets, [{ ...image, path: '/tmp/playground-2.png' }, video]);
  assert.throws(() => attachPlaygroundAsset(replaced, crypto.randomUUID(), image), /找不到/);
});

test('画图实验室固定本地任务查询先处理中后完成，并保留任务 ID', () => {
  const current = appendPlaygroundJob([], job(7));
  const first = queryPlaygroundTask(current, current[0].id, new Date(1_700_000_010_000).toISOString());
  assert.equal(first[0].task?.provider, 'local-fixed');
  assert.equal(first[0].task?.state, 'processing');
  assert.equal(first[0].task?.pollCount, 1);
  const taskId = first[0].task?.taskId;
  const second = queryPlaygroundTask(first, current[0].id, new Date(1_700_000_011_000).toISOString());
  assert.equal(second[0].task?.state, 'succeeded');
  assert.equal(second[0].task?.pollCount, 2);
  assert.equal(second[0].task?.taskId, taskId);
  const repeated = queryPlaygroundTask(second, current[0].id, new Date(1_700_000_012_000).toISOString());
  assert.equal(repeated[0].task?.state, 'succeeded');
  assert.equal(repeated[0].task?.pollCount, 2);
  assert.deepEqual(projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), playgroundJobs: repeated }))).playgroundJobs, repeated);
});

test('查询不存在的画图实验任务会明确失败', () => {
  assert.throws(() => queryPlaygroundTask([], crypto.randomUUID()), /找不到要查询/);
});

