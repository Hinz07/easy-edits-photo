import type { MoodPresetId } from '@/types/project';

export interface MoodPresetDefinition {
  id: MoodPresetId;
  swatch: [string, string, string];
  exposure: number;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  matteLift: number; // 0 to 28 lifts deep blacks for film/matte look
  shadowTint: [number, number, number]; // subtle RGB shift in shadows
  highlightTint: [number, number, number]; // subtle RGB shift in highlights
}

export const MOOD_PRESETS: Record<MoodPresetId, MoodPresetDefinition> = {
  original: {
    id: 'original',
    swatch: ['#334155', '#64748b', '#cbd5e1'],
    exposure: 0,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    matteLift: 0,
    shadowTint: [0, 0, 0],
    highlightTint: [0, 0, 0],
  },
  'matte-dark': {
    id: 'matte-dark',
    swatch: ['#14171f', '#2e3444', '#8f99ad'],
    exposure: -10,
    brightness: -8,
    contrast: 10,
    saturation: -18,
    temperature: -4,
    tint: 2,
    matteLift: 18,
    shadowTint: [4, 6, 12],
    highlightTint: [-4, -4, 0],
  },
  'warm-film': {
    id: 'warm-film',
    swatch: ['#432818', '#b86b35', '#f3d5a5'],
    exposure: 4,
    brightness: 3,
    contrast: 6,
    saturation: 8,
    temperature: 26,
    tint: 6,
    matteLift: 12,
    shadowTint: [10, 4, -6],
    highlightTint: [14, 8, -4],
  },
  'clean-minimal': {
    id: 'clean-minimal',
    swatch: ['#cbd5e1', '#e2e8f0', '#ffffff'],
    exposure: 12,
    brightness: 10,
    contrast: -6,
    saturation: -12,
    temperature: -2,
    tint: 0,
    matteLift: 6,
    shadowTint: [4, 5, 6],
    highlightTint: [6, 6, 8],
  },
  vibrant: {
    id: 'vibrant',
    swatch: ['#ec4899', '#f59e0b', '#06b6d4'],
    exposure: 5,
    brightness: 4,
    contrast: 16,
    saturation: 32,
    temperature: 4,
    tint: 0,
    matteLift: 0,
    shadowTint: [0, 0, 0],
    highlightTint: [4, 4, 2],
  },
  'cool-cinematic': {
    id: 'cool-cinematic',
    swatch: ['#0f2942', '#1d6f8a', '#d99152'],
    exposure: -4,
    brightness: -4,
    contrast: 18,
    saturation: -8,
    temperature: -24,
    tint: -6,
    matteLift: 10,
    shadowTint: [-10, 6, 18],
    highlightTint: [10, 4, -6],
  },
  'pastel-soft': {
    id: 'pastel-soft',
    swatch: ['#fbcfe8', '#fde68a', '#bae6fd'],
    exposure: 10,
    brightness: 12,
    contrast: -16,
    saturation: -14,
    temperature: 8,
    tint: 10,
    matteLift: 20,
    shadowTint: [14, 8, 16],
    highlightTint: [10, 6, 8],
  },
};

export const MOOD_PRESET_LIST: MoodPresetDefinition[] = [
  MOOD_PRESETS.original,
  MOOD_PRESETS['matte-dark'],
  MOOD_PRESETS['warm-film'],
  MOOD_PRESETS['clean-minimal'],
  MOOD_PRESETS.vibrant,
  MOOD_PRESETS['cool-cinematic'],
  MOOD_PRESETS['pastel-soft'],
];
