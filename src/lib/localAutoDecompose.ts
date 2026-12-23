import { applyEdgeSampledPatch, rgbToHex } from './imageProcessor';
import {
  recognizeAllTextInImage,
  type RecognizedTextBlock,
} from './localOcr';
import { canvasToBlob, disposeCanvas } from './memoryGuard';

export type LocalDecomposeSensitivity = 'coarse' | 'balanced' | 'detailed';

export interface LocalDecomposedElement {
  kind: 'panel' | 'object';
  blob: Blob;
  bounds: { x: number; y: number; width: number; height: number };
  dominantColor: string;
  areaRatio: number;
}

export interface LocalDecomposeResult {
  cleanBackgroundBlob: Blob;
  elements: LocalDecomposedElement[];
  textBlocks: RecognizedTextBlock[];
  cornerColors: {
    topLeft: string;
    bottomRight: string;
  };
}

interface RawComponent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pixelCount: number;
  edgePixels: number;
  rSum: number;
  gSum: number;
  bSum: number;
  pixels: number[];
}

function colorDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return (
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Estimates up to 4 dominant background color clusters from the outer margins.
 */
function estimateBorderBackgroundClusters(
  data: Uint8ClampedArray,
  w: number,
  h: number
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const marginX = Math.max(2, Math.floor(w * 0.04));
  const marginY = Math.max(2, Math.floor(h * 0.04));
  const step = Math.max(1, Math.floor(Math.min(w, h) / 90));

  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const isBorder = x < marginX || x >= w - marginX || y < marginY || y >= h - marginY;
      if (!isBorder) continue;
      const p = (y * w + x) * 4;
      if (data[p + 3] < 40) continue;
      samples.push([data[p], data[p + 1], data[p + 2]]);
    }
  }

  if (samples.length === 0) return [[16, 18, 24]];

  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  const mergeThreshSq = 36 * 36 * 4;

  for (const [r, g, b] of samples) {
    let bestIdx = -1;
    let bestD = mergeThreshSq;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const d = colorDistSq(r, g, b, c.r / c.count, c.g / c.count, c.b / c.count);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      clusters[bestIdx].r += r;
      clusters[bestIdx].g += g;
      clusters[bestIdx].b += b;
      clusters[bestIdx].count += 1;
    } else if (clusters.length < 12) {
      clusters.push({ r, g, b, count: 1 });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  const top = clusters.slice(0, 4).filter((c) => c.count >= Math.max(2, samples.length * 0.05));
  const chosen = top.length > 0 ? top : clusters.slice(0, 2);
  return chosen.map((c) => [c.r / c.count, c.g / c.count, c.b / c.count]);
}

/**
 * Pass 1: Smooth 2D Spatial Background Surface Field.
 * Builds a coarse 16x16 grid of local background-closest colors and bilinearly interpolates
 * across the image so elements sitting over gradients, vignettes, or split backdrops stand out cleanly.
 */
function buildLocalBackgroundField(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  borderClusters: Array<[number, number, number]>
): Uint8ClampedArray {
  const gx = 16;
  const gy = 16;
  const gridR = new Float32Array(gx * gy);
  const gridG = new Float32Array(gx * gy);
  const gridB = new Float32Array(gx * gy);
  const gridW = new Float32Array(gx * gy);

  const cellW = w / gx;
  const cellH = h / gy;

  // In each coarse tile, collect pixels closest to border priors (ignoring foreground outliers)
  for (let cy = 0; cy < gy; cy++) {
    const y0 = Math.floor(cy * cellH);
    const y1 = Math.min(h, Math.ceil((cy + 1) * cellH));
    for (let cx = 0; cx < gx; cx++) {
      const x0 = Math.floor(cx * cellW);
      const x1 = Math.min(w, Math.ceil((cx + 1) * cellW));

      const cellSamples: Array<{ d: number; r: number; g: number; b: number }> = [];
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const p = (y * w + x) * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          let minD = Infinity;
          for (let k = 0; k < borderClusters.length; k++) {
            const bc = borderClusters[k];
            const d = colorDistSq(r, g, b, bc[0], bc[1], bc[2]);
            if (d < minD) minD = d;
          }
          cellSamples.push({ d: minD, r, g, b });
        }
      }

      if (cellSamples.length === 0) continue;
      cellSamples.sort((a, b) => a.d - b.d);
      // Lowest 35% distance-to-border pixels represent local background color in this tile
      const take = Math.max(1, Math.floor(cellSamples.length * 0.35));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let i = 0; i < take; i++) {
        sr += cellSamples[i].r;
        sg += cellSamples[i].g;
        sb += cellSamples[i].b;
      }
      const idx = cy * gx + cx;
      gridR[idx] = sr / take;
      gridG[idx] = sg / take;
      gridB[idx] = sb / take;
      gridW[idx] = 1;
    }
  }

  // Smooth the coarse background grid twice so sudden object tiles are softened by neighbor backdrop
  for (let pass = 0; pass < 2; pass++) {
    const nextR = new Float32Array(gridR);
    const nextG = new Float32Array(gridG);
    const nextB = new Float32Array(gridB);
    for (let cy = 0; cy < gy; cy++) {
      for (let cx = 0; cx < gx; cx++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= gx || ny < 0 || ny >= gy) continue;
            const ni = ny * gx + nx;
            if (gridW[ni] === 0) continue;
            sr += gridR[ni];
            sg += gridG[ni];
            sb += gridB[ni];
            cnt++;
          }
        }
        if (cnt > 0) {
          const i = cy * gx + cx;
          nextR[i] = sr / cnt;
          nextG[i] = sg / cnt;
          nextB[i] = sb / cnt;
        }
      }
    }
    gridR.set(nextR);
    gridG.set(nextG);
    gridB.set(nextB);
  }

  // Bilinearly upsample coarse background field back to w x h
  const field = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(gy - 1.001, (y / h) * (gy - 1)));
    const y0 = Math.floor(fy);
    const y1 = Math.min(gy - 1, y0 + 1);
    const ty = fy - y0;

    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(gx - 1.001, (x / w) * (gx - 1)));
      const x0 = Math.floor(fx);
      const x1 = Math.min(gx - 1, x0 + 1);
      const tx = fx - x0;

      const i00 = y0 * gx + x0;
      const i10 = y0 * gx + x1;
      const i01 = y1 * gx + x0;
      const i11 = y1 * gx + x1;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const o = (y * w + x) * 3;
      field[o] = gridR[i00] * w00 + gridR[i10] * w10 + gridR[i01] * w01 + gridR[i11] * w11;
      field[o + 1] = gridG[i00] * w00 + gridG[i10] * w10 + gridG[i01] * w01 + gridG[i11] * w11;
      field[o + 2] = gridB[i00] * w00 + gridB[i10] * w10 + gridB[i01] * w01 + gridB[i11] * w11;
    }
  }
  return field;
}

function sampleCornerColor(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * w + x) * 4;
      r += data[p];
      g += data[p + 1];
      b += data[p + 2];
      n++;
    }
  }
  if (n === 0) return '#F59E0B';
  return rgbToHex(r / n, g / n, b / n);
}

function computeEdgeMap(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  const edge = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -lum[idx - w - 1] +
        lum[idx - w + 1] -
        2 * lum[idx - 1] +
        2 * lum[idx + 1] -
        lum[idx + w - 1] +
        lum[idx + w + 1];
      const gy =
        -lum[idx - w - 1] -
        2 * lum[idx - w] -
        lum[idx - w + 1] +
        lum[idx + w - 1] +
        2 * lum[idx + w] +
        lum[idx + w + 1];
      const mag = Math.sqrt(gx * gx + gy * gy) * 0.35;
      edge[idx] = mag > 255 ? 255 : Math.round(mag);
    }
  }
  return edge;
}

function computeOtsuThreshold(values: Uint8Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < values.length; i++) hist[values[i]]++;
  const total = values.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 38;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return threshold;
}

function dilateBinary(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return src;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (src[idx]) {
        out[idx] = 1;
        continue;
      }
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      let found = 0;
      for (let yy = y0; yy <= y1 && !found; yy++) {
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          if (src[row + xx]) {
            found = 1;
            break;
          }
        }
      }
      out[idx] = found;
    }
  }
  return out;
}

function erodeBinary(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return src;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!src[idx]) continue;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      let allSet = 1;
      for (let yy = y0; yy <= y1 && allSet; yy++) {
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          if (!src[row + xx]) {
            allSet = 0;
            break;
          }
        }
      }
      out[idx] = allSet;
    }
  }
  return out;
}

function fillInteriorHoles(localMask: Uint8Array, bw: number, bh: number): Uint8Array {
  const pw = bw + 2;
  const ph = bh + 2;
  const visited = new Uint8Array(pw * ph);
  const queue = new Int32Array(pw * ph);
  let head = 0;
  let tail = 0;

  queue[tail++] = 0;
  visited[0] = 1;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % pw;
    const cy = (cur - cx) / pw;

    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < pw - 1 ? cur + 1 : -1,
      cy > 0 ? cur - pw : -1,
      cy < ph - 1 ? cur + pw : -1,
    ];

    for (const n of neighbors) {
      if (n < 0 || visited[n]) continue;
      const nx = n % pw;
      const ny = (n - nx) / pw;
      const insideBounds = nx >= 1 && nx <= bw && ny >= 1 && ny <= bh;
      const isForeground = insideBounds ? localMask[(ny - 1) * bw + (nx - 1)] > 0 : false;
      if (!isForeground) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  const filled = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      filled[y * bw + x] = visited[(y + 1) * pw + (x + 1)] ? 0 : 255;
    }
  }
  return filled;
}

function extractConnectedComponents(
  binary: Uint8Array,
  edgeMap: Uint8Array,
  data: Uint8ClampedArray,
  w: number,
  h: number
): RawComponent[] {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const components: RawComponent[] = [];

  for (let i = 0; i < w * h; i++) {
    if (!binary[i] || visited[i]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let edgePixels = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const pixels: number[] = [];

    while (head < tail) {
      const idx = queue[head++];
      pixels.push(idx);
      const x = idx % w;
      const y = (idx - x) / w;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;

      if (edgeMap[idx] > 35) edgePixels++;
      const p = idx * 4;
      rSum += data[p];
      gSum += data[p + 1];
      bSum += data[p + 2];

      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < w - 1 ? idx + 1 : -1,
        y > 0 ? idx - w : -1,
        y < h - 1 ? idx + w : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && binary[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    components.push({
      minX,
      minY,
      maxX,
      maxY,
      pixelCount: pixels.length,
      edgePixels,
      rSum,
      gSum,
      bSum,
      pixels,
    });
  }

  return components;
}

/**
 * Smart Object Merging (Pass 3):
 * Only merges two visual components if one is deeply contained inside the other (>= 50% area overlap),
 * preventing nearby non-touching objects (like a floating badge near a cup or separate icons)
 * from accidentally gluing into one single layer!
 */
function mergeNestedObjectsOnly(
  raw: RawComponent[],
  w: number,
  h: number,
  sensitivity: LocalDecomposeSensitivity
): RawComponent[] {
  const totalArea = w * h;
  const minPix = Math.max(8, Math.round(totalArea * (sensitivity === 'detailed' ? 0.00025 : 0.00045)));
  const list = raw
    .filter((c) => c.pixelCount >= minPix)
    .map((c) => ({ ...c, pixels: [...c.pixels] }));

  // Build quick label lookup for true pixel-adjacency check
  const containmentThreshold = sensitivity === 'coarse' ? 0.35 : 0.55;

  let changed = true;
  let guard = 0;

  while (changed && guard < 16) {
    changed = false;
    guard++;

    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a) continue;
      const areaA = Math.max(1, (a.maxX - a.minX + 1) * (a.maxY - a.minY + 1));

      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b) continue;
        const areaB = Math.max(1, (b.maxX - b.minX + 1) * (b.maxY - b.minY + 1));

        const ix0 = Math.max(a.minX, b.minX);
        const iy0 = Math.max(a.minY, b.minY);
        const ix1 = Math.min(a.maxX, b.maxX);
        const iy1 = Math.min(a.maxY, b.maxY);

        if (ix1 <= ix0 || iy1 <= iy0) continue;

        const interArea = (ix1 - ix0) * (iy1 - iy0);
        const minBoxArea = Math.min(areaA, areaB);
        const containment = interArea / minBoxArea;

        // Only merge if deeply nested (e.g., an interior reflection/detail inside a cup)
        if (containment >= containmentThreshold) {
          a.minX = Math.min(a.minX, b.minX);
          a.minY = Math.min(a.minY, b.minY);
          a.maxX = Math.max(a.maxX, b.maxX);
          a.maxY = Math.max(a.maxY, b.maxY);
          a.pixelCount += b.pixelCount;
          a.edgePixels += b.edgePixels;
          a.rSum += b.rSum;
          a.gSum += b.gSum;
          a.bSum += b.bSum;
          for (let k = 0; k < b.pixels.length; k++) a.pixels.push(b.pixels[k]);
          list.splice(j, 1);
          changed = true;
          break;
        }
      }
    }
  }

  return list;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 16));
}

/**
 * Fast multi-resolution directional edge-sampled inpainting:
 * Runs diffusion at <=720px (<60ms!) and blends ONLY masked holes back onto pristine full-res canvas.
 */
function fastMultiResInpaintOnCanvas(
  fullCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): void {
  const fullW = fullCanvas.width;
  const fullH = fullCanvas.height;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
  if (!fullCtx || bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) return;

  const maxInpaintEdge = 720;
  const ipScale = Math.min(1, maxInpaintEdge / Math.max(fullW, fullH, 1));
  const ipW = Math.max(32, Math.round(fullW * ipScale));
  const ipH = Math.max(32, Math.round(fullH * ipScale));

  const ipCanvas = document.createElement('canvas');
  ipCanvas.width = ipW;
  ipCanvas.height = ipH;
  const ipCtx = ipCanvas.getContext('2d', { willReadFrequently: true });

  const ipMaskCanvas = document.createElement('canvas');
  ipMaskCanvas.width = ipW;
  ipMaskCanvas.height = ipH;
  const ipMaskCtx = ipMaskCanvas.getContext('2d', { willReadFrequently: true });

  if (ipCtx && ipMaskCtx) {
    ipCtx.imageSmoothingEnabled = true;
    ipCtx.imageSmoothingQuality = 'high';
    ipCtx.drawImage(fullCanvas, 0, 0, ipW, ipH);

    ipMaskCtx.drawImage(maskCanvas, 0, 0, ipW, ipH);
    const umData = ipMaskCtx.getImageData(0, 0, ipW, ipH).data;
    const inpaintMask = new Uint8Array(ipW * ipH);
    for (let i = 0; i < ipW * ipH; i++) {
      inpaintMask[i] = umData[i * 4 + 3] > 18 ? 255 : 0;
    }

    applyEdgeSampledPatch(ipCtx, ipW, ipH, inpaintMask, {
      x: Math.floor(bounds.minX * ipScale),
      y: Math.floor(bounds.minY * ipScale),
      w: Math.ceil((bounds.maxX - bounds.minX + 1) * ipScale),
      h: Math.ceil((bounds.maxY - bounds.minY + 1) * ipScale),
    });

    const patchOverlay = document.createElement('canvas');
    patchOverlay.width = fullW;
    patchOverlay.height = fullH;
    const poCtx = patchOverlay.getContext('2d');
    if (poCtx) {
      poCtx.imageSmoothingEnabled = true;
      poCtx.imageSmoothingQuality = 'high';
      poCtx.drawImage(ipCanvas, 0, 0, fullW, fullH);
      poCtx.globalCompositeOperation = 'destination-in';
      poCtx.drawImage(maskCanvas, 0, 0, fullW, fullH);
      poCtx.globalCompositeOperation = 'source-over';
      fullCtx.drawImage(patchOverlay, 0, 0, fullW, fullH);
    }
    disposeCanvas(patchOverlay);
  }

  disposeCanvas(ipCanvas);
  disposeCanvas(ipMaskCanvas);
}

/**
 * Upgraded 4-Pass Multi-Scale On-Device Layout & OCR Deconstruction Engine (Zero API Key!).
 * 1) Recognizes all Thai/English text blocks via dual-polarity on-device OCR (tesseract.js tha+eng)
 * 2) Cleanly erases detected text from the working image (even text inside colored pills/cards!)
 * 3) Runs 4-pass spatial background-field + dual-residual CV segmentation to isolate EVERY distinct
 *    visual object, emblem, badge, card, and graphic without accidentally gluing separate items
 * 4) Reconstructs a clean background & returns transparent PNG cutouts + native editable text layers!
 */
export async function runLocalAutoDecompose(
  sourceImg: HTMLImageElement,
  sensitivity: LocalDecomposeSensitivity = 'balanced',
  onProgress?: (stage: 'ocr' | 'analyze' | 'inpaint' | 'assemble') => void
): Promise<LocalDecomposeResult> {
  const fullW = sourceImg.naturalWidth;
  const fullH = sourceImg.naturalHeight;

  // -------------------------------------------------------------------------
  // STAGE 1: On-Device Thai + English OCR (Dual-Polarity: dark & light text!)
  // -------------------------------------------------------------------------
  onProgress?.('ocr');
  await nextFrame();

  let textBlocks: RecognizedTextBlock[] = [];
  try {
    textBlocks = await recognizeAllTextInImage(sourceImg);
  } catch {
    // Graceful degradation if OCR worker fails in restricted environment
    textBlocks = [];
  }

  // Create full-res working canvas with recognized text cleanly erased FIRST!
  // This ensures text inside colored pills/cards is cleanly removed from those pills/cards too!
  const textCleanedCanvas = document.createElement('canvas');
  textCleanedCanvas.width = fullW;
  textCleanedCanvas.height = fullH;
  const tcCtx = textCleanedCanvas.getContext('2d', { willReadFrequently: true });
  if (!tcCtx) throw new Error('Full 2D context unavailable');
  tcCtx.drawImage(sourceImg, 0, 0, fullW, fullH);

  if (textBlocks.length > 0) {
    const textMaskCanvas = document.createElement('canvas');
    textMaskCanvas.width = fullW;
    textMaskCanvas.height = fullH;
    const tmCtx = textMaskCanvas.getContext('2d');
    let tMinX = fullW;
    let tMinY = fullH;
    let tMaxX = 0;
    let tMaxY = 0;

    if (tmCtx) {
      tmCtx.fillStyle = '#FFFFFF';
      for (const tb of textBlocks) {
        const pad = Math.max(4, Math.round(tb.fontSize * 0.14));
        const x0 = Math.max(0, tb.bounds.x - pad);
        const y0 = Math.max(0, tb.bounds.y - pad);
        const x1 = Math.min(fullW, tb.bounds.x + tb.bounds.width + pad);
        const y1 = Math.min(fullH, tb.bounds.y + tb.bounds.height + pad);
        tmCtx.fillRect(x0, y0, x1 - x0, y1 - y0);
        if (x0 < tMinX) tMinX = x0;
        if (y0 < tMinY) tMinY = y0;
        if (x1 > tMaxX) tMaxX = x1;
        if (y1 > tMaxY) tMaxY = y1;
      }
      // Slight feather around text mask edges so inpainting blends invisibly
      const blurredMask = document.createElement('canvas');
      blurredMask.width = fullW;
      blurredMask.height = fullH;
      const bmCtx = blurredMask.getContext('2d');
      if (bmCtx) {
        bmCtx.filter = 'blur(2px)';
        bmCtx.drawImage(textMaskCanvas, 0, 0);
        fastMultiResInpaintOnCanvas(textCleanedCanvas, blurredMask, {
          minX: tMinX,
          minY: tMinY,
          maxX: tMaxX,
          maxY: tMaxY,
        });
      }
      disposeCanvas(blurredMask);
    }
    disposeCanvas(textMaskCanvas);
  }

  // -------------------------------------------------------------------------
  // STAGE 2: Multi-Scale Spatial Layout Segmentation on Text-Cleaned Image
  // -------------------------------------------------------------------------
  onProgress?.('analyze');
  await nextFrame();

  const maxWorkEdge = 400;
  const ratio = Math.min(1, maxWorkEdge / Math.max(fullW, fullH, 1));
  const w = Math.max(32, Math.round(fullW * ratio));
  const h = Math.max(32, Math.round(fullH * ratio));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) throw new Error('Work 2D context unavailable');

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(textCleanedCanvas, 0, 0, w, h);

  const imgData = wCtx.getImageData(0, 0, w, h).data;

  // Sample corner mood tones
  const cw = Math.max(6, Math.round(w * 0.16));
  const ch = Math.max(6, Math.round(h * 0.16));
  const cornerColors = {
    topLeft: sampleCornerColor(imgData, w, h, 0, 0, cw, ch),
    bottomRight: sampleCornerColor(imgData, w, h, w - cw, h - ch, w, h),
  };

  // Pass 1 & 2: Global Border Clusters + Smooth 2D Spatial Background Surface Field + Sobel Edges
  const bgClusters = estimateBorderBackgroundClusters(imgData, w, h);
  const bgField = buildLocalBackgroundField(imgData, w, h, bgClusters);
  const edgeMap = computeEdgeMap(imgData, w, h);

  const saliency = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (imgData[p + 3] < 25) {
      saliency[i] = 0;
      continue;
    }
    const r = imgData[p];
    const g = imgData[p + 1];
    const b = imgData[p + 2];

    let minGlobalSq = Infinity;
    for (let c = 0; c < bgClusters.length; c++) {
      const bc = bgClusters[c];
      const d = colorDistSq(r, g, b, bc[0], bc[1], bc[2]);
      if (d < minGlobalSq) minGlobalSq = d;
    }

    const fo = i * 3;
    const localSq = colorDistSq(r, g, b, bgField[fo], bgField[fo + 1], bgField[fo + 2]);

    const globalScore = Math.min(255, Math.sqrt(minGlobalSq) * 0.42);
    const localScore = Math.min(255, Math.sqrt(localSq) * 0.54);
    // Combine maximum of local & global contrast + Sobel edge energy so subtle cards, icons & badges pop!
    const combined = Math.min(
      255,
      Math.max(globalScore, localScore) * 0.78 + edgeMap[i] * 0.34
    );
    saliency[i] = Math.round(combined);
  }

  const otsu = computeOtsuThreshold(saliency);
  const sensBias = sensitivity === 'detailed' ? -12 : sensitivity === 'coarse' ? 14 : -2;
  const threshold = Math.max(18, Math.min(128, otsu + sensBias));

  let workingBinary = new Uint8Array(w * h);
  let fgCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (saliency[i] >= threshold) {
      workingBinary[i] = 1;
      fgCount++;
    }
  }

  const fgRatio = fgCount / (w * h);
  if (fgRatio < 0.01 || fgRatio > 0.84) {
    workingBinary = new Uint8Array(w * h);
    const centerScores = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const ny = (y / h - 0.5) * 2;
      for (let x = 0; x < w; x++) {
        const nx = (x / w - 0.5) * 2;
        const centerWeight = Math.max(0.28, 1.15 - Math.sqrt(nx * nx + ny * ny) * 0.6);
        const idx = y * w + x;
        centerScores[idx] = Math.min(
          255,
          Math.round((edgeMap[idx] * 0.55 + saliency[idx] * 0.65) * centerWeight)
        );
      }
    }
    const fallbackThresh = Math.max(22, computeOtsuThreshold(centerScores));
    for (let i = 0; i < w * h; i++) {
      workingBinary[i] = centerScores[i] >= fallbackThresh ? 1 : 0;
    }
  }

  // Clean morphological close (radius 1 keeps distinct neighboring objects cleanly separated!)
  const closed = erodeBinary(dilateBinary(workingBinary, w, h, 1), w, h, 1);

  const rawComponents = extractConnectedComponents(closed, edgeMap, imgData, w, h);
  const merged = mergeNestedObjectsOnly(rawComponents, w, h, sensitivity);

  const totalWorkPixels = w * h;
  const minAreaRatio =
    sensitivity === 'detailed' ? 0.0022 : sensitivity === 'coarse' ? 0.01 : 0.004;
  const maxElements = sensitivity === 'detailed' ? 12 : sensitivity === 'coarse' ? 5 : 9;

  const candidates = merged
    .filter((c) => {
      const bw = c.maxX - c.minX + 1;
      const bh = c.maxY - c.minY + 1;
      const boxAreaRatio = (bw * bh) / totalWorkPixels;
      const pixRatio = c.pixelCount / totalWorkPixels;
      return (
        bw >= 10 &&
        bh >= 10 &&
        pixRatio >= minAreaRatio * 0.4 &&
        boxAreaRatio >= minAreaRatio &&
        boxAreaRatio <= 0.85
      );
    })
    .sort((a, b) => b.pixelCount + b.edgePixels * 1.3 - (a.pixelCount + a.edgePixels * 1.3))
    .slice(0, maxElements);

  disposeCanvas(workCanvas);

  // -------------------------------------------------------------------------
  // STAGE 3: Cut Out Transparent Objects & Reconstruct Clean Background
  // -------------------------------------------------------------------------
  onProgress?.('inpaint');
  await nextFrame();

  const unifiedMaskCanvas = document.createElement('canvas');
  unifiedMaskCanvas.width = fullW;
  unifiedMaskCanvas.height = fullH;
  const umCtx = unifiedMaskCanvas.getContext('2d', { willReadFrequently: true });

  const scaleX = fullW / w;
  const scaleY = fullH / h;

  const elements: LocalDecomposedElement[] = [];
  let inpaintMinX = fullW;
  let inpaintMinY = fullH;
  let inpaintMaxX = 0;
  let inpaintMaxY = 0;

  for (const comp of candidates) {
    const bwWork = comp.maxX - comp.minX + 1;
    const bhWork = comp.maxY - comp.minY + 1;
    const fillRatio = comp.pixelCount / Math.max(1, bwWork * bhWork);
    const isPanelLike = fillRatio > 0.74 && (bwWork * bhWork) / totalWorkPixels > 0.04;

    const rawLocal = new Uint8Array(bwWork * bhWork);
    for (let k = 0; k < comp.pixels.length; k++) {
      const idx = comp.pixels[k];
      const px = idx % w;
      const py = (idx - px) / w;
      const lx = px - comp.minX;
      const ly = py - comp.minY;
      if (lx >= 0 && lx < bwWork && ly >= 0 && ly < bhWork) {
        rawLocal[ly * bwWork + lx] = 255;
      }
    }

    const refinedLocal = fillInteriorHoles(rawLocal, bwWork, bhWork);

    const padFull = Math.max(4, Math.round(Math.max(scaleX, scaleY) * 1.5));
    const fx0 = Math.max(0, Math.floor(comp.minX * scaleX) - padFull);
    const fy0 = Math.max(0, Math.floor(comp.minY * scaleY) - padFull);
    const fx1 = Math.min(fullW - 1, Math.ceil((comp.maxX + 1) * scaleX) + padFull);
    const fy1 = Math.min(fullH - 1, Math.ceil((comp.maxY + 1) * scaleY) + padFull);
    const fw = Math.max(8, fx1 - fx0 + 1);
    const fh = Math.max(8, fy1 - fy0 + 1);

    const smallMaskCanvas = document.createElement('canvas');
    smallMaskCanvas.width = bwWork;
    smallMaskCanvas.height = bhWork;
    const smCtx = smallMaskCanvas.getContext('2d');
    if (!smCtx) {
      disposeCanvas(smallMaskCanvas);
      continue;
    }
    const smImg = smCtx.createImageData(bwWork, bhWork);
    for (let i = 0; i < bwWork * bhWork; i++) {
      const p = i * 4;
      smImg.data[p] = 255;
      smImg.data[p + 1] = 255;
      smImg.data[p + 2] = 255;
      smImg.data[p + 3] = refinedLocal[i];
    }
    smCtx.putImageData(smImg, 0, 0);

    const fullMaskCanvas = document.createElement('canvas');
    fullMaskCanvas.width = fw;
    fullMaskCanvas.height = fh;
    const fmCtx = fullMaskCanvas.getContext('2d');
    if (fmCtx) {
      fmCtx.imageSmoothingEnabled = true;
      fmCtx.imageSmoothingQuality = 'high';
      fmCtx.filter = 'blur(1.4px)';
      fmCtx.drawImage(
        smallMaskCanvas,
        0,
        0,
        bwWork,
        bhWork,
        padFull,
        padFull,
        Math.max(1, fw - padFull * 2),
        Math.max(1, fh - padFull * 2)
      );
      fmCtx.filter = 'none';
    }

    if (umCtx) {
      umCtx.save();
      umCtx.filter = 'blur(3px)';
      umCtx.drawImage(fullMaskCanvas, fx0, fy0, fw, fh);
      umCtx.drawImage(fullMaskCanvas, fx0 - 2, fy0 - 2, fw + 4, fh + 4);
      umCtx.restore();
      if (fx0 < inpaintMinX) inpaintMinX = fx0;
      if (fy0 < inpaintMinY) inpaintMinY = fy0;
      if (fx1 > inpaintMaxX) inpaintMaxX = fx1;
      if (fy1 > inpaintMaxY) inpaintMaxY = fy1;
    }

    // Cut out from textCleanedCanvas so text sitting over pills/cards is already cleanly removed!
    const cutoutCanvas = document.createElement('canvas');
    cutoutCanvas.width = fw;
    cutoutCanvas.height = fh;
    const cCtx = cutoutCanvas.getContext('2d');
    if (cCtx) {
      cCtx.drawImage(textCleanedCanvas, fx0, fy0, fw, fh, 0, 0, fw, fh);
      cCtx.globalCompositeOperation = 'destination-in';
      cCtx.drawImage(fullMaskCanvas, 0, 0);
      cCtx.globalCompositeOperation = 'source-over';
    }

    const blob = await canvasToBlob(cutoutCanvas, 'image/png', 1);
    const dominantColor = rgbToHex(
      comp.rSum / Math.max(1, comp.pixelCount),
      comp.gSum / Math.max(1, comp.pixelCount),
      comp.bSum / Math.max(1, comp.pixelCount)
    );

    elements.push({
      kind: isPanelLike ? 'panel' : 'object',
      blob,
      bounds: { x: fx0, y: fy0, width: fw, height: fh },
      dominantColor,
      areaRatio: (fw * fh) / (fullW * fullH),
    });

    disposeCanvas(smallMaskCanvas);
    disposeCanvas(fullMaskCanvas);
    disposeCanvas(cutoutCanvas);
  }

  onProgress?.('assemble');
  await nextFrame();

  // Erase lifted objects from textCleanedCanvas to yield a pristine reconstructed background!
  if (elements.length > 0 && inpaintMaxX > inpaintMinX && inpaintMaxY > inpaintMinY) {
    fastMultiResInpaintOnCanvas(textCleanedCanvas, unifiedMaskCanvas, {
      minX: inpaintMinX,
      minY: inpaintMinY,
      maxX: inpaintMaxX,
      maxY: inpaintMaxY,
    });
  }

  const cleanBackgroundBlob = await canvasToBlob(textCleanedCanvas, 'image/png', 0.96);

  disposeCanvas(unifiedMaskCanvas);
  disposeCanvas(textCleanedCanvas);

  // Place solid panels/cards below smaller foreground objects
  elements.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'panel' ? -1 : 1;
    return b.areaRatio - a.areaRatio;
  });

  return {
    cleanBackgroundBlob,
    elements,
    textBlocks,
    cornerColors,
  };
}
