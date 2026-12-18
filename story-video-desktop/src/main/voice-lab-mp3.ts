import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadPcmWave } from './audio/wav';
import { runFfmpeg } from './exporter';
import { resolveFfmpeg } from './media-files';

/**
 * 将本地固定试听 WAV 编码为 MP3。
 * 临时文件只写入目标目录，成功后原子移动到用户选择的位置；源 WAV 始终保留。
 */
export async function encodeVoiceLabPreviewMp3(source: string, target: string): Promise<void> {
  if (!path.isAbsolute(source) || path.extname(source).toLowerCase() !== '.wav') throw new Error('配音实验室试听源必须是本地 WAV 文件。');
  if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.mp3') throw new Error('MP3 保存路径必须以 .mp3 结尾。');
  const wave = await loadPcmWave(source);
  const targetDirectory = path.dirname(target);
  await mkdir(targetDirectory, { recursive: true });
  const temporaryDirectory = await mkdtemp(path.join(targetDirectory, '.voice-lab-mp3-'));
  const temporaryFile = path.join(temporaryDirectory, 'preview.mp3');
  try {
    const binary = await resolveFfmpeg();
    await runFfmpeg(binary, [
      '-i', source,
      '-vn',
      '-map_metadata', '-1',
      '-codec:a', 'libmp3lame',
      '-b:a', '128k',
      '-ar', String(wave.sampleRate),
      '-ac', String(wave.channels),
      temporaryFile,
    ], {
      signal: new AbortController().signal,
      cwd: temporaryDirectory,
      duration: wave.duration,
      progress() {},
    });
    const encoded = await readFile(temporaryFile);
    if (encoded.length < 128 || !(encoded.subarray(0, 3).toString('ascii') === 'ID3' || encoded[0] === 0xff)) {
      throw new Error('FFmpeg 未生成可识别的 MP3 文件。');
    }
    await rename(temporaryFile, target);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
