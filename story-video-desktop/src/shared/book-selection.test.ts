import assert from 'node:assert/strict';
import test from 'node:test';
import { createProject, projectSchema } from './project';
import { bookDoubanReferenceSchema } from './book-selection';

test('书单随项目 JSON 保存并回读', () => {
  const project = createProject();
  project.bookSelection = [{
    id: crypto.randomUUID(), title: '时间的秩序', author: '卡洛·罗韦利', category: '健康图书',
    sourceUrl: 'https://example.invalid/book', notes: '人工核对', commission: 12.5,
    favorite: true, created: true, coverPath: '/tmp/cover.png', detailPaths: ['/tmp/detail-1.png'], createdAt: new Date().toISOString(),
  }];
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(reopened.bookSelection, project.bookSelection);
});

test('书单拒绝空书名和负佣金', () => {
  const project = createProject();
  assert.equal(projectSchema.safeParse({ ...project, bookSelection: [{
    id: crypto.randomUUID(), title: '', author: '', category: '', sourceUrl: '', notes: '', commission: 0,
    favorite: false, created: false, createdAt: new Date().toISOString(),
  }] }).success, false);
  assert.equal(projectSchema.safeParse({ ...project, bookSelection: [{
    id: crypto.randomUUID(), title: '有效书目', author: '', category: '', sourceUrl: '', notes: '', commission: -1,
    favorite: false, created: false, createdAt: new Date().toISOString(),
  }] }).success, false);
});

test('旧书单缺少已创作字段时按未创作兼容回读', () => {
  const project = createProject();
  const legacy = {
    ...project,
    bookSelection: [{
      id: crypto.randomUUID(), title: '旧书目', author: '', category: '', sourceUrl: '', notes: '', commission: 0,
      favorite: false, createdAt: new Date().toISOString(),
    }],
  };
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(legacy)));
  assert.equal(reopened.bookSelection?.[0]?.created, false);
  assert.equal(reopened.bookSelection?.[0]?.coverPath, null);
  assert.deepEqual(reopened.bookSelection?.[0]?.detailPaths, []);
});

test('书单图片素材最多保留一张封面和十张详情图', () => {
  const project = createProject();
  const entry = {
    id: crypto.randomUUID(), title: '图片书目', author: '', category: '', sourceUrl: '', notes: '', commission: 0,
    favorite: false, created: false, coverPath: '/tmp/cover.png', detailPaths: Array.from({ length: 10 }, (_, index) => `/tmp/detail-${index}.png`), createdAt: new Date().toISOString(),
  };
  const parsed = projectSchema.parse({ ...project, bookSelection: [entry] });
  assert.equal(parsed.bookSelection?.[0]?.detailPaths.length, 10);
  assert.equal(projectSchema.safeParse({ ...project, bookSelection: [{ ...entry, detailPaths: [...entry.detailPaths, '/tmp/overflow.png'] }] }).success, false);
});

test('书单可保存明确填写的本地豆瓣参考，不伪造外部字段', () => {
  const reference = bookDoubanReferenceSchema.parse({
    source: 'manual-douban',
    rating: 8.4,
    ratingCount: 1234,
    sourceUrl: 'https://example.invalid/manual-book-reference',
    note: '用户手工核对，未由应用读取平台。',
    capturedAt: new Date().toISOString(),
  });
  const project = createProject();
  project.bookSelection = [{
    id: crypto.randomUUID(), title: '夜港来信', author: '本地作者', category: '悬疑故事',
    sourceUrl: '', notes: '', commission: 0, favorite: false, created: false,
    coverPath: null, detailPaths: [], doubanReference: reference, createdAt: new Date().toISOString(),
  }];
  const reopened = projectSchema.parse(JSON.parse(JSON.stringify(project)));
  assert.equal(reopened.bookSelection?.[0]?.doubanReference?.source, 'manual-douban');
  assert.equal(reopened.bookSelection?.[0]?.doubanReference?.rating, 8.4);
  assert.equal(reopened.bookSelection?.[0]?.doubanReference?.ratingCount, 1234);
});

test('本地豆瓣参考拒绝越界评分和非整数人数', () => {
  const base = {
    source: 'manual-douban' as const,
    rating: 8.4,
    ratingCount: 1234,
    sourceUrl: '',
    note: '',
    capturedAt: new Date().toISOString(),
  };
  assert.equal(bookDoubanReferenceSchema.safeParse({ ...base, rating: 10.1 }).success, false);
  assert.equal(bookDoubanReferenceSchema.safeParse({ ...base, ratingCount: 1.2 }).success, false);
});
