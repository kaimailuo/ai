import { parse, stringify, type TomlTable } from 'smol-toml';

interface Statement { start: number; end: number; valueStart: number; valueEnd: number; path: string[]; header: boolean; array: boolean }
interface Edit { start: number; end: number; text: string }
export interface TableEdit { path: string[]; values: Record<string, string> | null }
const unsupported = (): Error => new Error('该 TOML 写法无法安全局部编辑，请将受管理的服务商改为独立表格后重试；原文件保持不变');
function keyPath(key: string): string[] {
  let value: unknown = parse(`${key} = 0`); const path: string[] = [];
  while (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value); if (entries.length !== 1) throw unsupported();
    const entry = entries[0]!; path.push(entry[0]); value = entry[1];
  }
  if (value !== 0 || !path.length) throw unsupported();
  return path;
}
// 这里只定位语句和值的边界；合法性与最终语义由 smol-toml 负责校验。
function statements(text: string): Statement[] {
  const result: Statement[] = []; let section: string[] = []; let sectionArray = false; let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at < text.length) {
    if (/\s/.test(text[at]!)) { at++; continue; }
    if (text[at] === '#') { const newline = text.indexOf('\n', at); at = newline < 0 ? text.length : newline + 1; continue; }
    const start = at; const header = text[at] === '['; const array = header && text[at + 1] === '[';
    let quote = ''; let triple = false; let depth = 0; let equals = -1; let last = at;
    for (; at < text.length; at++) {
      const char = text[at]!;
      if (quote) {
        if (quote === '"' && char === '\\') { at++; last = at + 1; continue; }
        if (char === quote) {
          if (!triple) quote = '';
          else if (text.slice(at, at + 3) === quote.repeat(3)) {
            let length = 3; while (text[at + length] === quote) length++;
            at += length - 1; quote = ''; triple = false;
          }
        }
        last = at + 1; continue;
      }
      if (char === '#') { const newline = text.indexOf('\n', at); if (newline < 0) { at = text.length; break; } at = newline; if (!depth) break; continue; }
      if (char === '\n' && !depth) break;
      if (char === '"' || char === "'") { quote = char; triple = text.slice(at, at + 3) === char.repeat(3); if (triple) at += 2; }
      else if (char === '[' || char === '{') depth++;
      else if (char === ']' || char === '}') depth--;
      else if (char === '=' && equals < 0 && !depth) equals = at;
      if (!/\s/.test(char)) last = at + 1;
    }
    const end = at < text.length ? at + 1 : at;
    if (header) {
      const closing = array ? 2 : 1; section = keyPath(text.slice(start + closing, last - closing)); sectionArray = array;
      result.push({ start, end, valueStart: start, valueEnd: last, path: section, header: true, array });
    } else {
      if (equals < 0) throw unsupported(); let valueStart = equals + 1; while (/[ \t]/.test(text[valueStart] ?? '')) valueStart++;
      result.push({ start, end, valueStart, valueEnd: last, path: [...section, ...keyPath(text.slice(start, equals))], header: false, array: sectionArray });
    }
    at = end;
  }
  return result;
}
const same = (a: string[], b: string[]): boolean => JSON.stringify(a) === JSON.stringify(b);
const within = (a: string[], b: string[]): boolean => b.length <= a.length && b.every((key, index) => key === a[index]);
function normalized(value: unknown): unknown {
  if (value instanceof Date) return { date: value.toISOString() };
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, normalized(item)]).filter(([, item]) => !(item && typeof item === 'object' && !Array.isArray(item) && !Object.keys(item).length)));
  return value;
}
export function editToml(before: string | null, root: Record<string, string | null>, tables: TableEdit[], expected: TomlTable): string {
  const text = before ?? ''; const parts = statements(text); const edits: Edit[] = []; const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const firstTable = parts.find((part) => part.header)?.start ?? text.length;
  const lastRoot = parts.filter((part) => !part.header && part.start < firstTable).at(-1);
  const rootInsert = lastRoot?.end ?? (firstTable < text.length ? text.charCodeAt(0) === 0xfeff ? 1 : 0 : text.length);
  const rootLines: string[] = [];
  for (const [key, value] of Object.entries(root)) {
    const matches = parts.filter((part) => !part.header && same(part.path, [key]));
    if (matches.length > 1 || matches.some((part) => part.array)) throw unsupported();
    const part = matches[0];
    if (part) edits.push(value === null ? { start: part.start, end: part.valueEnd, text: '' } : { start: part.valueStart, end: part.valueEnd, text: JSON.stringify(value) });
    else if (value !== null) rootLines.push(`${key} = ${JSON.stringify(value)}`);
  }
  if (rootLines.length) edits.push({ start: rootInsert, end: rootInsert, text: `${rootInsert && text.charCodeAt(rootInsert - 1) !== 0xfeff && !text.slice(0, rootInsert).endsWith('\n') ? newline : ''}${rootLines.join(newline)}${newline}` });
  for (const table of tables) {
    const section = parts.find((part) => part.header && same(part.path, table.path));
    if (table.values === null) {
      for (const part of parts.filter((part) => within(part.path, table.path))) { if (part.array) throw unsupported(); edits.push({ start: part.start, end: part.valueEnd, text: '' }); }
      continue;
    }
    if (!section) {
      const block = stringify(Object.fromEntries([[table.path[0]!, Object.fromEntries([[table.path[1]!, table.values]])]]));
      edits.push({ start: text.length, end: text.length, text: `${text.endsWith('\n') || !text ? '' : newline}${newline}${block.replace(/\n/g, newline)}` });
      continue;
    }
    if (section.array) throw unsupported(); const missing: string[] = [];
    for (const [key, value] of Object.entries(table.values)) {
      const matches = parts.filter((part) => !part.header && same(part.path, [...table.path, key]));
      if (matches.length > 1 || matches.some((part) => part.array)) throw unsupported();
      const part = matches[0]; if (part) edits.push({ start: part.valueStart, end: part.valueEnd, text: JSON.stringify(value) }); else missing.push(`${key} = ${JSON.stringify(value)}`);
    }
    if (missing.length) edits.push({ start: section.end, end: section.end, text: `${section.end && !text.slice(0, section.end).endsWith('\n') ? newline : ''}${missing.join(newline)}${newline}` });
  }
  // 同一位置的插入按登记顺序合并，随后从后往前应用，避免偏移。
  const inserts = new Map<number, string>(); const replacements = edits.filter((edit) => edit.start !== edit.end);
  for (const edit of edits.filter((edit) => edit.start === edit.end)) inserts.set(edit.start, (inserts.get(edit.start) ?? '') + edit.text);
  const ordered = [...replacements, ...[...inserts].map(([start, value]) => ({ start, end: start, text: value }))].sort((a, b) => b.start - a.start || b.end - a.end);
  let result = text; let previous = text.length + 1;
  for (const edit of ordered) { if (edit.end > previous) throw unsupported(); result = result.slice(0, edit.start) + edit.text + result.slice(edit.end); previous = edit.start; }
  try { if (JSON.stringify(normalized(parse(result))) !== JSON.stringify(normalized(expected))) throw unsupported(); }
  catch { throw unsupported(); }
  return result;
}
