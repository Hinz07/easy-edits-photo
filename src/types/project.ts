export type LayerType = 'background' | 'image' | 'text' | 'color-zone';

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'color'
  | 'luminosity'
  | 'hue';

export type MoodPresetId =
  | 'original'
  | 'matte-dark'
  | 'warm-film'
  | 'clean-minimal'
  | 'vibrant'
  | 'cool-cinematic'
  | 'pastel-soft';

export interface SelectiveColorSwap {
  id: string;
  enabled: boolean;
  targetHex: string;
  tolerance: number; // 5 - 100
  hueShift: number; // -180 to 180
  saturationShift: number; // -100 to 100
  lightnessShift: number; // -100 to 100
}

export interface ImageAdjustments {
  hue: number; // -180 to 180
  saturation: number; // -100 to 100
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  exposure: number; // -100 to 100
  temperature: number; // -100 to 100
  tint: number; // -100 to 100
  moodPreset: MoodPresetId;
  selectiveSwaps: SelectiveColorSwap[];
}

export interface BaseLayer {
  id: string;
  name: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0 to 1
  blendMode: BlendMode;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  zIndex: number;
}

export interface ImageLayer extends BaseLayer {
  type: 'background' | 'image';
  assetId: string;
  naturalWidth: number;
  naturalHeight: number;
  adjustments: ImageAdjustments;
  featherRadius?: number;
}

export interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  fontStyle: 'normal' | 'italic';
  fill: string;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  badgeEnabled: boolean;
  badgeColor: string;
  badgeOpacity: number;
  badgePaddingX: number;
  badgePaddingY: number;
  badgeRadius: number;
}

export type ZonePresetPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'custom';

export interface ColorZonePoint {
  id: string;
  label: string;
  presetPosition: ZonePresetPosition;
  nx: number; // 0 to 1
  ny: number; // 0 to 1
  radius: number; // 0.15 to 1.25
  color: string;
  intensity: number; // 0 to 1
  temperature: number; // -100 to 100
  enabled: boolean;
}

export interface ColorZoneLayer extends BaseLayer {
  type: 'color-zone';
  points: ColorZonePoint[];
}

export type Layer = ImageLayer | TextLayer | ColorZoneLayer;

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  backgroundColor: string;
  sourceAssetId?: string;
  thumbnailDataUrl?: string;
  globalMood: ImageAdjustments;
  layers: Layer[];
  createdAt: number;
  updatedAt: number;
  schemaVersion: number;
}

export interface AssetRecord {
  id: string;
  projectId: string;
  mimeType: string;
  width: number;
  height: number;
  blob: Blob;
  createdAt: number;
}

export interface CustomFontRecord {
  id: string;
  familyName: string;
  format: 'truetype' | 'opentype' | 'woff2';
  blob: Blob;
  createdAt: number;
}

export interface UserSettings {
  id: 'default';
  language: 'th' | 'en';
  aiProvider: 'gemini';
  geminiApiKey: string;
  geminiVisionModel: string;
  geminiImageModel: string;
  snapEnabled: boolean;
}

export type CanvasToolMode =
  | 'select'
  | 'pan'
  | 'eyedropper-text'
  | 'eyedropper-swap'
  | 'extract-rect'
  | 'extract-lasso'
  | 'extract-magic'
  | 'cover-text'
  | 'edit-image-text';

export function createDefaultAdjustments(): ImageAdjustments {
  return {
    hue: 0,
    saturation: 0,
    brightness: 0,
    contrast: 0,
    exposure: 0,
    temperature: 0,
    tint: 0,
    moodPreset: 'original',
    selectiveSwaps: [],
  };
}

export function isAdjustmentsNeutral(adj: ImageAdjustments): boolean {
  return (
    adj.hue === 0 &&
    adj.saturation === 0 &&
    adj.brightness === 0 &&
    adj.contrast === 0 &&
    adj.exposure === 0 &&
    adj.temperature === 0 &&
    adj.tint === 0 &&
    adj.moodPreset === 'original' &&
    adj.selectiveSwaps.filter((s) => s.enabled).length === 0
  );
}
