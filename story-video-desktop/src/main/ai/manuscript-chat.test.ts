import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { requestAI, AIRequestError } from './client';
import { chatContext, chatLength, manuscriptHash, manuscriptChatSchema, manuscriptMessages, type ManuscriptTurn } from '../../shared/manuscript-chat';
import { createProject, projectSchema } from '../../shared/project';
import { newManuscript } from '../../shared/script-desk';
import { generationParameters } from '../generation-parameters';
import sharp from 'sharp';
import { compressionContext, updateSummary } from '../../shared/manuscript-chat';

async function fixture() {
  const requests: { path: string; body: { stream: boolean; messages: { role: string; content: string }[] } }[] = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); requests.push({ path: req.url!, body });
    if (body.model.startsWith('json-')) {
      const reason = body.model.slice(5) || undefined;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(req.url === '/v1/messages'
        ? { content: [{ type: 'text', text: '暮色' }], stop_reason: reason }
        : { choices: [{ message: { content: '暮色' }, finish_reason: reason }] }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    const send = (data: object) => res.write('data: ' + JSON.stringify(data) + '\r\n\r\n');
    if (req.url === '/v1/messages') {
      send({ type: 'message_start', message: { usage: { input_tokens: 9 } } });
      send({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '内部内容' } });
      send({ type: 'content_block_delta', delta: { type: 'text_delta', text: '静夜' } });
      send({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } });
      send({ type: 'message_stop' }); res.end(); return;
    }
    const first = Buffer.from('data: ' + JSON.stringify({ choices: [{ delta: { content: '早🌅' } }] }) + '\r\n\r\n');
    const boundary = first.indexOf('🌅') + 2;
    res.write(first.subarray(0, boundary));
    await new Promise(resolve => setImmediate(resolve));
    res.write(first.subarray(boundary));
    if (body.model === 'cancel') return;
    if (body.model === 'truncated') { res.end(); return; }
    send({ choices: [{ delta: { content: '晨' }, finish_reason: body.model === 'length' ? 'length' : 'stop' }] });
    send({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } });
    res.end('data: [DONE]\n\n');
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const baseUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1';
  const run = (model: string, protocol: 'openai' | 'anthropic', onDelta: (text: string) => void, signal = new AbortController().signal, images?: string[]) => requestAI({
    request: { id: crypto.randomUUID(), kind: 'manuscript', script: '新稿', source: '', instructions: '请校订', history: [{ question: '旧问题', answer: '旧答复' }], images },
    settings: { model, protocol, timeoutSeconds: 5, baseUrl, thinkingStrategy: model === 'off' ? 'off' : 'auto' }, signal, apiKey: 'fake-only-local', onDelta,
  });
  return { run, requests, baseUrl, close() { server.closeAllConnections(); server.close(); } };
}

test('摘要只提交早期对话，保留最近两轮，历史关闭后不发送摘要，原记录可恢复', async () => {
  const mock = await fixture();
  try {
    const turns = [1, 2, 3, 4].map(i => ({ question: '问题' + i, answer: '答复' + i, withDraft: false, withSource: false,
      imagePaths: ['/private/附件'], model: '本机', at: new Date().toISOString(), id: crypto.randomUUID(), draftHash: 'a'.repeat(64) }));
    const request = manuscriptChatSchema.parse({ ...compressionContext(turns), kind: 'manuscript', id: crypto.randomUUID() });
    assert.throws(() => manuscriptChatSchema.parse({ ...request, script: '隐私稿件' }), /只使用/);
    for (const protocol of ['openai', 'anthropic'] as const) {
      const settings = { protocol, baseUrl: mock.baseUrl, model: '本机', timeoutSeconds: 5 };
      const reply = await requestAI({ request, settings, signal: new AbortController().signal, apiKey: 'local-fake' });
      assert.ok(reply.kind === 'manuscript');
      const sent = JSON.stringify(mock.requests.at(-1)!.body);
      assert.match(sent, /问题1.*答复2/); assert.doesNotMatch(sent, /问题3|答复4|附件/);
      const saved = updateSummary(turns, reply.text);
      const item = { ...newManuscript('草稿', '正文'), turns: saved };
      const context = chatContext(item, '续写', false, false, 20);
      assert.equal(context.summary, reply.text); assert.deepEqual(context.history.map(row => row.answer), ['答复3', '答复4']);
      assert.equal(chatContext(item, '续写', false, false, 0).summary, undefined);
      assert.deepEqual(updateSummary(saved), turns);
      assert.equal(compressionContext(saved).history.length, 0);
      assert.notEqual(generationParameters('manuscript', request, settings).requestSha256,
        generationParameters('manuscript', { ...request, summary: '前文' }, settings).requestSha256);
    }
  } finally { mock.close(); }
});

test('两种流式协议保留多轮角色和 UTF-8，过滤非正文，正确记录模型用量', async () => {
  const mock = await fixture();
  try {
    const parts: string[] = [];
    const first = await mock.run('fixture', 'openai', text => parts.push(text));
    assert.equal(first.usage?.totalTokens, 14);
    assert.deepEqual(parts, ['早🌅', '晨']);
    const second = await mock.run('fixture', 'anthropic', text => parts.push(text));
    assert.equal(second.usage?.totalTokens, 11);
    assert.deepEqual(parts, ['早🌅', '晨', '静夜']);
    assert.deepEqual(mock.requests.map(entry => entry.path), ['/v1/chat/completions', '/v1/messages']);
    for (const { body } of mock.requests) {
      assert.equal(body.stream, true);
      assert.deepEqual(body.messages.slice(-3).map(row => row.role), ['user', 'assistant', 'user']);
      assert.deepEqual(JSON.parse(body.messages.at(-1)!.content), { 本轮要求: '请校订', 当前稿件: '新稿' });
    }
  } finally { mock.close(); }
});

test('关闭思考时按协议传递参数，自动策略省略参数', async () => {
  const mock = await fixture();
  try {
    for (const protocol of ['openai', 'anthropic'] as const) {
      for (const model of ['off', 'auto']) {
        await mock.run(model, protocol, () => {});
        const body: Record<string, unknown> = mock.requests.at(-1)!.body;
        assert.equal(body.reasoning_effort, model === 'off' && protocol === 'openai' ? 'none' : undefined);
        assert.deepEqual(body.thinking, model === 'off' && protocol === 'anthropic' ? { type: 'disabled' } : undefined);
      }
    }
    assert.equal(mock.requests.length, 4);
  } finally { mock.close(); }
});

test('两种协议只在最后一条用户消息附图，图片数量和格式越界不发请求', async () => {
  const mock = await fixture();
  try {
    const data = (await sharp({ create: { width: 12, height: 8, channels: 3, background: 'orange' } }).jpeg().toBuffer()).toString('base64');
    for (const protocol of ['openai', 'anthropic'] as const) {
      await mock.run('fixture', protocol, () => {}, undefined, [data]);
      const { messages } = mock.requests.at(-1)!.body;
      assert.equal(messages.at(-2)!.content, '旧答复');
      assert.deepEqual(messages.at(-1)!.content, [
        { type: 'text', text: JSON.stringify({ 本轮要求: '请校订', 当前稿件: '新稿' }) },
        protocol === 'openai' ? { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + data } }
          : { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
      ]);
    }
    for (const invalid of [Array(7).fill(data), ['file:///本地.jpg'], ['/9j/' + 'A'.repeat(7 * 1024 * 1024)]]) {
      await assert.rejects(mock.run('fixture', 'openai', () => {}, undefined, invalid));
    }
    assert.equal(mock.requests.length, 2);
  } finally { mock.close(); }
});

test('中断、达到长度上限和取消不会提交半条回复或重发', async () => {
  const mock = await fixture();
  try {
    for (const model of ['truncated', 'length']) await assert.rejects(mock.run(model, 'openai', () => {}), (e: unknown) => e instanceof AIRequestError && e.code === 'invalid_response');
    const controller = new AbortController();
    await assert.rejects(mock.run('cancel', 'openai', () => controller.abort(), controller.signal), (e: unknown) => e instanceof AIRequestError && e.code === 'cancelled');
    assert.equal(mock.requests.length, 3);
  } finally { mock.close(); }
});

test('对话回退为普通 JSON 时要求两种协议各自的完成标记，不接受过滤或工具调用的残稿', async () => {
  const mock = await fixture();
  try {
    for (const protocol of ['openai', 'anthropic'] as const) {
      const reply = await mock.run(protocol === 'openai' ? 'json-stop' : 'json-end_turn', protocol, () => {});
      assert.ok(reply.kind === 'manuscript' && reply.text === '暮色');
      for (const model of ['json-', protocol === 'openai' ? 'json-content_filter' : 'json-tool_use']) {
        await assert.rejects(mock.run(model, protocol, () => {}), (e: unknown) => e instanceof AIRequestError && e.code === 'invalid_response');
      }
    }
    assert.equal(mock.requests.length, 6);
  } finally { mock.close(); }
});

test('参考稿件只传显式正文，计入上下文和指纹，拒绝额外路径与超限', () => {
  const base = { kind: 'manuscript', id: crypto.randomUUID(), instructions: '比较', script: '', source: '', history: [] };
  const ref = { title: '系列/灯塔', text: '只读参考' };
  const request = manuscriptChatSchema.parse({ ...base, references: [ref] });
  assert.equal(chatLength(request), ref.title.length + ref.text.length + 2);
  assert.deepEqual(JSON.parse(manuscriptMessages(request).at(-1)!.content).只读参考稿件, [ref]);
  assert.throws(() => manuscriptChatSchema.parse({ ...request, references: [{ ...ref, path: '/private' }] }));
  assert.throws(() => manuscriptChatSchema.parse({ ...request, script: '字'.repeat(30000), references: [{ ...ref, text: '文'.repeat(2000) }] }), /过长/);
  const settings = { model: 'local', baseUrl: 'http://127.0.0.1:19001/v1', timeoutSeconds: 5 };
  assert.notEqual(generationParameters('manuscript', request, settings).requestSha256, generationParameters('manuscript', base, settings).requestSha256);
});

test('会话按稿件保存，引用选择和上下文上限独立校验，任务指纹不含正文', async () => {
  const draft = newManuscript('稿件', '原稿'); draft.text = '工作稿';
  const turn: ManuscriptTurn = { question: '提问', answer: '答复', withDraft: true, withSource: false, model: '本地', at: new Date().toISOString(), id: crypto.randomUUID(), draftHash: await manuscriptHash(draft.text) };
  draft.turns = [turn];
  const project = projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), scriptDesk: [draft] })));
  const saved = project.scriptDesk![0];
  assert.deepEqual(chatContext(saved, '续写', false, true, 0), { script: '', source: '原稿', history: [], instructions: '续写' });
  const request = manuscriptChatSchema.parse({ ...chatContext(saved, '续写', true, true, 1), id: crypto.randomUUID(), kind: 'manuscript' });
  assert.deepEqual(request.history, [{ question: '提问', answer: '答复' }]);
  assert.throws(() => manuscriptChatSchema.parse({ ...request, script: '字'.repeat(30000), source: '字'.repeat(2500) }), /过长/);
  const parameters = generationParameters('manuscript', request, { model: 'local', baseUrl: 'http://127.0.0.1:19001/v1', timeoutSeconds: 5 });
  assert.doesNotMatch(JSON.stringify(parameters), /工作稿|提问|答复/);
});

test('技能仅在明确选用时随本轮发送，按当时内容保存，受上下文上限约束', async () => {
  const skill = { id: crypto.randomUUID(), title: '短句', markdown: '只用短句' };
  const draft = newManuscript('习作', '旧稿');
  const context = chatContext(draft, '润色', true, false, 0, skill);
  assert.equal(chatLength(context), 10);
  const req = manuscriptChatSchema.parse({ id: crypto.randomUUID(), kind: 'manuscript', ...context });
  assert.deepEqual(JSON.parse(manuscriptMessages(req).at(-1)!.content).写作技能, { title: '短句', markdown: '只用短句' });
  assert.throws(() => manuscriptChatSchema.parse({ ...req, script: '字'.repeat(30000), source: '字'.repeat(1995) }), /过长/);
  const settings = { model: 'local', baseUrl: 'http://127.0.0.1:19001/v1', timeoutSeconds: 5 };
  assert.notEqual(generationParameters('manuscript', req, settings).requestSha256,
    generationParameters('manuscript', { ...req, skill: undefined }, settings).requestSha256);
  draft.turns = [{ skill: req.skill, question: '润色', answer: '答复', withDraft: true, withSource: false, model: '本地', at: new Date().toISOString(), id: req.id, draftHash: await manuscriptHash(draft.text) }];
  skill.markdown = '新要求';
  const project = projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), scriptDesk: [draft], manuscriptSkills: [skill] })));
  assert.equal(project.manuscriptSkills?.[0].markdown, '新要求');
  assert.equal(project.scriptDesk?.[0].turns?.[0].skill?.markdown, '只用短句');
  assert.doesNotMatch(JSON.stringify(chatContext(project.scriptDesk![0], '继续', true, false, 1)), /短句|新要求/);
  assert.throws(() => projectSchema.parse({ ...project, manuscriptSkills: [skill, skill] }), /编号重复/);
});
