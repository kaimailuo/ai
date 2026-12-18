import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { voiceLabPreviewRequestSchema, voiceLabPreviewSchema, type VoiceLabPreview, type VoiceLabPreviewProgress, type VoiceLabPreviewRequest } from '../shared/voice-lab';

const SAMPLE_RATE = 24_000;
const MAX_SECONDS = 60;
const SEGMENT_CHARS = 240;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function splitPreviewText(text: string): string[] {
  const characters = Array.from(text.trim());
  const segments: string[] = [];
  for (let offset = 0; offset < characters.length; offset += SEGMENT_CHARS) segments.push(characters.slice(offset, offset + SEGMENT_CHARS).join(''));
  return segments;
}

function voiceFrequency(voice: string): number {
  const hash = createHash('sha256').update(voice).digest();
  return 220 + (hash.readUInt16BE(0) % 180);
}

function wavHeader(dataBytes: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(dataBytes + 36, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24); header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(dataBytes, 40);
  return header;
}

function renderSegment(text: string, duration: number, frequency: number): Buffer {
  const frames = Math.max(1, Math.round(duration * SAMPLE_RATE));
  const data = Buffer.alloc(frames * 2);
  const fadeFrames = Math.min(Math.round(SAMPLE_RATE * 0.04), Math.floor(frames / 2));
  for (let frame = 0; frame < frames; frame += 1) {
    const fadeIn = fadeFrames ? Math.min(1, frame / fadeFrames) : 1;
    const fadeOut = fadeFrames ? Math.min(1, (frames - 1 - frame) / fadeFrames) : 1;
    const envelope = Math.min(fadeIn, fadeOut);
    const char = text.charCodeAt(frame % Math.max(1, text.length));
    const wobble = 1 + ((char % 13) - 6) / 400;
    const value = Math.sin((frame / SAMPLE_RATE) * Math.PI * 2 * frequency * wobble) * 0.12 * envelope;
    data.writeInt16LE(Math.round(value * 32767), frame * 2);
  }
  return data;
}

export function buildVoiceLabPreviewWav(request: VoiceLabPreviewRequest): { buffer: Buffer; duration: number; segments: number } {
  const parsed = voiceLabPreviewRequestSchema.parse(request);
  const segments = splitPreviewText(parsed.text);
  const rawDurations = segments.map((segment) => clamp(0.35 + segment.length / 18 / parsed.speed, 0.35, 8));
  const scale = Math.min(1, MAX_SECONDS / rawDurations.reduce((sum, value) => sum + value, 0));
  const durations = rawDurations.map((value) => value * scale);
  const frequency = voiceFrequency(parsed.voice);
  const chunks = segments.map((segment, index) => renderSegment(segment, durations[index], frequency + index * 7));
  const data = Buffer.concat(chunks);
  const duration = data.length / 2 / SAMPLE_RATE;
  return { buffer: Buffer.concat([wavHeader(data.length), data]), duration, segments: segments.length };
}

/** 生成仅供本地试听的确定性 PCM16 WAV，不连接 TTS、网络或模型服务。 */
export async function generateVoiceLabPreview(
  request: VoiceLabPreviewRequest,
  directory: string,
  onProgress?: (progress: VoiceLabPreviewProgress) => void,
): Promise<VoiceLabPreview> {
  const parsed = voiceLabPreviewRequestSchema.parse(request);
  const segments = splitPreviewText(parsed.text);
  for (let index = 0; index < segments.length; index += 1) {
    onProgress?.({ completed: index, total: segments.length, message: `准备第 ${index + 1}/${segments.length} 段本地试听` });
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  const rendered = buildVoiceLabPreviewWav(parsed);
  await mkdir(directory, { recursive: true });
  const id = randomUUID();
  const filePath = path.join(directory, `${id}.wav`);
  await writeFile(filePath, rendered.buffer, { mode: 0o600 });
  onProgress?.({ completed: segments.length, total: segments.length, message: `本地试听已生成，共 ${segments.length} 段` });
  return voiceLabPreviewSchema.parse({
    id, path: filePath, text: parsed.text.trim(), voice: parsed.voice.trim(), speed: parsed.speed,
    duration: rendered.duration, segments: rendered.segments, model: 'voice-lab-local-fixed', createdAt: new Date().toISOString(),
  });
}
