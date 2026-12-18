import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, open, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { z } from 'zod';
import { projectSchema, type Project } from '../shared/project';
import type { ManuscriptTurn } from '../shared/manuscript-chat';
import { fileDigest } from './render-cache';
import { atomicJson } from './recovery-store';

const MAX_TOTAL = 2 * 1024 ** 3;
const MAX_PROJECT = 32 * 1024 ** 2;
const packageSchema = z.object({ format: z.literal('yingxu-portable-project'), version: z.literal(1), project: projectSchema,
  workspaceMedia: z.literal(true).optional(),
  files: z.array(z.object({ file: z.string().regex(/^assets\/[a-f0-9-]{36}\.[a-z0-9]{1,8}$/), bytes: z.number().int().positive().max(1024 ** 3), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict()).max(2500),
}).strict();

/** 只处理当前可用路径字段；历史审核快照作为历史记录保留，迁移后按原机制过期。 */
function mapMedia(project: Project, map: (file: string) => string, workspaceMedia: boolean): Project {
  const mapTurn = (turn: ManuscriptTurn) => ({ ...turn, imagePaths: turn.imagePaths?.map(map) });
  // 旧包的工作台字段是独立的本机记录，未收入原始文件清单。
  const workspace = workspaceMedia ? {
    bookSelection: project.bookSelection?.map(book => ({ ...book,
      coverPath: book.coverPath ? map(book.coverPath) : null, detailPaths: book.detailPaths.map(map),
    })),
    playgroundJobs: project.playgroundJobs?.map(job => ({ ...job,
      referencePaths: job.referencePaths.map(map),
      assets: job.assets.map(asset => ({ ...asset, path: map(asset.path) })),
    })),
    voiceLab: project.voiceLab && { ...project.voiceLab,
      profiles: project.voiceLab.profiles.map(profile => ({ ...profile, samplePath: profile.samplePath ? map(profile.samplePath) : null })),
      history: project.voiceLab.history.map(entry => ({ ...entry, path: entry.path ? map(entry.path) : '' })),
    },
  } : {};
  return { ...project, ...workspace, narrationPath: project.narrationPath ? map(project.narrationPath) : null, bgmPath: project.bgmPath ? map(project.bgmPath) : null,
    ...(project.visualLibrary ? { visualLibrary: { ...project.visualLibrary, characters: project.visualLibrary.characters.map((card) => ({ ...card, referencePaths: card.referencePaths.map(map) })) } } : {}),
    ...(project.assetAlbums ? { assetAlbums: project.assetAlbums.map((album) => ({ ...album, items: album.items.map((item) => ({ ...item, path: map(item.path) })) })) } : {}),
    ...(project.scriptDesk ? { scriptDesk: project.scriptDesk.map(item => ({ ...item, turns: item.turns?.map(mapTurn),
      otherSessions: item.otherSessions?.map(session => ({ ...session, turns: session.turns.map(mapTurn) })),
    })) } : {}),
    scenes: project.scenes.map((scene) => ({ ...scene, imagePath: scene.imagePath ? map(scene.imagePath) : null,
      ...(scene.video ? { video: { ...scene.video, path: map(scene.video.path) } } : {}),
      ...(scene.videoVersions ? { videoVersions: scene.videoVersions.map((video) => ({ ...video, path: map(video.path) })) } : {}),
      ...(scene.soundEffects ? { soundEffects: scene.soundEffects.map((effect) => ({ ...effect, path: map(effect.path) })) } : {}),
      ...(scene.imageVersions ? { imageVersions: scene.imageVersions.map((image) => ({ ...image, path: map(image.path) })) } : {}),
      ...(scene.speech ? { speech: { ...scene.speech, path: map(scene.speech.path) } } : {}),
    })),
  };
}

async function boundedJson(file: string, maximum: number): Promise<unknown> {
  const handle = await open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > maximum) throw new Error('项目文件超过 32 MiB 或不是普通文件。');
    const buffer = Buffer.alloc(before.size + 1); let count = 0;
    while (count < buffer.length) { const next = await handle.read(buffer, count, buffer.length - count, count); if (!next.bytesRead) break; count += next.bytesRead; }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('项目文件读取时改变，请重新打开。');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, count)).replace(/^\uFEFF/u, '')) as unknown;
  } finally { await handle.close(); }
}

export async function packageProject(raw: Project, parent: string, options: { signal: AbortSignal; onProgress?(completed: number, total: number): void }): Promise<string> {
  const project = projectSchema.parse(raw); options.signal.throwIfAborted();
  if (!path.isAbsolute(parent) || !(await stat(parent)).isDirectory()) throw new Error('请选择本地目标目录。');
  const sources = new Map<string, string>();
  const portable = mapMedia(project, (file) => {
    if (!path.isAbsolute(file)) throw new Error('打包前请先打开原项目，将素材关联为本地绝对路径。');
    if (!sources.has(file)) {
      const ext = path.extname(file).slice(1).toLowerCase();
      if (!/^[a-z0-9]{1,8}$/.test(ext)) throw new Error('素材扩展名不支持安全打包。');
      sources.set(file, `assets/${randomUUID()}.${ext}`);
    }
    return sources.get(file)!;
  }, true);
  if (sources.size > 2500) throw new Error('项目引用超过 2500 个文件，请先精简历史版本引用。');
  let totalBytes = 0; const plannedSizes = new Map<string, number>();
  for (const file of sources.keys()) {
    options.signal.throwIfAborted(); const info = await stat(file);
    if (!info.isFile() || info.size <= 0 || info.size > 1024 ** 3) throw new Error('素材缺失、不是普通文件或超过单文件 1 GiB，未打包。');
    totalBytes += info.size; plannedSizes.set(file, info.size);
  }
  const disk = await statfs(parent);
  if (totalBytes > MAX_TOTAL || disk.bavail * disk.bsize < totalBytes + MAX_PROJECT + 512 * 1024 ** 2) throw new Error('素材超过总量 2 GiB 或目标磁盘可用空间不足。');
  const title = Array.from(project.title).slice(0, 50).map((char) => char.charCodeAt(0) < 32 || '/\\:'.includes(char) ? '-' : char).join('');
  const id = randomUUID(); const work = path.join(parent, `.yingxu-package-${id}`); const target = path.join(parent, `映序项目-${title}-${id}`);
  await mkdir(work, { mode: 0o700 });
  try {
    await mkdir(path.join(work, 'assets'), { mode: 0o700 });
    const files: z.infer<typeof packageSchema>['files'] = []; let copied = 0;
    for (const [source, file] of sources) {
      options.signal.throwIfAborted();
      const handle = await open(source, 'r');
      try {
        const before = await handle.stat();
        if (!before.isFile() || before.size !== plannedSizes.get(source) || copied + before.size > totalBytes) throw new Error('素材在打包期间改变或超过预算。');
        const hash = createHash('sha256'); let bytes = 0;
        await pipeline(handle.createReadStream({ autoClose: false }), new Transform({ transform(chunk: Buffer, _encoding, done) {
          bytes += chunk.length;
          if (bytes > before.size) { done(new Error('素材在打包期间变大。')); return; }
          hash.update(chunk); done(null, chunk);
        } }), createWriteStream(path.join(work, file), { flags: 'wx', mode: 0o600 }), { signal: options.signal });
        const after = await handle.stat(); const sha256 = hash.digest('hex');
        if (bytes !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs || await fileDigest(path.join(work, file), options.signal) !== sha256) throw new Error('素材复制期间改变或哈希核验失败。');
        files.push({ file, bytes, sha256 }); copied += bytes;
        options.onProgress?.(files.length, sources.size);
      } finally { await handle.close(); }
    }
    const serialized = JSON.stringify(packageSchema.parse({ format: 'yingxu-portable-project', version: 1, workspaceMedia: true, project: portable, files }), null, 2);
    if (Buffer.byteLength(serialized) > MAX_PROJECT) throw new Error('打包项目及清单超过 32 MiB。');
    await writeFile(path.join(work, '项目.yingxu.json'), serialized, { flag: 'wx', mode: 0o600 });
    options.signal.throwIfAborted(); await rename(work, target);
    return path.join(target, '项目.yingxu.json');
  } catch (error) { await rm(work, { recursive: true, force: true }); throw error; }
}

export async function readProjectFile(file: string, signal = new AbortController().signal): Promise<Project> {
  const raw = await boundedJson(file, MAX_PROJECT);
  if (!raw || typeof raw !== 'object' || !('format' in raw) || raw.format !== 'yingxu-portable-project') return projectSchema.parse(raw);
  const bundle = packageSchema.parse(raw); const directory = await realpath(path.dirname(file));
  if (new Set(bundle.files.map((entry) => entry.file)).size !== bundle.files.length || bundle.files.reduce((sum, entry) => sum + entry.bytes, 0) > MAX_TOTAL) throw new Error('项目包清单重复或超过总量 2 GiB。');
  const entries = new Map(bundle.files.map((entry) => [entry.file, entry])); const verified = new Map<string, string>();
  const references = new Set<string>(); mapMedia(bundle.project, (value) => { references.add(value); return value; }, !!bundle.workspaceMedia);
  if (references.size !== entries.size) throw new Error('项目包的素材引用与清单不一致。');
  for (const name of references) {
    signal.throwIfAborted(); const entry = entries.get(name);
    if (!entry) throw new Error('项目包包含未登记、绝对路径或越界素材引用。');
    const target = await realpath(path.join(directory, name)); const relative = path.relative(directory, target);
    if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) throw new Error('项目包素材指向目录外部，拒绝打开。');
    const info = await stat(target);
    if (!info.isFile() || info.size !== entry.bytes || await fileDigest(target, signal) !== entry.sha256) throw new Error('项目包素材缺失或 SHA-256 不匹配，未替换当前项目。');
    verified.set(name, target);
  }
  return projectSchema.parse(mapMedia(bundle.project, (name) => verified.get(name)!, !!bundle.workspaceMedia));
}

/** 普通另存不得把可迁移素材包清单降级为绝对路径项目。编辑后请另存 JSON 或重新打包。 */
export async function saveProjectFile(file: string, raw: Project): Promise<void> {
  const project = projectSchema.parse(raw);
  if (Buffer.byteLength(JSON.stringify(project, null, 2)) > MAX_PROJECT) throw new Error('项目及改写记录超过 32 MiB，请精简内容后再保存。');
  try {
    const existing = await boundedJson(file, MAX_PROJECT);
    if (existing && typeof existing === 'object' && 'format' in existing && existing.format === 'yingxu-portable-project') {
      throw new Error('此文件是素材包清单，不能用普通项目覆盖。请另选 JSON 文件名，或使用「打包素材」创建新的完整项目包。');
    }
  } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause; }
  await atomicJson(file, project);
}
