import type { CustomFontRecord, Layer } from '@/types/project';
import { listCustomFontsFromDb, saveCustomFontToDb, generateId } from './db';

export interface FontOption {
  id: string;
  label: string;
  cssVar?: string;
  group: 'thai' | 'latin' | 'custom';
}

export const BUILTIN_FONTS: FontOption[] = [
  { id: 'Prompt', label: 'Prompt (ไทยทันสมัย)', cssVar: '--font-prompt', group: 'thai' },
  { id: 'IBM Plex Sans Thai', label: 'IBM Plex Sans Thai (ไทยคลีน)', cssVar: '--font-ibm-plex-sans-thai', group: 'thai' },
  { id: 'Kanit', label: 'Kanit (ไทยพาดหัว)', cssVar: '--font-kanit', group: 'thai' },
  { id: 'Sarabun', label: 'Sarabun (ไทยทางการ)', cssVar: '--font-sarabun', group: 'thai' },
  { id: 'Noto Sans Thai', label: 'Noto Sans Thai (ไทยอ่านง่าย)', cssVar: '--font-noto-sans-thai', group: 'thai' },
  { id: 'Chakra Petch', label: 'Chakra Petch (ไทยโมเดิร์นเทค)', cssVar: '--font-chakra-petch', group: 'thai' },
  { id: 'Inter', label: 'Inter', cssVar: '--font-inter', group: 'latin' },
  { id: 'Montserrat', label: 'Montserrat', cssVar: '--font-montserrat', group: 'latin' },
  { id: 'Playfair Display', label: 'Playfair Display', cssVar: '--font-playfair-display', group: 'latin' },
];

const resolvedFontCache = new Map<string, string>();
const registeredCustomFamilies = new Set<string>();

export function resolveCanvasFontFamily(fontId: string): string {
  if (typeof window === 'undefined') return fontId;
  const cached = resolvedFontCache.get(fontId);
  if (cached) return cached;

  const builtIn = BUILTIN_FONTS.find((f) => f.id === fontId);
  if (builtIn?.cssVar) {
    const computed = getComputedStyle(document.documentElement)
      .getPropertyValue(builtIn.cssVar)
      .trim();
    if (computed) {
      resolvedFontCache.set(fontId, computed);
      return computed;
    }
  }
  return fontId;
}

export async function registerCustomFontInDocument(record: CustomFontRecord): Promise<void> {
  if (typeof window === 'undefined' || typeof FontFace === 'undefined') return;
  if (registeredCustomFamilies.has(record.familyName)) return;

  const buffer = await record.blob.arrayBuffer();
  const face = new FontFace(record.familyName, buffer);
  const loaded = await face.load();
  document.fonts.add(loaded);
  registeredCustomFamilies.add(record.familyName);
}

export async function initStoredCustomFonts(): Promise<CustomFontRecord[]> {
  try {
    const fonts = await listCustomFontsFromDb();
    await Promise.all(
      fonts.map(async (f) => {
        try {
          await registerCustomFontInDocument(f);
        } catch {
          // Ignore corrupted individual font without breaking app startup
        }
      })
    );
    return fonts;
  } catch {
    return [];
  }
}

export async function uploadAndInstallCustomFont(file: File): Promise<CustomFontRecord> {
  const lower = file.name.toLowerCase();
  let format: CustomFontRecord['format'] | null = null;
  if (lower.endsWith('.ttf')) format = 'truetype';
  else if (lower.endsWith('.otf')) format = 'opentype';
  else if (lower.endsWith('.woff2')) format = 'woff2';

  if (!format) {
    throw new Error('UNSUPPORTED_FONT_FORMAT');
  }

  const baseName = file.name.replace(/\.(ttf|otf|woff2)$/i, '').replace(/[^\w\u0E00-\u0E7F\s-]/g, '').trim();
  const familyName = baseName || `CustomFont_${Date.now().toString(36)}`;

  const record: CustomFontRecord = {
    id: generateId('font'),
    familyName,
    format,
    blob: file,
    createdAt: Date.now(),
  };

  await registerCustomFontInDocument(record);
  await saveCustomFontToDb(record);
  return record;
}

export async function ensureProjectFontsReady(layers: Layer[]): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;

  const loads: Promise<unknown>[] = [];
  for (const layer of layers) {
    if (layer.type === 'text') {
      const resolved = resolveCanvasFontFamily(layer.fontFamily);
      loads.push(
        document.fonts
          .load(`${layer.fontStyle} ${layer.fontWeight} ${Math.max(16, Math.round(layer.fontSize))}px ${resolved}`)
          .catch(() => undefined)
      );
    }
  }
  await Promise.all(loads);
  await document.fonts.ready;
}

export function mapStyleCategoryToFont(
  category: 'thai-modern' | 'thai-formal' | 'sans' | 'serif' | 'display'
): string {
  switch (category) {
    case 'thai-modern':
      return 'Prompt';
    case 'thai-formal':
      return 'Sarabun';
    case 'display':
      return 'Kanit';
    case 'serif':
      return 'Playfair Display';
    case 'sans':
    default:
      return 'IBM Plex Sans Thai';
  }
}
