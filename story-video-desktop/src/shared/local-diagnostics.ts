import { z } from 'zod';

export const localDiagnosticStatusSchema = z.enum(['pass', 'warn', 'not-probed']);
export const localDiagnosticCheckIdSchema = z.enum([
  'storage-write', 'recovery-records', 'resources', 'sidecar', 'credentials', 'service', 'account',
]);
export const localDiagnosticCheckSchema = z.object({
  id: localDiagnosticCheckIdSchema,
  status: localDiagnosticStatusSchema,
  detail: z.string().max(500),
}).strict();
export const recoveryCleanupPreviewSchema = z.object({
  dismissedDrafts: z.number().int().nonnegative(),
  taskRecordsKept: z.number().int().nonnegative(),
  artifactsKept: z.literal(true),
}).strict();
export const recoveryCleanupResultSchema = recoveryCleanupPreviewSchema.extend({
  removedDrafts: z.number().int().nonnegative(),
}).strict();
export const localDiagnosticSnapshotSchema = z.object({
  checks: z.array(localDiagnosticCheckSchema).max(10),
  cleanup: recoveryCleanupPreviewSchema,
}).strict();

export type LocalDiagnosticCheck = z.infer<typeof localDiagnosticCheckSchema>;
export type RecoveryCleanupPreview = z.infer<typeof recoveryCleanupPreviewSchema>;
export type RecoveryCleanupResult = z.infer<typeof recoveryCleanupResultSchema>;
export type LocalDiagnosticSnapshot = z.infer<typeof localDiagnosticSnapshotSchema>;
