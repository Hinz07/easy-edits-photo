import {
  AnalyzeResponseSchema,
  type AIProviderAdapter,
  type AnalyzeResponse,
  type ImageEditResponse,
  type InpaintRegion,
} from '@/types/ai';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 48_000;

function stripDataUrlPrefix(base64: string): string {
  const idx = base64.indexOf(',');
  return idx >= 0 ? base64.slice(idx + 1) : base64;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractJsonBlock(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export class GeminiProviderAdapter implements AIProviderAdapter {
  readonly id = 'gemini';

  async analyzeImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    width: number;
    height: number;
    model?: string;
  }): Promise<AnalyzeResponse> {
    const defaultVision =
      typeof process !== 'undefined' && process.env?.GEMINI_VISION_MODEL
        ? process.env.GEMINI_VISION_MODEL
        : 'gemini-2.5-flash';
    const model = params.model || defaultVision;
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const prompt = `You are a precision graphic design image deconstruction & bilingual Thai/English OCR engine.
Analyze this ${params.width}x${params.height}px image and return ONLY valid JSON matching this exact schema:
{
  "textElements": [
    {
      "text": "exact recognized text preserving ALL Thai vowels and tone marks accurately",
      "bbox": [ymin, xmin, ymax, xmax],
      "fontSize": 42,
      "fontWeight": "700",
      "color": "#FFFFFF",
      "align": "left",
      "rotation": 0,
      "styleCategory": "thai-modern"
    }
  ],
  "visualElements": [
    {
      "labelTh": "ชื่อวัตถุภาษาไทยสั้นๆ",
      "labelEn": "Short English label",
      "bbox": [ymin, xmin, ymax, xmax],
      "zOrder": 2,
      "dominantColors": ["#F59E0B"]
    }
  ],
  "colorMood": {
    "dominantColors": ["#1E1A17", "#F59E0B"],
    "temperature": "warm",
    "descriptionTh": "คำอธิบายโทนสีภาษาไทยสั้นๆ",
    "descriptionEn": "Short mood description"
  }
}

Rules:
- All bbox coordinates MUST be normalized integers from 0 to 1000: [ymin, xmin, ymax, xmax].
- fontWeight MUST be one of "400", "500", "600", "700", "800".
- color MUST be 6-digit hex like "#FFFFFF".
- styleCategory MUST be one of "thai-modern", "thai-formal", "sans", "serif", "display".
- Detect up to 12 distinct text blocks and up to 6 key foreground visual elements (excluding the full background).`;

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: stripDataUrlPrefix(params.imageBase64),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GEMINI_ANALYZE_HTTP_${res.status}: ${errText.slice(0, 220)}`);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!rawText) {
      throw new Error('GEMINI_EMPTY_ANALYSIS');
    }

    const parsed = extractJsonBlock(rawText);
    const validated = AnalyzeResponseSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error(`GEMINI_INVALID_JSON_SCHEMA: ${validated.error.message}`);
    }

    return validated.data;
  }

  async inpaintImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    regions: InpaintRegion[];
    prompt?: string;
    model?: string;
  }): Promise<ImageEditResponse> {
    const defaultImage =
      typeof process !== 'undefined' && process.env?.GEMINI_IMAGE_MODEL
        ? process.env.GEMINI_IMAGE_MODEL
        : 'gemini-2.5-flash-image-preview';
    const model = params.model || defaultImage;
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const regionsDesc =
      params.regions.length > 0
        ? params.regions
            .map((r, i) => `${i + 1}. ${r.kind} at normalized bbox [ymin=${r.bbox[0]}, xmin=${r.bbox[1]}, ymax=${r.bbox[2]}, xmax=${r.bbox[3]}]`)
            .join('\n')
        : 'All text overlays and typography in the image.';

    const instruction =
      params.prompt ||
      `Remove all text overlays cleanly from this image and naturally reconstruct the clean background texture and lighting underneath with zero ghosting or artifacts. Preserve all other photography, layout framing, colors, and proportions identically.\nRegions to clean:\n${regionsDesc}`;

    return this.runImageEdit({
      url,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      instruction,
    });
  }

  async restyleImage(params: {
    apiKey: string;
    imageBase64: string;
    mimeType: string;
    prompt: string;
    preserveGeometry: boolean;
    model?: string;
  }): Promise<ImageEditResponse> {
    const defaultImage =
      typeof process !== 'undefined' && process.env?.GEMINI_IMAGE_MODEL
        ? process.env.GEMINI_IMAGE_MODEL
        : 'gemini-2.5-flash-image-preview';
    const model = params.model || defaultImage;
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const geometryRule = params.preserveGeometry
      ? 'CRITICAL: Keep the EXACT object positions, framing, silhouettes, aspect ratio, and geometry untouched. Only transform the lighting, color palette, atmosphere, and mood.'
      : 'Maintain visual coherence with the original composition while transforming mood and styling.';

    const instruction = `${geometryRule}\nUser restyle request: ${params.prompt}`;

    return this.runImageEdit({
      url,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      instruction,
    });
  }

  private async runImageEdit(params: {
    url: string;
    imageBase64: string;
    mimeType: string;
    instruction: string;
  }): Promise<ImageEditResponse> {
    const res = await fetchWithTimeout(params.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: params.instruction },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: stripDataUrlPrefix(params.imageBase64),
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GEMINI_IMAGE_HTTP_${res.status}: ${errText.slice(0, 220)}`);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
    };

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p) => p.inlineData?.data);
    if (!imagePart?.inlineData?.data) {
      throw new Error('GEMINI_NO_IMAGE_RETURNED');
    }

    return {
      imageBase64: imagePart.inlineData.data,
      mimeType: imagePart.inlineData.mimeType || 'image/png',
      provider: this.id,
    };
  }
}

export function getAIProvider(): AIProviderAdapter {
  return new GeminiProviderAdapter();
}

export function resolveApiKeyFromRequest(req: Request): string {
  const headerKey = req.headers.get('x-ai-api-key')?.trim();
  if (headerKey) return headerKey;
  return process.env.GEMINI_API_KEY?.trim() || '';
}
