import { statfs } from 'node:fs/promises';
import os from 'node:os';
import type { Project } from '../shared/project';
import { resourceSummarySchema } from '../shared/resources';
import type { QueueAdmission } from '../shared/render-queue';

export const DISK_RESERVE = 512 * 1024 ** 2;
export function exportBudget(project: Project, width: number, height: number): number {
  const seconds = project.scenes.reduce((sum, scene) => sum + Math.round(scene.duration * 30) / 30, 0);
  // 两份编码视频、逐镜栅格图、PCM 准备／裁切和字幕工作空间的保守预算。
  return DISK_RESERVE + Math.ceil(seconds * (2 * 12_000_000 / 8 + 48000 * 4 * 6) + width * height * 4 * (project.scenes.length + 8));
}
export async function assertDiskBudget(directory: string, required: number, probe: (directory: string) => Promise<number> = async (file) => { const disk = await statfs(file); return disk.bavail * disk.bsize; }): Promise<void> {
  const available = await probe(directory);
  if (!Number.isFinite(available) || available < required) throw new Error(`磁盘空间不足：本次处理至少需约 ${Math.ceil(required / 1024 ** 2)} MiB 可用空间，请更换目标磁盘或缩短项目。`);
}
export async function resourceSummary(directory: string) {
  const disk = await statfs(directory);
  return resourceSummarySchema.parse({ freeDiskMiB: Math.floor(disk.bavail * disk.bsize / 1024 ** 2), freeMemoryMiB: Math.floor(os.freemem() / 1024 ** 2), processMemoryMiB: Math.ceil(process.memoryUsage().rss / 1024 ** 2), cpuCount: os.availableParallelism() });
}

/** 每批重新检查；预算不是真实磁盘预留，单项渲染仍独立检查余量。 */
export async function queueAdmission(directory: string, projects: Project[], probe = async () => {
  const disk = await statfs(directory);
  return { memory: os.freemem(), cpus: os.availableParallelism(), disk: disk.bavail * disk.bsize };
}): Promise<Omit<QueueAdmission, 'maximum'>> {
  const checkedAt = new Date().toISOString();
  if (projects.length < 2) return { checkedAt, effective: 1, reasons: ['single-item'] };
  try {
    const resource = await probe();
    const budget = projects.slice(0, 2).reduce((total, project) => total + exportBudget(project, project.resolution === '1080p' ? 1080 : 720, project.resolution === '1080p' ? 1920 : 1280), 0);
    if (!Number.isInteger(resource.cpus) || resource.cpus < 1 || ![resource.memory, resource.disk].every((value) => Number.isFinite(value) && value >= 0)) throw new Error('无效资源探测');
    const reasons: QueueAdmission['reasons'] = [];
    if (resource.cpus < 4) reasons.push('cpu');
    if (resource.memory < 2 * 1024 ** 3) reasons.push('memory');
    if (resource.disk < budget) reasons.push('disk');
    return { checkedAt, effective: reasons.length ? 1 : 2, reasons: reasons.length ? reasons : ['sufficient'], resources: { cpuCount: resource.cpus, freeMemoryMiB: Math.floor(resource.memory / 1024 ** 2), freeDiskMiB: Math.floor(resource.disk / 1024 ** 2), requiredDiskMiB: Math.ceil(budget / 1024 ** 2) } };
  } catch { return { checkedAt, effective: 1, reasons: ['probe-failed'] }; }
}

/** 保留仅需并发数的调用入口。 */
export async function queueCapacity(directory: string, projects: Project[], probe?: Parameters<typeof queueAdmission>[2]): Promise<1 | 2> { return (await queueAdmission(directory, projects, probe)).effective; }
