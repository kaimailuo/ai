import { z } from 'zod';
import { manuscriptTurnSchema } from './manuscript-chat';
import { folderPath } from './manuscript-folders';

const text = z.string().max(30000);
const version = z.object({
  id: z.string().uuid(), at: z.string().datetime(), text,
  reason: z.enum(['manual', 'restore', 'apply', 'edit']),
}).strict();
const turns = z.array(manuscriptTurnSchema).max(20);
const session = z.object({ id: z.string().uuid(), turns }).strict();
const manuscript = z.object({
  folder: folderPath.optional(),
  id: z.string().uuid(), title: z.string().trim().min(1).max(100),
  origin: z.enum(['script', 'benchmark', 'paste', 'blank', 'markdown']).optional(),
  source: text, text, lastApplied: text.optional(),
  turns: turns.optional(),
  sessionId: z.string().uuid().optional(),
  otherSessions: z.array(session).optional(),
  versions: z.array(version).max(30),
}).strict();
export const scriptDeskSchema = z.array(manuscript).max(30).superRefine((items, ctx) => {
  const ids = new Set<string>();
  for (const item of items) {
    const sessions = item.otherSessions ?? [];
    for (const row of [item, ...item.versions, ...(item.turns ?? []), ...sessions, ...sessions.flatMap(row => row.turns), ...(item.sessionId ? [{ id: item.sessionId }] : [])]) {
      if (ids.has(row.id)) ctx.addIssue({ code: 'custom', message: '稿件或版本编号重复。' });
      ids.add(row.id);
    }
  }
  if (JSON.stringify(items).length > 400000) ctx.addIssue({ code: 'custom', message: '稿件、版本与对话合计超过 40 万字符，请先整理版本或对话。' });
});
export type Manuscript = z.infer<typeof manuscript>;

export function switchConversation(item: Manuscript, id?: string): Manuscript {
  const otherSessions = [...(item.otherSessions ?? [])];
  const next = id ? otherSessions.find(entry => entry.id === id) : { id: crypto.randomUUID(), turns: [] };
  if (!next) throw new Error('所选会话已不存在。');
  if (item.turns?.length) otherSessions.unshift({ id: item.sessionId ?? crypto.randomUUID(), turns: item.turns });
  return { ...item, sessionId: next.id, turns: next.turns, otherSessions: otherSessions.filter(entry => entry.id !== next.id) };
}
export function newManuscript(title: string, source: string, origin: Manuscript['origin'] = 'script'): Manuscript {
  return manuscript.parse({ id: crypto.randomUUID(), title: title.trim() || '未命名稿件', origin, source, text: source, versions: [] });
}

/** 回退和写回前保留可能被覆盖的文本，满额时由用户选择如何整理。 */
export function saveManuscriptVersion(item: Manuscript, value = item.text, reason: Manuscript['versions'][number]['reason'] = 'manual'): Manuscript {
  if (item.versions.at(-1)?.text === value) return item;
  if (item.versions.length >= 30) throw new Error('每份稿件最多 30 个版本，请先整理历史版本。');
  return { ...item, versions: [...item.versions, { id: crypto.randomUUID(), at: new Date().toISOString(), text: value, reason }] };
}

export function restoreManuscript(item: Manuscript, id: string): Manuscript {
  const previous = item.versions.find(entry => entry.id === id);
  if (!previous) throw new Error('所选版本已不存在，请重新选择。');
  if (item.text === previous.text) return item;
  return { ...saveManuscriptVersion(item, item.text, 'restore'), text: previous.text };
}

/** 按口播稿格式分离文末附属内容。短引言或以标题开篇的稿件保留全文。 */
export function narrationBody(text: string) {
  const whole = text.trim();
  const lines = text.split(/\r?\n/u);
  const heading = /^[ \t]{0,3}#{1,6}[ \t]+(\S.*)$/u;
  const first = lines.findIndex(line => heading.test(line));
  const full = { body: whole, sections: [] as string[] };
  if (first < 1) return full;
  let end = first;
  while (end > 0 && /^(?:-{3,}|\*{3,})?$/u.test(lines[end - 1].trim())) end--;
  const body = lines.slice(0, end).join('\n').trim();
  if (body.length < 100 || body.length < whole.length * 0.3) return full;
  const sections = lines.slice(first).flatMap(line => {
    const match = heading.exec(line);
    return match ? [match[1].trim()] : [];
  });
  return { body, sections };
}

export function applyManuscript(item: Manuscript, script: string, applied = narrationBody(item.text).body): Manuscript {
  if (!applied.trim()) throw new Error('稿件为空，请先填写正文。');
  const saved = script && script !== applied && script !== item.source ? saveManuscriptVersion(item, script, 'apply') : item;
  return { ...saved, lastApplied: applied };
}

export function recordManuscriptPlan(items: Manuscript[], selected: Manuscript, script: string, applied: string): Manuscript[] {
  const current = items.find(row => row.id === selected.id);
  if (!current || current.text !== selected.text) throw new Error('制作设置打开后稿件已变化，请重新选择。');
  const updated = applyManuscript(current, script, applied);
  const checked = scriptDeskSchema.safeParse(items.map(row => row === current ? updated : row));
  if (!checked.success) throw new Error(checked.error.issues[0].message);
  return checked.data;
}

/** 展示首尾公共区间之间的变化，按 Unicode 码点比较。 */
export function manuscriptDifference(before: string, after: string) {
  const left = Array.from(before), right = Array.from(after);
  let start = 0, tail = 0;
  const limit = Math.min(left.length, right.length);
  while (start < limit && left[start] === right[start]) start++;
  while (tail < limit - start && left[left.length - 1 - tail] === right[right.length - 1 - tail]) tail++;
  return { start, before: left.slice(start, left.length - tail).join(''), after: right.slice(start, right.length - tail).join('') };
}
