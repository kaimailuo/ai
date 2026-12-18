import { mkdir, readFile, readdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { atomicJson } from './recovery-store';
import { splitScript } from '../shared/project';
import { fileCliCommandSchema, fileCliPresets, fileCliRequestSchema, fileCliResultSchema, fileCliSchemaDocument, fileCliStatusSchema, fileCliTaskSchema, type FileCliRequest, type FileCliResult, type FileCliStatus, type FileCliTask } from '../shared/file-cli';

const MAX_REQUEST_BYTES = 1024 * 1024;
const INTERVAL_MS = 2000;
const uuidSchema = z.string().uuid();
const settingsSchema = z.object({ enabled: z.boolean() }).strict();

async function ensureDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
}

async function listJson(directory: string): Promise<string[]> {
  try { return (await readdir(directory)).filter((name) => name.endsWith('.json')).sort(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
}

async function readBounded(file: string): Promise<unknown> {
  const info = await stat(file);
  if (!info.isFile() || info.size > MAX_REQUEST_BYTES) throw new Error('请求文件过大或不是普通文件。');
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}

export class FileCliService {
  readonly root: string;
  readonly inbox: string;
  readonly results: string;
  readonly tasks: string;
  readonly processed: string;
  private readonly settings: string;
  private enabled = false;
  private timer: NodeJS.Timeout | null = null;
  private scanning = false;
  private initialized = false;

  constructor(root: string) {
    if (!path.isAbsolute(root)) throw new Error('文件式 CLI 根目录必须是绝对路径。');
    this.root = root; this.inbox = path.join(root, 'inbox'); this.results = path.join(root, 'results'); this.tasks = path.join(root, 'tasks'); this.processed = path.join(root, 'processed'); this.settings = path.join(root, 'settings.json');
  }

  private async prepareDirectories(): Promise<void> {
    await Promise.all([this.root, this.inbox, this.results, this.tasks, this.processed].map(ensureDirectory));
  }

  private async initialize(): Promise<void> {
    if (this.initialized) return;
    await this.prepareDirectories();
    try { this.enabled = settingsSchema.parse(JSON.parse(await readFile(this.settings, 'utf8')) as unknown).enabled; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.enabled = false; }
    this.initialized = true;
    if (this.enabled) this.startTimer();
  }

  async prepare(): Promise<void> { await this.initialize(); }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.scanOnce().catch(() => console.warn('文件式 CLI 扫描失败，请检查本机目录和磁盘空间。'));
    }, INTERVAL_MS);
    this.timer.unref?.();
  }

  async status(): Promise<FileCliStatus> {
    await this.prepare();
    const [pending, resultCount, taskCount] = await Promise.all([listJson(this.inbox), listJson(this.results), listJson(this.tasks)]);
    return fileCliStatusSchema.parse({ root: this.root, inbox: this.inbox, results: this.results, tasks: this.tasks, processed: this.processed, enabled: this.enabled, intervalMs: INTERVAL_MS, pending: pending.length, resultCount: resultCount.length, taskCount: taskCount.length });
  }

  async setEnabled(enabled: boolean): Promise<FileCliStatus> {
    await this.initialize();
    this.enabled = z.boolean().parse(enabled);
    await atomicJson(this.settings, { enabled: this.enabled });
    if (this.enabled) { this.startTimer(); await this.scanOnce(); }
    else if (this.timer) { clearInterval(this.timer); this.timer = null; }
    return this.status();
  }

  async stop(): Promise<void> {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    while (this.scanning) await new Promise((resolve) => setTimeout(resolve, 10));
  }

  async scanOnce(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      await this.initialize();
      for (const name of await listJson(this.inbox)) {
        await this.processFile(path.join(this.inbox, name));
      }
    } finally { this.scanning = false; }
  }

  private async processFile(file: string): Promise<void> {
    let request: FileCliRequest | undefined;
    let rawId = uuidSchema.parse(randomUUID());
    let command: FileCliRequest['command'] = 'status';
    const createdAt = new Date().toISOString();
    try {
      const raw = await readBounded(file);
      if (raw && typeof raw === 'object' && 'id' in raw && typeof raw.id === 'string') {
        const candidate = uuidSchema.safeParse(raw.id); if (candidate.success) rawId = candidate.data;
      }
      const parsed = fileCliRequestSchema.parse(raw);
      request = parsed; rawId = parsed.id; command = parsed.command;
    } catch (error) {
      if (!await this.hasResult(rawId)) await this.writeFailure(rawId, command, createdAt, errorMessage(error));
      await this.archive(file, rawId);
      return;
    }
    const resultPath = path.join(this.results, `${request.id}.json`);
    if (await this.hasResult(request.id)) { await this.archive(file, request.id); return; }
    const task: FileCliTask = fileCliTaskSchema.parse({ id: request.id, command: request.command, state: 'running', createdAt, updatedAt: createdAt });
    await atomicJson(path.join(this.tasks, `${request.id}.json`), task);
    try {
      const value = await this.execute(request);
      const finishedAt = new Date().toISOString();
      const result: FileCliResult = fileCliResultSchema.parse({ id: request.id, command: request.command, ok: true, createdAt, finishedAt, result: value });
      await atomicJson(resultPath, result);
      await atomicJson(path.join(this.tasks, `${request.id}.json`), { ...task, state: 'done', updatedAt: finishedAt });
    } catch (error) {
      await this.writeFailure(request.id, request.command, createdAt, errorMessage(error));
    } finally { await this.archive(file, request.id); }
  }

  private async execute(request: FileCliRequest): Promise<unknown> {
    if (request.command === 'schema') return fileCliSchemaDocument;
    if (request.command === 'presets') return fileCliPresets;
    if (request.command === 'status') {
      const current = await this.status();
      return { pending: current.pending, resultCount: current.resultCount, taskCount: current.taskCount, intervalMs: current.intervalMs };
    }
    return { scenes: splitScript(request.script!) };
  }

  private async writeFailure(id: string, command: FileCliRequest['command'], createdAt: string, error: string): Promise<void> {
    const finishedAt = new Date().toISOString();
    const bounded = error.slice(0, 2000);
    const result: FileCliResult = fileCliResultSchema.parse({ id: uuidSchema.safeParse(id).success ? id : uuidSchema.parse(randomUUID()), command: fileCliCommandSchema.parse(command), ok: false, createdAt, finishedAt, error: bounded });
    await atomicJson(path.join(this.results, `${result.id}.json`), result);
    await atomicJson(path.join(this.tasks, `${result.id}.json`), fileCliTaskSchema.parse({ id: result.id, command: result.command, state: 'failed', createdAt, updatedAt: finishedAt, error: bounded }));
  }

  private async hasResult(id: string): Promise<boolean> {
    try { await stat(path.join(this.results, id + '.json')); return true; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }

  private async archive(file: string, id: string): Promise<void> {
    const safeId = uuidSchema.safeParse(id).success ? id : uuidSchema.parse(randomUUID());
    const target = path.join(this.processed, safeId + '-' + randomUUID() + '.json');
    try { await rename(file, target); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}

function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }
