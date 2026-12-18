import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { createProject, projectSchema, type Project } from '../shared/project';
import { productionWorkflowNext } from '../shared/production-run';
import { applyProductionPlan, applyProductionReview, productionInput, productionReviewState, type ProductionReviewStage } from '../shared/production';
import { reviewProduction, runProductionReviewTask, type ProductionReviewRuntime } from './production-review';
import { RecoveryStore } from './recovery-store';
import { pcmTone } from '../../scripts/helpers/mock-speech';
import { prepareProductionExport } from './production-export';
import { estimateSubtitleTimeline } from '../shared/captions';
import { exportRecoveryMessage } from '../shared/recovery';

async function fixture(action: (project: Project, directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'yingxu-review-'));
  try {
    let project = createProject(); project.script = '本地审核测试。'; project.narrationMode = 'scenes'; project.speechOptions = { voice: 'fixture', speed: 1 };
    project.scenes[0].imagePath = path.join(directory, 'image.png');
    await sharp({ create: { width: 24, height: 32, channels: 3, background: '#9875bf' } }).png().toFile(project.scenes[0].imagePath);
    const file = path.join(directory, 'speech.wav'); await writeFile(file, pcmTone());
    project.scenes[0].speech = { id: randomUUID(), path: file, text: project.scenes[0].text, voice: 'fixture', speed: 1, duration: 1.101, model: 'fixture', createdAt: new Date().toISOString() };
    project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    await action(project, directory);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
async function approve(project: Project, stage: ProductionReviewStage): Promise<Project> {
  return applyProductionReview(project, stage, await reviewProduction(project, stage, { signal: new AbortController().signal }));
}

test('先配音时缺图可审核音频，画面审核复核该音频，重开后按选定顺序恢复', async () => {
  await fixture(async (project) => {
    const input = productionInput(project); input.setup = { ...input.setup, speechFirst: true };
    const image = project.scenes[0].imagePath;
    project.scenes[0].imagePath = null;
    project = await approve(applyProductionPlan(project, input, randomUUID(), new Date().toISOString()), 'storyboard');
    assert.equal(project.production?.activeStep, 'speech');
    await assert.rejects(approve(project, 'images'), /配音审核/);
    project = await approve(project, 'speech');
    project = projectSchema.parse(JSON.parse(JSON.stringify(project)));
    assert.equal(productionWorkflowNext(project).step, 'images');
    project.scenes[0].imagePath = image;
    const speech = project.scenes[0].speech!;
    await writeFile(speech.path, '损坏');
    await assert.rejects(approve(project, 'images'), /配音/);
    await writeFile(speech.path, pcmTone());
    project = await approve(await approve(await approve(project, 'images'), 'captions'), 'export');
    assert.equal((await prepareProductionExport(project, 'production', { signal: new AbortController().signal })).ready, true);
    project.scenes[0].imageCrop = { zoom: 2, x: 0.5, y: 1 };
    assert.equal(productionReviewState(project, 'speech'), 'approved');
    assert.equal(productionReviewState(project, 'images'), 'stale');
    project.scenes[0].speechFade = { fadeIn: 0.1, fadeOut: 0 };
    assert.equal(productionWorkflowNext(project).step, 'speech');
    assert.equal(productionReviewState(project, 'export'), 'stale');
  });
});

test('主进程规则入口重新校验项目与步骤；上游未审不扫描文件', async () => {
  await fixture(async (project) => {
    await assert.rejects(reviewProduction(project, 'invalid' as ProductionReviewStage, { signal: new AbortController().signal }));
    await assert.rejects(reviewProduction({ ...project, scenes: [] }, 'storyboard', { signal: new AbortController().signal }));
    let calls = 0;
    await assert.rejects(reviewProduction(project, 'images', { signal: new AbortController().signal, checkMedia: async () => { calls++; throw new Error('不应扫描'); } }), /分镜审核/);
    assert.equal(calls, 0);
  });
});

test('真实本地图片／WAV 核验可逐步审核；配音审核不提前校验字幕／BGM', async () => {
  await fixture(async (project) => {
    project.bgmPath = '/missing-bgm.wav';
    project.scenes[0].subtitleTimeline = { sourceText: '', sourceSpeechId: null, sourceMode: 'scenes', timing: 'manual', cues: [{ id: randomUUID(), text: '', start: 1, end: 0 }] };
    project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    const next = await approve(await approve(await approve(project, 'storyboard'), 'images'), 'speech');
    assert.equal(productionReviewState(next, 'speech'), 'approved'); assert.equal(next.production!.activeStep, 'captions');
    assert.equal(project.production!.reviews, undefined, '只读服务不会自己写回项目');
  });
});

async function preflight(project: Project): Promise<Project> {
  for (const stage of ['storyboard', 'images', 'speech', 'captions', 'export'] as const) project = await approve(project, stage);
  return project;
}

test('字幕／全量预检通过后制作导出重新扫描；过期审核在扫描前拒绝', async () => {
  await fixture(async (project) => {
    project = await preflight(project);
    const result = await prepareProductionExport(project, undefined, { signal: new AbortController().signal });
    assert.equal(result.ready, true);
    if (result.ready) { assert.equal(result.context.mode, 'production'); assert.equal(result.context.preflightId, project.production!.reviews!.export!.id); }
    project.scenes[0].motion = 'still'; let scans = 0;
    const blocked = await prepareProductionExport(project, 'production', { signal: new AbortController().signal, checkMedia: async () => { scans++; throw new Error('不应扫描'); } });
    assert.equal(blocked.ready, false); assert.equal(scans, 0);
  });
});

test('预检拒绝坏 BGM／字幕；关闭烧录只跳过字幕，不跳过 BGM', async () => {
  await fixture(async (project) => {
    project.bgmPath = '/missing-bgm.wav'; project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    for (const stage of ['storyboard', 'images', 'speech', 'captions'] as const) project = await approve(project, stage);
    await assert.rejects(approve(project, 'export'), /背景音乐/);
    project.bgmPath = null; project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    project.scenes[0].subtitleTimeline = { ...estimateSubtitleTimeline(project.scenes[0], project.narrationMode), sourceText: '旧稿' };
    await assert.rejects(approve(project, 'captions'), /改变/);
    project.captions = false; project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    project = await approve(await approve(project, 'captions'), 'export');
    assert.equal((await prepareProductionExport(project, 'production', { signal: new AbortController().signal })).ready, true);
  });
});

test('预检通过后素材外部损坏仍阻止导出，不继承历史可用性', async () => {
  await fixture(async (project) => {
    project = await preflight(project); const before = structuredClone(project);
    await writeFile(project.scenes[0].imagePath!, 'broken');
    const result = await prepareProductionExport(project, 'production', { signal: new AbortController().signal });
    assert.equal(result.ready, false); if (!result.ready) assert.match(result.problems.join(), /图片损坏/);
    assert.deepEqual(project, before);
  });
});

test('制作导出拒绝不完整报告；手动导出不补审、兼容旧项目静音但仍拒绝坏图片', async () => {
  await fixture(async (project) => {
    project = await preflight(project);
    const incomplete = await prepareProductionExport(project, 'production', { signal: new AbortController().signal, checkMedia: async () => ({ canExport: true, checkedAt: new Date().toISOString(), items: [] }) });
    assert.equal(incomplete.ready, false); if (!incomplete.ready) assert.match(incomplete.problems.join(), /不完整/);
    delete project.production; delete project.scenes[0].speech;
    const legacy = await prepareProductionExport(project, undefined, { signal: new AbortController().signal });
    assert.equal(legacy.ready, true); if (legacy.ready) assert.equal(legacy.context.mode, 'manual');
    project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    assert.equal((await prepareProductionExport(project, undefined, { signal: new AbortController().signal })).ready, false);
    assert.equal((await prepareProductionExport(project, 'manual', { signal: new AbortController().signal })).ready, true);
    assert.equal(project.production!.reviews, undefined);
    await writeFile(project.scenes[0].imagePath!, 'bad');
    assert.equal((await prepareProductionExport(project, 'manual', { signal: new AbortController().signal })).ready, false);
  });
});

test('导出准备前／在途取消不返回成功，既有批准与素材不变', async () => {
  await fixture(async (project) => {
    project = await preflight(project); const before = structuredClone(project);
    const cancelled = new AbortController(); cancelled.abort();
    await assert.rejects(prepareProductionExport(project, 'production', { signal: cancelled.signal }), /abort/i);
    const running = new AbortController();
    await assert.rejects(prepareProductionExport(project, 'production', { signal: running.signal, checkMedia: async () => { running.abort(); return { canExport: true, checkedAt: new Date().toISOString(), items: [] }; } }), /abort/i);
    assert.deepEqual(project, before);
  });
});

test('真实草稿及导出任务快照往返保留成功／失败／取消／中断，不恢复执行', async () => {
  await fixture(async (project, directory) => {
    project = await preflight(project); const store = new RecoveryStore(directory); const workspaceId = randomUUID();
    await store.saveDraft({ id: workspaceId, revision: 1, sourceFilePath: null, project });
    const result = await prepareProductionExport(project, 'production', { signal: new AbortController().signal });
    assert.equal(result.ready, true); if (!result.ready) return;
    for (const state of ['done', 'failed', 'cancelled'] as const) {
      const id = await store.begin('mp4', 1, workspaceId, result.context);
      if (state === 'done') { const file = path.join(directory, 'fixture.mp4'); await writeFile(file, '仅测试记录，不是实际成片'); await store.item(id, { kind: 'mp4', path: file }); }
      await store.finish(id, state);
    }
    const reopened = new RecoveryStore(directory); const restored = await reopened.loadDraft(workspaceId);
    assert.deepEqual(restored.project.production, project.production);
    const overview = await reopened.overview(); assert.equal(overview.tasks.length, 3);
    assert.deepEqual(new Set(overview.tasks.map((task) => task.state)), new Set(['done', 'failed', 'cancelled']));
    for (const task of overview.tasks) { assert.deepEqual(task.exportContext, result.context); assert.match(exportRecoveryMessage(task, restored.project, workspaceId), /制作流程导出/); }
    // 模拟已退出进程遗留的运行记录，重开仅标中断，不伪造完成产物。
    const interrupted = overview.tasks.find((task) => task.state === 'failed')!;
    const { atomicJson } = await import('./recovery-store');
    await atomicJson(path.join(store.directory, 'tasks', `${interrupted.id}.json`), { ...interrupted, ownerPid: 2147483647, state: 'running', phase: 'rendering' });
    const again = await new RecoveryStore(directory).overview();
    assert.equal(again.tasks.find((task) => task.id === interrupted.id)!.state, 'interrupted');
    assert.equal(again.tasks.length, 3, '恢复不会新建渲染任务');
  });
});

test('文件外部改坏、丢失或配音采样时长变化，不继承旧核验成功', async () => {
  await fixture(async (project) => {
    project = await approve(await approve(project, 'storyboard'), 'images'); const before = structuredClone(project);
    await writeFile(project.scenes[0].imagePath!, 'corrupt');
    await assert.rejects(approve(project, 'speech'), /图片损坏/); assert.deepEqual(project, before);
    await rm(project.scenes[0].imagePath!);
    await assert.rejects(approve(project, 'images'), /不存在|无法|缺失/);
  });
  await fixture(async (project) => {
    project = await approve(await approve(project, 'storyboard'), 'images');
    await writeFile(project.scenes[0].speech!.path, pcmTone(0.5));
    await assert.rejects(approve(project, 'speech'), /时长已改变/);
  });
});

test('不完整／部分成功／warning 报告不当作审核通过，不只看 canExport', async () => {
  await fixture(async (project) => {
    project = await approve(project, 'storyboard');
    for (const status of ['warning', 'error', 'skipped'] as const) {
      await assert.rejects(reviewProduction(project, 'images', { signal: new AbortController().signal, checkMedia: async (_project, options) => {
        assert.deepEqual(options.kinds, ['image', 'video']);
        return { checkedAt: new Date().toISOString(), canExport: true, items: [{ kind: 'image', sceneId: project.scenes[0].id, path: project.scenes[0].imagePath, active: true, status, messages: ['未完成'] }] };
      } }), /未完成/);
    }
    await assert.rejects(reviewProduction(project, 'images', { signal: new AbortController().signal, checkMedia: async () => ({ checkedAt: new Date().toISOString(), canExport: true, items: [] }) }), /不完整/);
  });
});

test('检查前／在途取消均不产生新批准，失败后只在明确再调用时恢复', async () => {
  await fixture(async (project) => {
    project = await approve(project, 'storyboard'); const before = structuredClone(project);
    const cancelled = new AbortController(); cancelled.abort();
    await assert.rejects(reviewProduction(project, 'images', { signal: cancelled.signal }), /abort/i);
    const running = new AbortController();
    await assert.rejects(reviewProduction(project, 'images', { signal: running.signal, checkMedia: async () => {
      running.abort(); return { checkedAt: new Date().toISOString(), canExport: true, items: [{ kind: 'image', sceneId: project.scenes[0].id, path: project.scenes[0].imagePath, active: true, status: 'ok', messages: [] }] };
    } }), /abort/i);
    assert.deepEqual(project, before);
    assert.equal(productionReviewState(await approve(project, 'images'), 'images'), 'approved');
  });
});

test('全片配音真实解码与缺配音拦截；不检查闲置按镜坏音轨', async () => {
  await fixture(async (project, directory) => {
    project.narrationMode = 'global'; project.narrationPath = path.join(directory, 'global.wav'); await writeFile(project.narrationPath, pcmTone(0.2));
    project.scenes[0].speech!.path = '/idle-missing.wav';
    project = applyProductionPlan(project, productionInput(project), randomUUID(), new Date().toISOString());
    project = await approve(await approve(project, 'storyboard'), 'images');
    assert.equal(productionReviewState(await approve(project, 'speech'), 'speech'), 'approved');
    await writeFile(project.narrationPath!, 'bad'); await assert.rejects(approve(project, 'speech'), /损坏|为空|格式/);
  });
});

test('实际草稿往返保存审核，不生成运行记录或自动恢复执行', async () => {
  await fixture(async (project, directory) => {
    project = await approve(await approve(await approve(project, 'storyboard'), 'images'), 'speech');
    const store = new RecoveryStore(directory); const id = randomUUID();
    await store.saveDraft({ id, revision: 1, sourceFilePath: null, project });
    const reopened = await new RecoveryStore(directory).loadDraft(id);
    assert.deepEqual(reopened.project.production, project.production); assert.equal(productionReviewState(reopened.project, 'speech'), 'approved');
    assert.equal((await store.overview()).tasks.length, 0);
  });
});

test('审核占用运行互斥后第二次进入被拒绝；失败及取消必定释放', async () => {
  await fixture(async (project) => {
    project = await approve(project, 'storyboard');
    let active: AbortController | null = null; let finishCount = 0;
    const runtime: ProductionReviewRuntime = { busy: () => active !== null, start: (controller) => { active = controller; }, finish: () => { active = null; finishCount++; } };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first = runProductionReviewTask(project, 'images', runtime, async (_project, options) => {
      await gate; options.signal.throwIfAborted(); throw new Error('扫描失败');
    });
    assert.notEqual(active, null, '首次 await 前已占用互斥');
    await assert.rejects(runProductionReviewTask(project, 'images', runtime), /已有任务/);
    assert.equal(finishCount, 0, '被拒绝的请求不能释放别人的锁');
    release(); await assert.rejects(first, /扫描失败/); assert.equal(active, null); assert.equal(finishCount, 1);
    const cancelled = runProductionReviewTask(project, 'images', runtime, async (_project, options) => {
      active!.abort(); options.signal.throwIfAborted(); throw new Error('不会执行');
    });
    await assert.rejects(cancelled, /abort/i); assert.equal(active, null); assert.equal(finishCount, 2);
    const record = await runProductionReviewTask(project, 'images', runtime);
    assert.ok(record.id); assert.equal(finishCount, 3);
  });
});

test('运行适配器报告已有任务时审核拒绝且不启动、不释放已有任务', async () => {
  const project = createProject();
  let start = 0; let finish = 0;
  await assert.rejects(runProductionReviewTask(project, 'storyboard', { busy: () => true, start: () => { start++; }, finish: () => { finish++; } }), /已有任务/);
  assert.equal(start, 0); assert.equal(finish, 0);
});
