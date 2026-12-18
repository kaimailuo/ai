import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { bookSelectionSchema, type BookSelectionEntry } from '../shared/book-selection';

const run = promisify(execFile);

function escapeXml(value: string): string {
  return value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&apos;');
}

function inlineString(reference: string, value: string, style?: number): string {
  const styleAttribute = style === undefined ? '' : ` s="${style}"`;
  return `<c r="${reference}" t="inlineStr"${styleAttribute}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function numberCell(reference: string, value: number): string {
  return `<c r="${reference}"><v>${Number.isFinite(value) ? value : 0}</v></c>`;
}

function booleanCell(reference: string, value: boolean): string {
  return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
}

function row(rowNumber: number, cells: string[]): string {
  return `<row r="${rowNumber}">${cells.join('')}</row>`;
}

function worksheet(entries: readonly BookSelectionEntry[]): string {
  const headers = ['书名', '作者', '赛道／主题', '来源链接', '备注', '人工佣金', '收藏', '已创作', '封面路径', '详情图数量', '创建时间', '记录 ID'];
  const rows = [row(1, headers.map((header, index) => inlineString(`${String.fromCharCode(65 + index)}1`, header, 1)))];
  entries.forEach((entry, index) => {
    const number = index + 2;
    rows.push(row(number, [
      inlineString(`A${number}`, entry.title),
      inlineString(`B${number}`, entry.author),
      inlineString(`C${number}`, entry.category),
      inlineString(`D${number}`, entry.sourceUrl),
      inlineString(`E${number}`, entry.notes),
      numberCell(`F${number}`, entry.commission),
      booleanCell(`G${number}`, entry.favorite),
      booleanCell(`H${number}`, entry.created),
      inlineString(`I${number}`, entry.coverPath ?? ''),
      numberCell(`J${number}`, entry.detailPaths.length),
      inlineString(`K${number}`, entry.createdAt),
      inlineString(`L${number}`, entry.id),
    ]));
  });
  const endRow = entries.length + 1;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:L${endRow}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="3" width="18" customWidth="1"/><col min="4" max="4" width="32" customWidth="1"/><col min="5" max="5" width="36" customWidth="1"/><col min="6" max="6" width="14" customWidth="1"/><col min="7" max="8" width="10" customWidth="1"/><col min="9" max="9" width="40" customWidth="1"/><col min="10" max="10" width="14" customWidth="1"/><col min="11" max="12" width="28" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A1:L${endRow}"/></worksheet>`;
}

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
const rootRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="完整书单" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const workbookRelationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="0"/><fonts count="2"><font><sz val="10"/><name val="Helvetica Neue"/></font><font><b/><sz val="10"/><name val="Helvetica Neue"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EEF5"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function coreProperties(): string {
  const timestamp = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>映序</dc:creator><cp:lastModifiedBy>映序</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:modified></cp:coreProperties>`;
}

export async function exportBookSelectionXlsx(file: string, raw: readonly BookSelectionEntry[]): Promise<string> {
  if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.xlsx') throw new Error('书单导出目标必须是本地 XLSX 文件。');
  const entries = bookSelectionSchema.parse(raw);
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'yingxu-book-selection-'));
  const packageDirectory = path.join(temporaryDirectory, 'package');
  const archive = `${file}.${randomUUID()}.tmp`;
  try {
    await mkdir(path.join(packageDirectory, '_rels'), { recursive: true });
    await mkdir(path.join(packageDirectory, 'xl', '_rels'), { recursive: true });
    await mkdir(path.join(packageDirectory, 'xl', 'worksheets'), { recursive: true });
    await mkdir(path.join(packageDirectory, 'docProps'), { recursive: true });
    const files: Array<[string, string]> = [
      ['[Content_Types].xml', contentTypes],
      ['_rels/.rels', rootRelationships],
      ['xl/workbook.xml', workbook],
      ['xl/_rels/workbook.xml.rels', workbookRelationships],
      ['xl/styles.xml', styles],
      ['xl/worksheets/sheet1.xml', worksheet(entries)],
      ['docProps/core.xml', coreProperties()],
    ];
    for (const [relative, content] of files) {
      const target = path.join(packageDirectory, relative);
      await writeFile(target, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    }
    await run('/usr/bin/zip', ['-q', '-r', archive, '[Content_Types].xml', '_rels', 'xl', 'docProps'], { cwd: packageDirectory, maxBuffer: 1024 * 1024 });
    await rename(archive, file);
    return file;
  } finally {
    await rm(archive, { force: true });
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
