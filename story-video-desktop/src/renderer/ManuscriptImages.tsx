import { useState } from 'react';
import { MAX_CHAT_IMAGES, MAX_JPEG_BYTES } from '../shared/manuscript-chat';

export interface ChatImage { data: string; bytes: Uint8Array; }

export async function compressImages(files: File[], current: number) {
  if (current + files.length > MAX_CHAT_IMAGES) throw new Error('每轮最多 6 张图片。');
  const images: ChatImage[] = [];
  for (const file of files) {
    if (!file.size || file.size > 60 * 1024 ** 2 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('请选择 60 MiB 以内的 JPG、PNG 或 WebP 图片。');
    }
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('无法解码图片，请检查文件。'); });
    try {
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法压缩图片。');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
      if (!data || !data.startsWith('/9j/') || data.length > Math.ceil(MAX_JPEG_BYTES / 3) * 4) throw new Error('图片压缩失败或超过 5 MiB。');
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      if (bytes.length > MAX_JPEG_BYTES) throw new Error('压缩后的图片超过 5 MiB。');
      images.push({ data, bytes });
    } finally { bitmap.close(); }
  }
  return images;
}

export function HistoryImages({ paths }: { paths: string[] }) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  async function load() {
    const api = window.desktop;
    if (!api) return;
    setLoading(true);
    try { setPreviews(await Promise.all(paths.map(path => api.previewImage(path).catch(() => '')))); }
    finally { setLoading(false); }
  }
  return <div className="manuscript-images">
    <button className="text-button" disabled={loading || !window.desktop} onClick={() => void load()}>查看本轮 {paths.length} 张图片</button>
    {previews.map((src, i) => src ? <img key={i} src={src} alt={'历史图片 ' + (i + 1)} /> : <span key={i}>图片 {i + 1} 不可用</span>)}
  </div>;
}
