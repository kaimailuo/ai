import { speechClipSchema, type SpeechClip } from '../shared/speech';

// previewSpeech 已在主进程校验 PCM16，并以固定 44 字节 WAV 头重新封装。
// 直接按采样长度计时，避免播放器舍入后的时长与导出检查不符。
export async function localSpeechClip(path: string, text: string, preview: string): Promise<SpeechClip> {
  const prefix = 'data:audio/wav;base64,';
  if (!preview.startsWith(prefix)) throw new Error('无法读取本地 WAV 试听。');
  const raw = atob(preview.slice(prefix.length));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const header = new DataView(bytes.buffer);
  if (raw.slice(0, 4) !== 'RIFF' || raw.slice(8, 16) !== 'WAVEfmt ' || raw.slice(36, 40) !== 'data'
    || bytes.length < 44 || header.getUint32(40, true) !== bytes.length - 44) throw new Error('本地配音试听数据不完整。');
  const duration = (bytes.length - 44) / header.getUint32(28, true);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const localWaveHash = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
  return speechClipSchema.parse({ id: crypto.randomUUID(), text, path, duration, voice: '本地录音', model: '本地 WAV', speed: 1,
    createdAt: new Date().toISOString(), localWaveHash });
}
