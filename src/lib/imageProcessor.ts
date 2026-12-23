import type {
  ColorZonePoint,
  ImageAdjustments,
  SelectiveColorSwap,
} from '@/types/project';
import { isAdjustmentsNeutral } from '@/types/project';
import { MOOD_PRESETS } from './moodPresets';
import { canvasToBlob, disposeCanvas } from './memoryGuard';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(Math.round(n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function rgbToHsl(r: number, g: number, b: number): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s, l };
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

function circularHueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function renderAdjustedImageCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  layerAdj: ImageAdjustments,
  globalAdj?: ImageAdjustments,
  maxPreviewEdge?: number
): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  const scale =
    maxPreviewEdge && Math.max(srcW, srcH) > maxPreviewEdge
      ? maxPreviewEdge / Math.max(srcW, srcH)
      : 1;

  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  const globalNeutral = !globalAdj || isAdjustmentsNeutral(globalAdj);
  if (isAdjustmentsNeutral(layerAdj) && globalNeutral) {
    return out;
  }

  const presetL = MOOD_PRESETS[layerAdj.moodPreset] ?? MOOD_PRESETS.original;
  const presetG = globalAdj ? (MOOD_PRESETS[globalAdj.moodPreset] ?? MOOD_PRESETS.original) : MOOD_PRESETS.original;

  const totalHue = layerAdj.hue + (globalAdj?.hue ?? 0);
  const totalSat = layerAdj.saturation + (globalAdj?.saturation ?? 0) + presetL.saturation + presetG.saturation;
  const totalBright = layerAdj.brightness + (globalAdj?.brightness ?? 0) + presetL.brightness + presetG.brightness;
  const totalContrast = layerAdj.contrast + (globalAdj?.contrast ?? 0) + presetL.contrast + presetG.contrast;
  const totalExposure = layerAdj.exposure + (globalAdj?.exposure ?? 0) + presetL.exposure + presetG.exposure;
  const totalTemp = layerAdj.temperature + (globalAdj?.temperature ?? 0) + presetL.temperature + presetG.temperature;
  const totalTint = layerAdj.tint + (globalAdj?.tint ?? 0) + presetL.tint + presetG.tint;
  const matteLift = Math.min(35, presetL.matteLift + presetG.matteLift);

  const shadowTint: [number, number, number] = [
    presetL.shadowTint[0] + presetG.shadowTint[0],
    presetL.shadowTint[1] + presetG.shadowTint[1],
    presetL.shadowTint[2] + presetG.shadowTint[2],
  ];
  const highlightTint: [number, number, number] = [
    presetL.highlightTint[0] + presetG.highlightTint[0],
    presetL.highlightTint[1] + presetG.highlightTint[1],
    presetL.highlightTint[2] + presetG.highlightTint[2],
  ];

  const activeSwaps: Array<SelectiveColorSwap & { targetHsl: HSL }> = [
    ...layerAdj.selectiveSwaps,
    ...(globalAdj?.selectiveSwaps ?? []),
  ]
    .filter((s) => s.enabled)
    .map((s) => {
      const rgb = hexToRgb(s.targetHex);
      return { ...s, targetHsl: rgbToHsl(rgb.r, rgb.g, rgb.b) };
    });

  const expMul = Math.pow(2, totalExposure / 100);
  const brightOffset = (totalBright / 100) * 110;
  const cVal = Math.max(-100, Math.min(100, totalContrast)) * 2.55;
  const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const satFactor = 1 + totalSat / 100;
  const tempR = (totalTemp / 100) * 34;
  const tempB = -(totalTemp / 100) * 34;
  const tintG = -(totalTint / 100) * 26;
  const tintRB = (totalTint / 100) * 14;
  const needsHsl = totalHue !== 0 || activeSwaps.length > 0;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // 1. Selective color swaps (on original colors so target picking stays predictable)
    if (activeSwaps.length > 0) {
      let hsl = rgbToHsl(r, g, b);
      let modified = false;
      for (const swap of activeSwaps) {
        const hueDist = circularHueDistance(hsl.h, swap.targetHsl.h);
        const satDist = Math.abs(hsl.s - swap.targetHsl.s);
        const lightDist = Math.abs(hsl.l - swap.targetHsl.l);
        const maxHueTol = Math.max(8, swap.tolerance * 0.9);
        const maxSatTol = Math.max(0.25, swap.tolerance / 100 + 0.15);

        // Allow gray/achromatic matching if target saturation is very low
        const isAchromaticTarget = swap.targetHsl.s < 0.08;
        let weight = 0;
        if (isAchromaticTarget) {
          const dist = Math.sqrt(satDist * satDist + lightDist * lightDist);
          const tol = swap.tolerance / 120;
          if (dist < tol) {
            weight = 1 - dist / tol;
          }
        } else if (hueDist < maxHueTol && satDist < maxSatTol && hsl.s > 0.06) {
          const hWeight = 1 - hueDist / maxHueTol;
          const sWeight = 1 - satDist / maxSatTol;
          weight = Math.min(1, hWeight * Math.sqrt(sWeight));
        }

        if (weight > 0.01) {
          // Smoothstep feathering
          const smooth = weight * weight * (3 - 2 * weight);
          hsl = {
            h: (hsl.h + swap.hueShift * smooth + 360) % 360,
            s: Math.max(0, Math.min(1, hsl.s + (swap.saturationShift / 100) * smooth)),
            l: Math.max(0, Math.min(1, hsl.l + (swap.lightnessShift / 100) * smooth * 0.65)),
          };
          modified = true;
        }
      }
      if (modified) {
        const nextRgb = hslToRgb(hsl.h, hsl.s, hsl.l);
        r = nextRgb.r;
        g = nextRgb.g;
        b = nextRgb.b;
      }
    }

    // 2. Global hue shift
    if (needsHsl && totalHue !== 0) {
      const hsl = rgbToHsl(r, g, b);
      const nextRgb = hslToRgb(hsl.h + totalHue, hsl.s, hsl.l);
      r = nextRgb.r;
      g = nextRgb.g;
      b = nextRgb.b;
    }

    // 3. Exposure + Brightness
    r = r * expMul + brightOffset;
    g = g * expMul + brightOffset;
    b = b * expMul + brightOffset;

    // 4. Temperature & Tint
    r += tempR + tintRB;
    g += tintG;
    b += tempB + tintRB;

    // 5. Contrast
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    // 6. Saturation (Rec.709 luminance)
    if (totalSat !== 0) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * satFactor;
      g = lum + (g - lum) * satFactor;
      b = lum + (b - lum) * satFactor;
    }

    // 7. Split tone & matte black lift from mood preset
    if (matteLift > 0 || shadowTint[0] !== 0 || highlightTint[0] !== 0) {
      const lumNorm = Math.max(0, Math.min(1, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255));
      const shadowW = (1 - lumNorm) * (1 - lumNorm);
      const highlightW = lumNorm * lumNorm;

      if (matteLift > 0) {
        r = matteLift + r * ((255 - matteLift) / 255);
        g = matteLift + g * ((255 - matteLift) / 255);
        b = matteLift + b * ((255 - matteLift) / 255);
      }

      r += shadowTint[0] * shadowW + highlightTint[0] * highlightW;
      g += shadowTint[1] * shadowW + highlightTint[1] * highlightW;
      b += shadowTint[2] * shadowW + highlightTint[2] * highlightW;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

export function renderColorZoneCanvas(
  width: number,
  height: number,
  points: ColorZonePoint[]
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const diag = Math.hypot(width, height);

  for (const pt of points) {
    if (!pt.enabled || pt.intensity <= 0.005) continue;

    const cx = pt.nx * width;
    const cy = pt.ny * height;
    const radius = Math.max(24, pt.radius * diag * 0.55);

    const baseRgb = hexToRgb(pt.color);
    // Apply point temperature shift (-100 cool to +100 warm)
    const r = clampByte(baseRgb.r + (pt.temperature / 100) * 55);
    const g = clampByte(baseRgb.g + (pt.temperature / 100) * 14);
    const b = clampByte(baseRgb.b - (pt.temperature / 100) * 55);

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${Math.min(1, pt.intensity)})`);
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${Math.min(1, pt.intensity * 0.45)})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  return canvas;
}

/**
 * Edge-sampled directional backdrop fill for cleanly patching removed text or lifted objects.
 */
export function applyEdgeSampledPatch(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mask: Uint8Array,
  bounds: { x: number; y: number; w: number; h: number }
): void {
  const bx = Math.max(0, Math.floor(bounds.x) - 4);
  const by = Math.max(0, Math.floor(bounds.y) - 4);
  const bw = Math.min(width - bx, Math.ceil(bounds.w) + 8);
  const bh = Math.min(height - by, Math.ceil(bounds.h) + 8);
  if (bw <= 0 || bh <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Iterative harmonic/Laplacian diffusion from unmasked boundary pixels inward
  const orig = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    orig[i] = data[i];
  }

  // First pass: initialize every masked pixel using directional nearest unmasked edge interpolation
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      const idx = y * width + x;
      if (mask[idx] === 0) continue;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let wSum = 0;

      const dirs: Array<[number, number]> = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];

      for (const [dx, dy] of dirs) {
        let sx = x + dx;
        let sy = y + dy;
        let dist = 1;
        const maxSteps = Math.max(bw, bh) + 12;
        while (dist < maxSteps && sx >= 0 && sx < width && sy >= 0 && sy < height) {
          const sIdx = sy * width + sx;
          if (mask[sIdx] === 0) {
            const p = sIdx * 4;
            const w = 1 / (dist * dist + 1);
            rSum += data[p] * w;
            gSum += data[p + 1] * w;
            bSum += data[p + 2] * w;
            wSum += w;
            break;
          }
          sx += dx;
          sy += dy;
          dist++;
        }
      }

      const p = idx * 4;
      if (wSum > 0) {
        orig[p] = rSum / wSum;
        orig[p + 1] = gSum / wSum;
        orig[p + 2] = bSum / wSum;
        orig[p + 3] = 255;
      }
    }
  }

  // Second pass: 6 smoothing diffusion passes to eliminate directional banding
  const tmp = new Float32Array(orig);
  for (let iter = 0; iter < 6; iter++) {
    const src = iter % 2 === 0 ? orig : tmp;
    const dst = iter % 2 === 0 ? tmp : orig;
    for (let y = Math.max(1, by); y < Math.min(height - 1, by + bh); y++) {
      for (let x = Math.max(1, bx); x < Math.min(width - 1, bx + bw); x++) {
        const idx = y * width + x;
        if (mask[idx] === 0) continue;
        const p = idx * 4;
        const up = ((y - 1) * width + x) * 4;
        const dn = ((y + 1) * width + x) * 4;
        const lt = (y * width + (x - 1)) * 4;
        const rt = (y * width + (x + 1)) * 4;
        dst[p] = (src[up] + src[dn] + src[lt] + src[rt]) * 0.25;
        dst[p + 1] = (src[up + 1] + src[dn + 1] + src[lt + 1] + src[rt + 1]) * 0.25;
        dst[p + 2] = (src[up + 2] + src[dn + 2] + src[lt + 2] + src[rt + 2]) * 0.25;
        dst[p + 3] = 255;
      }
    }
  }

  const finalBuf = orig;
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      const idx = y * width + x;
      if (mask[idx] === 0) continue;
      const alpha = mask[idx] / 255;
      const p = idx * 4;
      data[p] = clampByte(data[p] * (1 - alpha) + finalBuf[p] * alpha);
      data[p + 1] = clampByte(data[p + 1] * (1 - alpha) + finalBuf[p + 1] * alpha);
      data[p + 2] = clampByte(data[p + 2] * (1 - alpha) + finalBuf[p + 2] * alpha);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export type RegionExtractInput =
  | {
      mode: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      feather: number;
    }
  | {
      mode: 'lasso';
      points: Array<{ x: number; y: number }>;
      feather: number;
    }
  | {
      mode: 'magic';
      startX: number;
      startY: number;
      tolerance: number;
      feather: number;
    };

export async function extractRegionFromImage(
  sourceImg: HTMLImageElement,
  input: RegionExtractInput
): Promise<{
  extractedBlob: Blob;
  patchedBaseBlob: Blob;
  bounds: { x: number; y: number; width: number; height: number };
} | null> {
  const width = sourceImg.naturalWidth;
  const height = sourceImg.naturalHeight;
  if (width < 2 || height < 2) return null;

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = width;
  baseCanvas.height = height;
  const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
  if (!baseCtx) return null;
  baseCtx.drawImage(sourceImg, 0, 0, width, height);

  const mask = new Uint8Array(width * height);
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  if (input.mode === 'rect') {
    const x0 = Math.max(0, Math.floor(input.x));
    const y0 = Math.max(0, Math.floor(input.y));
    const x1 = Math.min(width - 1, Math.ceil(input.x + input.width));
    const y1 = Math.min(height - 1, Math.ceil(input.y + input.height));
    if (x1 - x0 < 4 || y1 - y0 < 4) {
      disposeCanvas(baseCanvas);
      return null;
    }
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        mask[y * width + x] = 255;
      }
    }
    minX = x0;
    minY = y0;
    maxX = x1;
    maxY = y1;
  } else if (input.mode === 'lasso') {
    if (input.points.length < 3) {
      disposeCanvas(baseCanvas);
      return null;
    }
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mCtx) {
      disposeCanvas(baseCanvas);
      return null;
    }
    mCtx.fillStyle = '#ffffff';
    mCtx.beginPath();
    mCtx.moveTo(input.points[0].x, input.points[0].y);
    for (let i = 1; i < input.points.length; i++) {
      mCtx.lineTo(input.points[i].x, input.points[i].y);
    }
    mCtx.closePath();
    mCtx.fill();

    const mData = mCtx.getImageData(0, 0, width, height).data;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const a = mData[(y * width + x) * 4 + 3];
        if (a > 120) {
          mask[y * width + x] = 255;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    disposeCanvas(maskCanvas);
  } else {
    // Magic color-tolerance flood fill from seed pixel
    const sx = Math.max(0, Math.min(width - 1, Math.round(input.startX)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(input.startY)));
    const srcData = baseCtx.getImageData(0, 0, width, height).data;
    const seedP = (sy * width + sx) * 4;
    const sr = srcData[seedP];
    const sg = srcData[seedP + 1];
    const sb = srcData[seedP + 2];
    const tolSq = Math.pow(Math.max(10, input.tolerance * 2.4), 2);

    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0;
    let tail = 0;
    const seedIdx = sy * width + sx;
    queue[tail++] = seedIdx;
    visited[seedIdx] = 1;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;
      const p = idx * 4;
      const dr = srcData[p] - sr;
      const dg = srcData[p + 1] - sg;
      const db = srcData[p + 2] - sb;
      if (dr * dr + dg * dg + db * db <= tolSq) {
        mask[idx] = 255;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;

        const neighbors = [
          x > 0 ? idx - 1 : -1,
          x < width - 1 ? idx + 1 : -1,
          y > 0 ? idx - width : -1,
          y < height - 1 ? idx + width : -1,
        ];
        for (const n of neighbors) {
          if (n >= 0 && !visited[n]) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }
    }
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  if (bw < 4 || bh < 4 || maxX <= minX || maxY <= minY) {
    disposeCanvas(baseCanvas);
    return null;
  }

  // Build extracted transparent PNG layer with optional feathered alpha
  const extractCanvas = document.createElement('canvas');
  extractCanvas.width = bw;
  extractCanvas.height = bh;
  const eCtx = extractCanvas.getContext('2d');
  if (!eCtx) {
    disposeCanvas(baseCanvas);
    return null;
  }

  const maskCropCanvas = document.createElement('canvas');
  maskCropCanvas.width = bw;
  maskCropCanvas.height = bh;
  const mcCtx = maskCropCanvas.getContext('2d');
  if (!mcCtx) {
    disposeCanvas(baseCanvas);
    disposeCanvas(extractCanvas);
    return null;
  }

  const mcImg = mcCtx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const val = mask[(minY + y) * width + (minX + x)];
      const p = (y * bw + x) * 4;
      mcImg.data[p] = 255;
      mcImg.data[p + 1] = 255;
      mcImg.data[p + 2] = 255;
      mcImg.data[p + 3] = val;
    }
  }
  mcCtx.putImageData(mcImg, 0, 0);

  if (input.feather > 0) {
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = bw;
    blurCanvas.height = bh;
    const bCtx = blurCanvas.getContext('2d');
    if (bCtx) {
      bCtx.filter = `blur(${Math.min(12, input.feather)}px)`;
      bCtx.drawImage(maskCropCanvas, 0, 0);
      mcCtx.clearRect(0, 0, bw, bh);
      mcCtx.drawImage(blurCanvas, 0, 0);
    }
    disposeCanvas(blurCanvas);
  }

  eCtx.drawImage(baseCanvas, minX, minY, bw, bh, 0, 0, bw, bh);
  eCtx.globalCompositeOperation = 'destination-in';
  eCtx.drawImage(maskCropCanvas, 0, 0);
  eCtx.globalCompositeOperation = 'source-over';

  const extractedBlob = await canvasToBlob(extractCanvas, 'image/png', 1);

  // Patch base canvas smoothly behind extracted region
  applyEdgeSampledPatch(baseCtx, width, height, mask, { x: minX, y: minY, w: bw, h: bh });
  const patchedBaseBlob = await canvasToBlob(baseCanvas, 'image/png', 0.96);

  disposeCanvas(maskCropCanvas);
  disposeCanvas(extractCanvas);
  disposeCanvas(baseCanvas);

  return {
    extractedBlob,
    patchedBaseBlob,
    bounds: { x: minX, y: minY, width: bw, height: bh },
  };
}

export async function patchRegionsOnImage(
  sourceImg: HTMLImageElement,
  rects: Array<{ x: number; y: number; width: number; height: number }>
): Promise<{
  patchedBlob: Blob;
  suggestedTextColor: string;
}> {
  const width = sourceImg.naturalWidth;
  const height = sourceImg.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D unavailable');
  }
  ctx.drawImage(sourceImg, 0, 0, width, height);

  const mask = new Uint8Array(width * height);
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(width - 1, Math.ceil(r.x + r.width));
    const y1 = Math.min(height - 1, Math.ceil(r.y + r.height));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        mask[y * width + x] = 255;
      }
    }
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
  }

  if (maxX > minX && maxY > minY) {
    applyEdgeSampledPatch(ctx, width, height, mask, {
      x: minX,
      y: minY,
      w: maxX - minX + 1,
      h: maxY - minY + 1,
    });
  }

  // Estimate brightness of patched center to suggest crisp contrasting text color
  let suggestedTextColor = '#FFFFFF';
  if (rects.length > 0) {
    const r0 = rects[0];
    const cx = Math.max(0, Math.min(width - 1, Math.round(r0.x + r0.width / 2)));
    const cy = Math.max(0, Math.min(height - 1, Math.round(r0.y + r0.height / 2)));
    const pixel = ctx.getImageData(cx, cy, 1, 1).data;
    const lum = 0.2126 * pixel[0] + 0.7152 * pixel[1] + 0.0722 * pixel[2];
    suggestedTextColor = lum > 155 ? '#18181B' : '#FFFFFF';
  }

  const patchedBlob = await canvasToBlob(canvas, 'image/png', 0.96);
  disposeCanvas(canvas);
  return { patchedBlob, suggestedTextColor };
}
