import { z } from 'zod';

export const NormalizedBBoxSchema = z.tuple([
  z.number().min(0).max(1000), // ymin
  z.number().min(0).max(1000), // xmin
  z.number().min(0).max(1000), // ymax
  z.number().min(0).max(1000), // xmax
]);

export const AnalyzedTextElementSchema = z.object({
  text: z.string().min(1),
  bbox: NormalizedBBoxSchema,
  fontSize: z.number().min(8).max(400).default(32),
  fontWeight: z.enum(['400', '500', '600', '700', '800']).default('600'),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#FFFFFF'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  rotation: z.number().min(-180).max(180).default(0),
  styleCategory: z
    .enum(['thai-modern', 'thai-formal', 'sans', 'serif', 'display'])
    .default('thai-modern'),
});

export const AnalyzedVisualElementSchema = z.object({
  labelTh: z.string().min(1),
  labelEn: z.string().min(1),
  bbox: NormalizedBBoxSchema,
  zOrder: z.number().int().min(1).max(100).default(2),
  dominantColors: z.array(z.string()).default([]),
});

export const AnalyzeResponseSchema = z.object({
  textElements: z.array(AnalyzedTextElementSchema).default([]),
  visualElements: z.array(AnalyzedVisualElementSchema).default([]),
  colorMood: z
    .object({
      dominantColors: z.array(z.string()).default([]),
      temperature: z.enum(['warm', 'cool', 'neutral']).default('neutral'),
      descriptionTh: z.string().default('สมดุลธรรมชาติ'),
      descriptionEn: z.string().default('Balanced natural tone'),
    })
    .default({
      dominantColors: [],
      temperature: 'neutral',
      descriptionTh: 'สมดุลธรรมชาติ',
      descriptionEn: 'Balanced natural tone',
    }),
});

export const AnalyzeRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).default('image/png'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  model: z.string().optional(),
});

export const InpaintRegionSchema = z.object({
  bbox: NormalizedBBoxSchema,
  kind: z.enum(['text', 'object']).default('text'),
  label: z.string().optional(),
});

export const InpaintRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).default('image/png'),
  regions: z.array(InpaintRegionSchema).default([]),
  prompt: z.string().optional(),
  model: z.string().optional(),
});

export const RestyleRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).default('image/png'),
  prompt: z.string().min(2).max(600),
  preserveGeometry: z.boolean().default(true),
  model: z.string().optional(),
});

export const ImageEditResponseSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.string(),
  provider: z.string(),
});

export type AnalyzedTextElement = z.infer<typeof AnalyzedTextElementSchema>;
export type AnalyzedVisualElement = z.infer<typeof AnalyzedVisualElementSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type InpaintRegion = z.infer<typeof InpaintRegionSchema>;
export type ImageEditResponse = z.infer<typeof ImageEditResponseSchema>;

export interface AIProviderAdapter {
  readonly id: string;
  analyzeImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    width: number;
    height: number;
    model?: string;
  }): Promise<AnalyzeResponse>;

  inpaintImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    regions: InpaintRegion[];
    prompt?: string;
    model?: string;
  }): Promise<ImageEditResponse>;

  restyleImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    prompt: string;
    preserveGeometry: boolean;
    model?: string;
  }): Promise<ImageEditResponse>;
}
