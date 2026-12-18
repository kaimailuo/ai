import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { localDiagnosticSnapshotSchema, type LocalDiagnosticCheck, type LocalDiagnosticSnapshot } from '../shared/local-diagnostics';
import type { RecoveryOverview } from '../shared/recovery';
import type { ResourceSummary } from '../shared/resources';
import type { RecoveryStore } from './recovery-store';

async function storageProbe(directory: string): Promise<LocalDiagnosticCheck> {
  const probeDirectory = path.join(directory, 'diagnostics-v1');
  const probeFile = path.join(probeDirectory, `${randomUUID()}.probe`);
  const marker = `yingxu-diagnostics:${randomUUID()}`;
  try {
    await mkdir(probeDirectory, { recursive: true, mode: 0o700 });
    const handle = await open(probeFile, 'wx', 0o600);
    try { await handle.writeFile(marker, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    if (await readFile(probeFile, 'utf8') !== marker) throw new Error('探针回读不一致');
    return { id: 'storage-write', status: 'pass', detail: '本地诊断探针已写入、同步、回读并清理。' };
  } catch {
    return { id: 'storage-write', status: 'warn', detail: '本地诊断探针无法完成写入或回读；未修改项目、素材或成片。' };
  } finally {
    await rm(probeFile, { force: true });
    await rmdir(probeDirectory).catch(() => undefined);
  }
}

export async function localDiagnosticSnapshot(
  directory: string,
  overview: RecoveryOverview,
  resources: ResourceSummary | undefined,
  store: RecoveryStore,
): Promise<LocalDiagnosticSnapshot> {
  const checks: LocalDiagnosticCheck[] = [
    await storageProbe(directory),
    {
      id: 'recovery-records',
      status: overview.warnings.length ? 'warn' : 'pass',
      detail: overview.warnings.length ? `恢复记录读取有 ${overview.warnings.length} 条警告；原记录保持。` : '恢复草稿与任务索引读取完成。',
    },
    {
      id: 'resources',
      status: resources ? 'pass' : 'warn',
      detail: resources ? '已读取磁盘、内存和处理器快照；数值只代表本次检查。' : '本机资源快照读取失败；未修改项目或任务。',
    },
    { id: 'sidecar', status: 'not-probed', detail: '本地边界不探测或启动外部 sidecar。' },
    { id: 'credentials', status: 'not-probed', detail: '本地边界不读取真实 Key、钥匙串或凭据文件。' },
    { id: 'service', status: 'not-probed', detail: '本地边界不联网、不探测供应商服务或计费状态。' },
    { id: 'account', status: 'not-probed', detail: '本地边界不登录、不探测账户、激活或积分状态。' },
  ];
  return localDiagnosticSnapshotSchema.parse({ checks, cleanup: await store.cleanupPreview() });
}

/** 只用于测试／诊断，避免把原始目录内容带入报告。 */
export async function countDiagnosticProbeFiles(directory: string): Promise<number> {
  try { return (await readdir(path.join(directory, 'diagnostics-v1'))).length; } catch { return 0; }
}
