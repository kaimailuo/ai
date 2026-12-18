export const MAX_MARKDOWN_BYTES = 120_003;

export function checkMarkdown(text: unknown): string {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0') || text.length > 30000 || /[\uD800-\uDFFF]/u.test(text)) {
    throw new Error('稿件须为非空 Markdown 文本，最多 30,000 字符。');
  }
  return text;
}

export async function readMarkdown(file: Pick<File, 'name' | 'size' | 'arrayBuffer'>) {
  if (!/\.(md|markdown)$/iu.test(file.name) || file.size > MAX_MARKDOWN_BYTES) throw new Error('请选择 30,000 字符以内的 Markdown 文件。');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size) throw new Error('稿件读取期间发生变化，请重新选择。');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('请使用 UTF-8 编码的 Markdown 文件。'); }
  const title = file.name.replace(/\.(md|markdown)$/iu, '').trim().slice(0, 100).replace(/[\uD800-\uDBFF]$/u, '');
  return { title: title || '导入稿件', text: checkMarkdown(text.replace(/\r\n?/gu, '\n')) };
}
