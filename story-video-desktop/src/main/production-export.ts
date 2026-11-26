import { projectSchema, type Project } from '../shared/project';
import { exportModeSchema, productionExportContextSchema, productionExportProblems, productionOutputSnapshot, type ExportMode, type ProductionExportContext } from '../shared/production';
import type { MediaCheckReport } from '../shared/media-check';
import { checkProjectMedia } from './media-check';
import { productionMediaProblems } from './production-review';

type Readiness = { ready: true; report: MediaCheckReport; context: ProductionExportContext }
  | { ready: false; problems: string[]; report?: MediaCheckReport };

/** 在既有互斥内执行。审核过期先拒绝，素材每次重新读取；不会打开对话框、写任务或开始渲染。 */
export async function prepareProductionExport(raw: unknown, rawMode: ExportMode | undefined, options: {
  signal: AbortSignal; checkMedia?: (project: Project, options: { signal: AbortSignal }) => Promise<MediaCheckReport>;
}): Promise<Readiness> {
  const project = projectSchema.parse(raw);
  const mode = exportModeSchema.parse(rawMode ?? (project.production ? 'production' : 'manual'));
  options.signal.throwIfAborted();
  if (mode === 'production') {
    const problems = productionExportProblems(project);
    if (problems.length) return { ready: false, problems };
  }
  const report = await (options.checkMedia ?? checkProjectMedia)(project, { signal: options.signal });
  options.signal.throwIfAborted();
  const problems = mode === 'production' ? productionMediaProblems(project, report, 'export') : [];
  if (!report.canExport || problems.length) return { ready: false, problems, report };
  return { ready: true, report, context: productionExportContextSchema.parse({
    mode, snapshot: productionOutputSnapshot(project),
    ...(project.production ? { planId: project.production.plan.id } : {}),
    ...(mode === 'production' ? { preflightId: project.production!.reviews!.export!.id } : {}),
  }) };
}
