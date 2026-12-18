import { folderPath } from './manuscript-folders';
import { saveManuscriptVersion, type Manuscript } from './script-desk';

export type ManuscriptProposal = {
  id: string; title: string; folder?: string; newTitle?: string; newFolder?: string; original: string; result: string; count: number; normalized: boolean;
};

/** 将换行和连续空白合为一个空格，保留原文区间以免改动其他排版。 */
function compact(text: string) {
  const offsets: number[] = [];
  let value = '';
  for (const part of text.matchAll(/\s+|\S/g)) {
    offsets.push(part.index!);
    value += part[0].trim() ? part[0] : ' ';
  }
  offsets.push(text.length);
  return { value, offsets };
}

function matchQuote(text: string, quote: string) {
  if (!quote.trim()) throw new Error('请填写需要替换的原文。');
  const source = compact(text);
  const target = compact(quote).value;
  const index = source.value.indexOf(target);
  if (index < 0) throw new Error('在当前稿件中找不到原文，请核对文字和标点。');
  if (source.value.indexOf(target, index + 1) !== -1) throw new Error('原文出现多次，请补充前后文以确定唯一位置。');
  const start = source.offsets[index], end = source.offsets[index + target.length];
  return { start, end, normalized: text.slice(start, end) !== quote };
}

type Block = { target?: string; quote?: string; value: string };

export function hasManuscriptBlocks(raw: string) {
  return /^(?:```(?:FILE|EDIT) |[ \t]*<<<(?:FILE|EDIT) )/mu.test(raw);
}

/** 仅将二创稿下的相对路径映射到项目稿件，不访问磁盘。 */
function parseBlocks(raw: string): Block[] {
  if (raw.length > 100000) throw new Error('修改内容超过 10 万字符。');
  const lines = raw.replace(/\r\n?/gu, '\n').split('\n');
  const tagged = lines.some(line => /^<<<(?:FILE|EDIT)/u.test(line.trimStart()));
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const header = tagged ? /^<<<(FILE|EDIT) path="二创稿\/([^\\:*?"<>|\p{Cc}]{1,601})\.md">>>$/u.exec(line)
      : /^```(FILE|EDIT) current\.md$/u.exec(lines[i]);
    if (!header) {
      if (tagged && !/^(?:<<<(?:FILE|EDIT|OLD|NEW|END)|```(?:FILE|EDIT))/u.test(line)) continue;
      throw new Error('仅接受二创稿/稿件名.md 或当前稿件 current.md 的修改块，请按示例填写。');
    }
    const target = header[2];
    if (target) {
      const split = target.lastIndexOf('/');
      const title = target.slice(split + 1);
      if (!title || title.length > 100 || title !== title.trim() || /^[._]/u.test(title)) throw new Error('请核对稿件名称。');
      if (split >= 0 && !folderPath.safeParse(target.slice(0, split)).success) throw new Error('二创稿目录无效。');
    }
    const body: string[] = [];
    const end = tagged ? '<<<END>>>' : '```';
    while (++i < lines.length && lines[i].trim() !== end) {
      if (tagged && /^\s*<<<(?:FILE|EDIT|END)/u.test(lines[i])) throw new Error('上一处修改块尚未结束，请检查标记。');
      body.push(lines[i]);
    }
    if (i === lines.length) throw new Error('修改块尚未结束，请补齐结束标记。');
    if (header[1] === 'FILE') {
      blocks.push({ target, value: body.join('\n') });
    } else {
      const divider = tagged ? '<<<NEW>>>' : '=======';
      const markers = body.map(value => value.trim());
      const mid = markers.indexOf(divider);
      if (tagged && (markers[0] !== '<<<OLD>>>' || markers.lastIndexOf('<<<OLD>>>') !== 0)) throw new Error('EDIT 块需要从 <<<OLD>>> 开始。');
      if (mid < 0 || mid !== markers.lastIndexOf(divider)) throw new Error('每个 EDIT 块需要单独一行 ' + divider + ' 分隔原文和新文。');
      const original = body.slice(tagged ? 1 : 0, mid).join('\n');
      if (tagged && Array.from(original.trim()).length < 6) throw new Error('原片段至少需要 6 个字符，请补齐上下文。');
      blocks.push({ target, quote: tagged ? original.trim() : original, value: body.slice(mid + 1).join('\n') });
    }
    if (blocks.length > 30) throw new Error('一次最多预览 30 处修改。');
  }
  if (!blocks.length) throw new Error('未找到修改块。');
  if (blocks.length > 1 && blocks.slice(tagged ? 1 : 0).some(block => block.quote === undefined)) throw new Error('全文替换只能使用一个 FILE 块，且须置于开头。');
  return blocks;
}

/** 二创稿后续片段引用此前修改的结果。整轮预览成功后才可采用。 */
function previewSequence(item: Manuscript, blocks: Block[]): ManuscriptProposal {
  let result = item.text, normalized = false;
  const target = (block: Block) => {
    const path = block.target!;
    if (path === '当前稿件') return { title: item.title, folder: item.folder };
    const split = path.lastIndexOf('/');
    return { title: path.slice(split + 1), folder: split < 0 ? undefined : path.slice(0, split) };
  };
  const firstTarget = target(blocks[0]);
  const same = firstTarget.title === item.title && firstTarget.folder === item.folder;
  const newTitle = same ? undefined : firstTarget.title;
  const newFolder = same ? undefined : firstTarget.folder;
  if (newTitle && blocks[0].quote !== undefined) throw new Error('EDIT 目标与当前稿件不符，请先打开对应稿件。');
  for (const block of blocks) {
    const next = target(block);
    if (next.title !== firstTarget.title || next.folder !== firstTarget.folder) throw new Error('请按稿件分开预览修改。');
    if (block.quote === undefined) result = block.value;
    else {
      const first = result.indexOf(block.quote);
      if (first >= 0 && result.indexOf(block.quote, first + 1) >= 0) throw new Error('原文出现多次，请补充上下文。');
      const range = first < 0 ? matchQuote(result, block.quote) : { start: first, end: first + block.quote.length, normalized: false };
      normalized ||= range.normalized;
      result = result.slice(0, range.start) + block.value + result.slice(range.end);
    }
    if (!result.trim() || result.length > 30000) throw new Error('修改后稿件不能为空或超过 30000 个字符。');
  }
  if (!newTitle && result === item.text) throw new Error('稿件没有变化。');
  return { id: item.id, title: item.title, folder: item.folder, newTitle, newFolder, original: item.text, result, count: blocks.length, normalized };
}

export function previewManuscriptEdits(item: Manuscript, raw: string): ManuscriptProposal {
  const blocks = parseBlocks(raw);
  if (blocks[0].target) return previewSequence(item, blocks);
  const edits = blocks.map(({ quote, value }) => {
    if (quote === undefined) return { start: 0, end: item.text.length, value, normalized: false };
    return { ...matchQuote(item.text, quote), value };
  });
  let result = item.text, boundary = item.text.length;
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    if (end > boundary) throw new Error('修改范围重叠，请合并相交的片段。');
    result = result.slice(0, start) + value + result.slice(end);
    boundary = start;
  }
  if (!result.trim() || result.length > 30000) throw new Error('修改后稿件不能为空或超过 30000 个字符。');
  if (result === item.text) throw new Error('稿件没有变化。');
  return { id: item.id, title: item.title, folder: item.folder, original: item.text, result, count: edits.length, normalized: edits.some(entry => entry.normalized) };
}

export function adoptManuscriptEdits(item: Manuscript, proposal: ManuscriptProposal) {
  if (proposal.newTitle) throw new Error('新稿须单独创建。');
  if (proposal.id !== item.id || proposal.title !== item.title || proposal.folder !== item.folder || proposal.original !== item.text) throw new Error('稿件已改变，请重新预览。');
  return { ...saveManuscriptVersion(item, item.text, 'edit'), text: proposal.result };
}
