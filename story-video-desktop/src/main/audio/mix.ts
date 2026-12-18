import path from 'node:path';
import { stat, statfs, writeFile } from 'node:fs/promises';
import type { Project } from '../../shared/project';
import { audioFadeFilters, audioTrackFilter, defaultAudioEdit, type TrackEdit } from '../../shared/audio-edit';
import { sceneWave } from './scene-wave';
import { videoInput } from '../video-clips';
import { videoAudioTempoFilters } from '../../shared/video-clip';

export type AudioRunner = (args: string[], duration: number) => Promise<void>;

/** 试听与 MP4 共用相同音轨准备及混音图；滤镜参数只来自已校验的数值字段。 */
export async function prepareAudioMix(project: Project, work: string, signal: AbortSignal, run: AudioRunner, effectDurations: ReadonlyMap<string, number>, inputStart = 0) {
  const total = project.scenes.reduce((sum, scene) => sum + Math.round(scene.duration * 30) / 30, 0);
  const edit = project.audioEdit ?? defaultAudioEdit;
  let narrationPath = project.narrationPath;
  if (project.narrationMode === 'scenes') {
    const audioNames: string[] = [];
    for (const [index, scene] of project.scenes.entries()) {
      signal.throwIfAborted(); const wave = await sceneWave(scene, index); const input: string[] = [];
      if (wave) {
        const source = path.join(work, `speech-source-${index}.wav`); await writeFile(source, wave.buffer, { flag: 'wx', mode: 0o600 }); input.push('-i', source);
      } else input.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
      const name = `speech-${index}.wav`; audioNames.push(name);
      const duration = Math.round(scene.duration * 30) / 30;
      const fades = wave && scene.speechFade ? audioFadeFilters(wave.duration, scene.speechFade) : '';
      const filter = `aresample=48000,apad,atrim=end_sample=${Math.round(duration * 48000)},asetpts=N/SR/TB${fades}`;
      await run([...input, '-af', filter, '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', name], scene.duration);
    }
    await writeFile(path.join(work, 'speech.txt'), audioNames.map((name) => `file '${name}'`).join('\n'));
    await run(['-f', 'concat', '-safe', '1', '-i', 'speech.txt', '-c:a', 'copy', 'narration.wav'], total);
    narrationPath = path.join(work, 'narration.wav');
  }
  async function trimmed(file: string, options: TrackEdit, name: string): Promise<string> {
    if (!options.start && options.end === null) return file;
    const disk = await statfs(work);
    if (disk.bavail * disk.bsize < total * 48000 * 4 + 512 * 1024 ** 2) throw new Error('音轨裁切临时空间不足，请缩短项目或更换输出磁盘。');
    const target = path.join(work, `${name}-trimmed.wav`);
    const filter = `atrim=start=${options.start}${options.end === null ? '' : `:end=${options.end}`},asetpts=PTS-STARTPTS,aresample=48000`;
    await run(['-i', file, '-vn', '-af', filter, '-t', String(total), '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', target], total);
    if ((await stat(target)).size < 128) throw new Error('裁切范围没有可播放音频，请核对开始和结束时间。');
    return target;
  }
  const inputs: string[] = []; const filters: string[] = []; const tracks: string[] = []; let inputIndex = inputStart;
  let sceneOffset = 0;
  if (project.scenes.some((scene) => scene.video && scene.video.volume > 0)) {
    const names: string[] = [];
    for (const [index, scene] of project.scenes.entries()) {
      signal.throwIfAborted();
      const name = `source-audio-${index}.wav`; names.push(name);
      const input = scene.video && scene.video.volume > 0 ? [...videoInput(scene.video.path, scene.video.start), '-map', '0:a:0'] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
      const speed = scene.video?.speed ?? 1;
      const duration = Math.round(scene.duration * 30) / 30;
      const filter = `aresample=48000${videoAudioTempoFilters(speed)},apad,atrim=duration=${duration},asetpts=N/SR/TB,volume=${scene.video?.volume ?? 0}${audioFadeFilters(duration, scene.video ?? {})}`;
      await run([...input, '-vn', '-af', filter, '-t', String(duration), '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', name], duration);
    }
    await writeFile(path.join(work, 'source-audio.txt'), names.map((name) => `file '${name}'`).join('\n'));
    await run(['-f', 'concat', '-safe', '1', '-i', 'source-audio.txt', '-c:a', 'copy', 'source-audio.wav'], total);
    inputs.push('-i', path.join(work, 'source-audio.wav')); filters.push(`[${inputIndex++}:a]anull[sourceaudio]`); tracks.push('[sourceaudio]');
  }
  for (const [sceneIndex, scene] of project.scenes.entries()) {
    const duration = Math.round(scene.duration * 30) / 30;
    for (const [effectIndex, effect] of (scene.soundEffects ?? []).entries()) {
      if (effect.start >= duration) throw new Error(`第 ${sceneIndex + 1} 镜的第 ${effectIndex + 1} 条音效起点超过镜头时长。`);
      const sourceDuration = effectDurations.get(effect.path);
      if (!sourceDuration) throw new Error('尚未确认音效时长，请重新检查素材。');
      const available = Math.min(sourceDuration, duration - effect.start);
      const delay = Math.round((sceneOffset + effect.start) * 48000);
      inputs.push('-i', effect.path);
      const label = `effect${sceneIndex}_${effectIndex}`;
      filters.push(`[${inputIndex++}:a:0]aresample=48000,asetpts=N/SR/TB,atrim=duration=${available},volume=${effect.volume}${audioFadeFilters(available, effect)},adelay=${delay}S:all=1[${label}]`);
      tracks.push(`[${label}]`);
    }
    sceneOffset += duration;
  }
  if (narrationPath) {
    // 按镜配音保持分镜边界，不应用全片音源裁切；音量和片头尾淡化作用于混合后的整轨。
    const source = project.narrationMode === 'scenes' ? narrationPath : await trimmed(narrationPath, edit.narration, 'narration');
    inputs.push('-i', source); filters.push(`[${inputIndex++}:a]${audioTrackFilter(total, edit.narration, edit.narrationVolume)}[narration]`); tracks.push('[narration]');
  }
  if (project.bgmPath) {
    const source = await trimmed(project.bgmPath, edit.bgm, 'bgm');
    inputs.push(...(edit.bgmLoop ? ['-stream_loop', '-1'] : []), '-i', source);
    filters.push(`[${inputIndex++}:a]${audioTrackFilter(total, edit.bgm, project.bgmVolume)}[bgm]`); tracks.push('[bgm]');
  }
  if (!tracks.length) { inputs.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'); filters.push(`[${inputIndex}:a]anull[audio]`); }
  else {
    const mix = tracks.length === 1 ? 'anull' : `amix=inputs=${tracks.length}:duration=longest:normalize=0,alimiter=limit=0.95:level=0`;
    filters.push(`${tracks.join('')}${mix},apad=whole_len=${Math.round(total * 48000)}[audio]`);
  }
  return { inputs, filters, total };
}
