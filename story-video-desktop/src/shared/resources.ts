import { z } from 'zod';

export const resourceSummarySchema = z.object({
  freeDiskMiB: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  freeMemoryMiB: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  processMemoryMiB: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  cpuCount: z.number().int().positive().max(65536),
}).strict();
export type ResourceSummary = z.infer<typeof resourceSummarySchema>;
