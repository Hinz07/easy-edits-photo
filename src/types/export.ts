import { z } from 'zod';

export type JpegQualityPreset = 0.85 | 0.95 | 1.0;
export type ExportScale = 1 | 2 | 3;
export type PdfPageFormat = 'fit' | 'a4-portrait' | 'a4-landscape' | 'square';

export interface JpegExportOptions {
  quality: JpegQualityPreset;
  scale: ExportScale;
  filename: string;
}

export interface PdfExportOptions {
  format: PdfPageFormat;
  marginMm: number;
  scale: ExportScale;
  filename: string;
}

export const ProjectBackupSchema = z.object({
  format: z.literal('layermorph-project-backup'),
  version: z.number().int().min(1),
  exportedAt: z.number(),
  project: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    width: z.number().positive(),
    height: z.number().positive(),
    backgroundColor: z.string(),
    sourceAssetId: z.string().optional(),
    thumbnailDataUrl: z.string().optional(),
    globalMood: z.any(),
    layers: z.array(z.any()),
    createdAt: z.number(),
    updatedAt: z.number(),
    schemaVersion: z.number(),
  }),
  assets: z.array(
    z.object({
      id: z.string().min(1),
      mimeType: z.string().min(1),
      width: z.number().nonnegative(),
      height: z.number().nonnegative(),
      dataUrl: z.string().min(10),
    })
  ),
});

export type ProjectBackupPayload = z.infer<typeof ProjectBackupSchema>;
