import { z } from 'zod';

export const noticeEntrySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['info', 'error']),
  message: z.string().trim().min(1).max(2000),
  createdAt: z.string().datetime(),
}).strict();
export const noticeHistorySchema = z.array(noticeEntrySchema).max(20);
export type NoticeEntry = z.infer<typeof noticeEntrySchema>;

/** 仅保留内存中的本地操作记录；不写项目文件、不申请系统通知权限。 */
export function appendNotice(entries: readonly NoticeEntry[], kind: NoticeEntry['kind'], message: string, now = new Date().toISOString()): NoticeEntry[] {
  const entry = noticeEntrySchema.parse({ id: crypto.randomUUID(), kind, message, createdAt: now });
  return [entry, ...entries].slice(0, 20);
}

/** 仅从本地浏览器档案恢复通知；损坏或旧格式直接丢弃，不影响项目。 */
export function parseNoticeHistory(raw: string | null): NoticeEntry[] {
  if (!raw) return [];
  try { return noticeHistorySchema.parse(JSON.parse(raw)); } catch { return []; }
}

export function serializeNoticeHistory(entries: readonly NoticeEntry[]): string {
  return JSON.stringify(noticeHistorySchema.parse(entries));
}
