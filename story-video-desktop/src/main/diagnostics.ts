import type { RecoveryOverview } from '../shared/recovery';
import { resourceSummarySchema, type ResourceSummary } from '../shared/resources';
import type { LocalDiagnosticSnapshot } from '../shared/local-diagnostics';

/** 严格挑选可分享字段；不遍历环境、凭据文件、项目内容、路径或服务响应。 */
export function diagnosticReport(overview: RecoveryOverview, runtime: { version: string; platform: string; arch: string }, resources?: ResourceSummary, diagnostics?: LocalDiagnosticSnapshot) {
  return {
    format: 'yingxu-diagnostics', version: 1, createdAt: new Date().toISOString(),
    application: { version: runtime.version, platform: runtime.platform, arch: runtime.arch },
    ...(resources ? { resources: resourceSummarySchema.parse(resources) } : {}),
    ...(diagnostics ? { checks: diagnostics.checks, cleanup: diagnostics.cleanup } : {}),
    summary: { visibleDrafts: overview.drafts.length, warnings: overview.warnings.length, tasks: overview.tasks.length },
    tasks: overview.tasks.map((task) => ({
      id: task.id, requestId: task.requestId, kind: task.kind, state: task.state, phase: task.phase,
      createdAt: task.createdAt, updatedAt: task.updatedAt, total: task.total, processed: task.processed,
      succeeded: task.succeeded, failed: task.failed,
      artifacts: task.artifacts.map((artifact) => ({ id: artifact.id, kind: artifact.kind, bytes: artifact.bytes, sha256: artifact.sha256 })),
      events: task.events?.map((event) => ({ sequence: event.sequence, at: event.at, type: event.type, phase: event.phase,
        processed: event.processed, succeeded: event.succeeded, failed: event.failed, artifactId: event.artifactId })) ?? [],
      legacyTimeline: !task.events?.some((event) => event.type === 'started'),
      usage: task.usage ? { promptTokens: task.usage.promptTokens, completionTokens: task.usage.completionTokens, totalTokens: task.usage.totalTokens, generatedImages: task.usage.generatedImages, speechSeconds: task.usage.speechSeconds } : undefined,
    })),
  };
}
