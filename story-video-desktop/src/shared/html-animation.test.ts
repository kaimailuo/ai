import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animationHtml, animationLayout, animationPlayback, animationRows, animationTemplates, htmlAnimationSchema, type HTMLAnimation } from './html-animation';
import { createProject, projectSchema } from './project';

const base: HTMLAnimation = { template: 'title', title: '固定标题', body: '正文', background: '#172033', accent: '#60a5fa', duration: 1, aspect: 'portrait' };
test('四固定模板横竖屏布局保守容纳；清单／步骤按 2–6 非空行解析，不容纳则拒绝', () => {
  for (const template of animationTemplates) for (const aspect of ['portrait', 'landscape'] as const) {
    const structured = template === 'list' || template === 'steps'; const body = structured ? '第一项\n第二项\n第三项' : '普通正文';
    assert.ok(htmlAnimationSchema.safeParse({ ...base, template, aspect, body }).success);
    const layout = animationLayout({ ...base, template, aspect, body }); assert.ok(layout && layout.titleSize >= 24 && layout.bodySize >= 18);
    assert.equal(htmlAnimationSchema.safeParse({ ...base, template, aspect, body: '\n'.repeat(240) }).success, false);
    if (structured) {
      for (const invalid of ['', '只有一项', Array.from({ length: 7 }, () => '一项').join('\n')]) assert.equal(htmlAnimationSchema.safeParse({ ...base, template, aspect, body: invalid }).success, false);
      assert.ok(htmlAnimationSchema.safeParse({ ...base, template, aspect, body: Array.from({ length: 6 }, () => '一项').join('\n') }).success);
    }
  }
  assert.deepEqual(animationRows(' 一项\r\n\n 二项 '), ['一项', '二项']);
});
test('模板文本转义、拒绝外部颜色／模板／任意 HTML；逐帧确定且尾帧全部出现', () => {
  const request: HTMLAnimation = { ...base, template: 'steps', body: '<script>bad()</script>\n<img src="https://example.com">' };
  const frame = animationHtml(request, 29);
  assert.ok(frame.includes('&lt;script&gt;')); assert.ok(!frame.includes('<script>')); assert.ok(!frame.includes('<img ')); assert.ok(frame.includes("script-src 'none'")); assert.ok(frame.includes("connect-src 'none'"));
  assert.equal((frame.match(/class="row" style="opacity:1;/g) ?? []).length, 2);
  assert.equal(animationHtml(request, 29), frame); assert.equal(animationHtml(request, 999), frame); assert.notEqual(animationHtml(request, 0), frame);
  assert.throws(() => animationHtml(request, NaN));
  assert.equal(htmlAnimationSchema.safeParse({ ...request, template: 'custom' }).success, false);
  assert.equal(htmlAnimationSchema.safeParse({ ...request, accent: 'url(https://example.com)' }).success, false);
});

test('模板快照重开保留隐藏标题，播放预览和导出仍拒绝脚本及外部资源', () => {
  const draft = { ...base, showTitle: false, body: '</style><script>外部</script>' };
  const project = projectSchema.parse(JSON.parse(JSON.stringify({ ...createProject(), animationDraft: draft })));
  assert.deepEqual(project.animationDraft, draft);
  for (const html of [animationHtml(draft, 5), animationPlayback(draft, 5)]) {
    assert.doesNotMatch(html, /<h1>|固定标题|<script>/u);
    assert.match(html, /&lt;script&gt;/u); assert.match(html, /script-src 'none'/u);
  }
  assert.ok(!htmlAnimationSchema.safeParse({ ...draft, body: ' ' }).success);
  assert.throws(() => animationPlayback({ ...draft, background: 'url(external)' }, 0));
});
