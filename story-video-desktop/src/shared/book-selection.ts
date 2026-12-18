import { z } from 'zod';
import { bookAnalysisSchema } from './book-analysis';

const localImagePathSchema = z.string().trim().min(1).max(4096);

export const bookDoubanReferenceSchema = z.object({
  source: z.literal('manual-douban'),
  rating: z.number().min(0).max(10),
  ratingCount: z.number().int().min(0).max(1_000_000_000),
  sourceUrl: z.string().trim().max(2000),
  note: z.string().trim().max(500),
  capturedAt: z.string().datetime(),
}).strict();

export type BookDoubanReference = z.infer<typeof bookDoubanReferenceSchema>;

export const bookSelectionEntrySchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  author: z.string().trim().max(120),
  category: z.string().trim().max(80),
  sourceUrl: z.string().trim().max(2000),
  notes: z.string().trim().max(1000),
  commission: z.number().min(0).max(1_000_000_000),
  favorite: z.boolean(),
  created: z.boolean().default(false),
  coverPath: localImagePathSchema.nullable().default(null),
  detailPaths: z.array(localImagePathSchema).max(10).default([]),
  analysis: bookAnalysisSchema.nullable().optional(),
  doubanReference: bookDoubanReferenceSchema.nullable().optional(),
  createdAt: z.string().datetime(),
}).strict();

export const bookSelectionSchema = z.array(bookSelectionEntrySchema).max(200);
export type BookSelectionEntry = z.infer<typeof bookSelectionEntrySchema>;
