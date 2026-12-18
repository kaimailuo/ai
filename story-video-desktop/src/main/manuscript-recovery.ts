import { createHash, randomUUID } from 'node:crypto';
import { open, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { draftSchema } from '../shared/recovery';

const envelope = z.object({ project: z.object({ scriptDesk: z.array(z.record(z.string(), z.unknown())).max(30) }).passthrough() }).passthrough();

/** 仅隔离校验明确指向的会话。缺失正文、非法项目字段或整体损坏都沿用原有拒绝策略。 */
export async function recoverableConversations(file: string, id: string, maximum: number, expected?: string) {
  const handle = await open(file, 'r');
  let bytes: Buffer;
  try {
    const info = await handle.stat();
    if (!info.isFile() || !info.size || info.size > maximum) throw new Error('草稿大小无效。');
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const part = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!part.bytesRead) break;
      offset += part.bytesRead;
    }
    const after = await handle.stat();
    if (offset !== info.size || info.ctimeMs !== after.ctimeMs || info.mtimeMs !== after.mtimeMs) throw new Error('草稿读取期间改变。');
    bytes = buffer.subarray(0, offset);
  } finally { await handle.close(); }
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (expected !== undefined && expected !== digest) throw new Error('草稿内容已变化，请重新核对后恢复。');
  const raw = envelope.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  const result = draftSchema.safeParse(raw);
  if (result.success) throw new Error('草稿无须局部恢复。');
  const affected = new Set<number>();
  const archived = new Map<number, Set<number>>();
  for (const issue of result.error.issues) {
    const [project, desk, index, field, session, key] = issue.path;
    if (project !== 'project' || desk !== 'scriptDesk' || typeof index !== 'number') throw new Error('存在会话之外的损坏。');
    if (field === 'turns') affected.add(index);
    else if (field === 'otherSessions' && typeof session === 'number' && key === 'turns') {
      const indices = archived.get(index) ?? new Set<number>();
      indices.add(session); archived.set(index, indices);
    } else throw new Error('存在会话之外的损坏。');
  }
  let count = affected.size;
  for (const [index, indices] of archived) {
    const item = raw.project.scriptDesk[index];
    const sessions = z.array(z.unknown()).parse(item.otherSessions);
    item.otherSessions = sessions.filter((_, i) => !indices.has(i));
    count += indices.size;
  }
  if (!count) throw new Error('未定位到损坏会话。');
  for (const index of affected) delete raw.project.scriptDesk[index].turns;
  const draft = draftSchema.parse(raw);
  if (draft.id !== id || draft.dismissed) throw new Error('草稿不可恢复。');
  if (expected !== undefined) {
    await writeFile(file + '.' + randomUUID() + '.corrupt', bytes, { flag: 'wx', mode: 0o600 });
    draft.id = randomUUID(); draft.revision = 1; draft.sourceFilePath = null;
  }
  return { draft, repair: { digest, count } };
}
