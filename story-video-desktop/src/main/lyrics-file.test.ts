import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readLyricsFile } from './lyrics-file';
import { buildMusicVideo } from '../shared/music-video';
import { createProject } from '../shared/project';
import { compileProjectCaptions } from '../shared/captions';

test('原生选择后的 UTF-8／BOM LRC 只读导入，复用既有预览、偏移及跨镜时间；源和项目保持', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/lyrics-file-test-'));
  try {
    const file = path.join(directory, '歌词.LRC'); const text = '\uFEFF[ti:测试]\r\n[offset:100]\r\n[00:00.500]开场\r\n[00:02.500]跨镜歌词\r\n[00:05.000]\r\n[00:06.000]尾声';
    await writeFile(file, text); const source = await readFile(file); const result = await readLyricsFile(file);
    assert.equal(result.name, '歌词.LRC'); assert.equal(result.lineCount, 4); assert.equal(result.text, text.slice(1));
    const project = createProject(); project.bgmPath = '/local/music.wav'; const before = structuredClone(project);
    const preview = buildMusicVideo(project, result.text, 9, 3);
    assert.deepEqual(compileProjectCaptions(preview).map(({ startFrame, endFrame }) => [startFrame, endFrame]), [[18, 78], [78, 90], [90, 153], [183, 270]]);
    assert.deepEqual(project, before); assert.deepEqual(await readFile(file), source);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('歌词非 UTF-8、超限、错误标签、逐字标签、目录／符号链接及相对路径明确拒绝', async () => {
  const directory = await mkdtemp(path.resolve('artifacts/lyrics-file-invalid-'));
  try {
    const file = path.join(directory, '歌词.lrc');
    for (const contents of [Buffer.from([0xff, 0xfe, 0, 0]), Buffer.alloc(400001, 65), Buffer.alloc(0), Buffer.from('没有时间标签'), Buffer.from('[00:60]错误'), Buffer.from('[00:01]<00:01>逐字')]) {
      await writeFile(file, contents); await assert.rejects(readLyricsFile(file)); assert.deepEqual(await readFile(file), contents);
    }
    const folder = path.join(directory, '目录.lrc'); await mkdir(folder); await assert.rejects(readLyricsFile(folder));
    const link = path.join(directory, '链接.lrc'); await symlink(file, link); await assert.rejects(readLyricsFile(link));
    await assert.rejects(readLyricsFile('relative.lrc')); await assert.rejects(readLyricsFile(path.join(directory, '歌词.txt')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
