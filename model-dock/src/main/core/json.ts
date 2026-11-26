export function objectValue(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} 必须是对象`);
  return value as Record<string, unknown>;
}
export function readJson(content: string | null, label: string): Record<string, unknown> {
  try { return content === null ? {} : objectValue(JSON.parse(content), label); }
  catch { throw new Error(`${label} 不是有效 JSON 对象，原文件保持不变`); }
}
