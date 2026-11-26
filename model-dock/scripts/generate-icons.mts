import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

// 为独立应用生成本地品牌图标，不依赖在线图片或原产品资源。
function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type); const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}
function png(size: number): Buffer {
  const pixels = Buffer.alloc((size * 4 + 1) * size);
  const lineDistance = (x: number, y: number, x1: number, y1: number, x2: number, y2: number): number => {
    const dx = x2 - x1; const dy = y2 - y1; const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = (x + .5) * 64 / size; const py = (y + .5) * 64 / size;
    const rounded = Math.hypot(Math.max(Math.abs(px - 32) - 16, 0), Math.max(Math.abs(py - 32) - 16, 0)) - 14;
    let distance = Math.min(...([[18, 18], [46, 18], [18, 46], [46, 46]] as const).map(([cx, cy]) => Math.abs(Math.hypot(px - cx, py - cy) - 6)));
    for (const [x1, y1, x2, y2] of [[24, 18, 24, 46], [40, 18, 40, 46], [18, 24, 46, 24], [18, 40, 46, 40]] as const) distance = Math.min(distance, lineDistance(px, py, x1, y1, x2, y2));
    const coverage = Math.max(0, Math.min(1, (2 - distance) * size / 64));
    const offset = y * (size * 4 + 1) + 1 + x * 4;
    pixels[offset] = Math.round(245 + (208 - 245) * coverage); pixels[offset + 1] = Math.round(233 + (117 - 233) * coverage); pixels[offset + 2] = Math.round(223 + (70 - 223) * coverage); pixels[offset + 3] = Math.round(255 * Math.max(0, Math.min(1, -rounded * size / 64)));
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}
const directory = resolve('resources'); mkdirSync(directory, { recursive: true });
const image = png(512); const small = png(256);
const icnsChunk = (name: string, content: Buffer): Buffer => { const header = Buffer.alloc(8); header.write(name); header.writeUInt32BE(content.length + 8, 4); return Buffer.concat([header, content]); };
const content = Buffer.concat([icnsChunk('ic08', small), icnsChunk('ic09', image)]); const header = Buffer.alloc(8); header.write('icns'); header.writeUInt32BE(content.length + 8, 4);
writeFileSync(resolve(directory, 'icon.icns'), Buffer.concat([header, content])); writeFileSync(resolve(directory, 'icon.png'), image);
const ico = Buffer.alloc(22); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(small.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync(resolve(directory, 'icon.ico'), Buffer.concat([ico, small]));
console.log('已生成 ModelDock 的 PNG / ICNS / ICO 品牌图标');
