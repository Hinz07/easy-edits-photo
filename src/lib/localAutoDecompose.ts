import { applyEdgeSampledPatch, rgbToHex } from './imageProcessor';
import { canvasToBlob, disposeCanvas } from './memoryGuard';

export type LocalDecomposeSensitivity = 'coarse' | 'balanced' | 'detailed';

export interface LocalDecomposedElement {
  kind: 'object' | 'text-block';
  blob: Blob;
  bounds: { x: number; y: number; width: number; height: number };
  dominantColor: string;
  areaRatio: number;
}

export interface LocalDecomposeResult {
  cleanBackgroundBlob: Blob;
  elements: LocalDecomposedElement[];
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

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Perceptually weighted RGB distance (fast Lab approximation)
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
 * Quantizes border pixels into up to 4 dominant background color clusters
 * so solid backdrops, 2-tone gradients, and framed posters are modeled accurately.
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

  // Simple greedy color-bin clustering (4 clusters max, very fast)
  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  const mergeThreshSq = 38 * 38 * 4;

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
  const top = clusters.slice(0, 4).filter((c) => c.count >= Math.max(2, samples.length * 0.06));
  const chosen = top.length > 0 ? top : clusters.slice(0, 2);
  return chosen.map((c) => [c.r / c.count, c.g / c.count, c.b / c.count]);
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

/**
 * Computes Sobel edge magnitude per pixel (0..255).
 */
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

/**
 * Otsu's optimal adaptive threshold over a 0..255 saliency histogram.
 */
function computeOtsuThreshold(values: Uint8Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < values.length; i++) {
    hist[values[i]]++;
  }
  const total = values.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 42;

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

/**
 * Flood-fills from the outer 1-pixel rim of a component's local mask so interior
 * bright highlights/details inside an object stay opaque (no punched-out holes!).
 */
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
      // Any pixel unreachable from the outside rim belongs to the solid foreground object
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

      if (edgeMap[idx] > 38) edgePixels++;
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
 * Merges horizontally-aligned characters/words (including Thai floating upper/lower vowels
 * and tone marks) into unified text lines, and merges overlapping graphic fragments.
 */
function mergeRelatedComponents(
  raw: RawComponent[],
  w: number,
  h: number,
  sensitivity: LocalDecomposeSensitivity
): RawComponent[] {
  const totalArea = w * h;
  // Filter tiny dust before grouping
  const minPix = Math.max(6, Math.round(totalArea * 0.00018));
  const list = raw
    .filter((c) => c.pixelCount >= minPix)
    .map((c) => ({ ...c, pixels: [...c.pixels] }));

  const horizGapFactor = sensitivity === 'detailed' ? 1.05 : sensitivity === 'coarse' ? 2.1 : 1.5;
  const vertAlignTol = Math.max(4, Math.round(h * 0.025));

  let changed = true;
  let guard = 0;

  while (changed && guard < 18) {
    changed = false;
    guard++;

    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a) continue;
      const aw = a.maxX - a.minX + 1;
      const ah = a.maxY - a.minY + 1;

      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b) continue;
        const bw = b.maxX - b.minX + 1;
        const bh = b.maxY - b.minY + 1;

        // 1. Check bounding-box overlap or containment
        const pad = sensitivity === 'coarse' ? 4 : 2;
        const overlaps =
          a.minX - pad <= b.maxX &&
          a.maxX + pad >= b.minX &&
          a.minY - pad <= b.maxY &&
          a.maxY + pad >= b.minY;

        // 2. Check Thai/English text-line proximity (same row, small horizontal gap, similar height, or floating vowel above/below)
        const maxTextH = h * 0.16;
        const bothSmallEnoughForText = ah <= maxTextH && bh <= maxTextH;
        const vOverlap = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
        const minH = Math.max(1, Math.min(ah, bh));
        const maxH = Math.max(ah, bh);
        const hGap = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
        const vGap = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));

        const sameTextLine =
          bothSmallEnoughForText &&
          vOverlap >= -vertAlignTol * 0.3 &&
          (vOverlap / minH > 0.28 || Math.abs((a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2) < maxH * 0.52) &&
          hGap <= Math.max(10, maxH * horizGapFactor) &&
          maxH / minH < 3.4;

        // Floating Thai upper vowels / tone marks directly above/below consonant
        const floatingThaiDiacritic =
          bothSmallEnoughForText &&
          minH <= h * 0.045 &&
          hGap === 0 &&
          vGap <= Math.max(6, maxH * 0.45);

        if (overlaps || sameTextLine || floatingThaiDiacritic) {
          a.minX = Math.min(a.minX, b.minX);
          a.minY = Math.min(a.minY, b.minY);
          a.maxX = Math.max(a.maxX, b.maxX);
          a.maxY = Math.max(a.maxY, b.maxY);
          a.pixelCount += b.pixelCount;
          a.edgePixels += b.edgePixels;
          a.rSum += b.rSum;
          a.gSum += b.gSum;
          a.bSum += b.bSum;
          for (let k = 0; k < b.pixels.length; k++) {
            a.pixels.push(b.pixels[k]);
          }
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
 * 100% On-Device Computer Vision Auto-Decomposition Pipeline (Zero API Key, Zero Network).
 * Separates a flat uploaded image into:
 * 1) Clean reconstructed background (edge-sampled directional inpainting)
 * 2) Independently movable, transparent-cutout foreground elements & text blocks
 * 3) Auto-sampled corner lighting colors for spatial mood grading
 */
export async function runLocalAutoDecompose(
  sourceImg: HTMLImageElement,
  sensitivity: LocalDecomposeSensitivity = 'balanced',
  onProgress?: (stage: 'analyze' | 'inpaint' | 'assemble') => void
): Promise<LocalDecomposeResult> {
  const fullW = sourceImg.naturalWidth;
  const fullH = sourceImg.naturalHeight;

  onProgress?.('analyze');
  await nextFrame();

  // Step 1: Compact analysis buffer (max 360px longest edge -> <40ms on mobile!)
  const maxWorkEdge = 360;
  const ratio = Math.min(1, maxWorkEdge / Math.max(fullW, fullH, 1));
  const w = Math.max(32, Math.round(fullW * ratio));
  const h = Math.max(32, Math.round(fullH * ratio));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) throw new Error('Canvas 2D unavailable');

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(sourceImg, 0, 0, w, h);

  const imgData = wCtx.getImageData(0, 0, w, h).data;

  // Sample corner mood tones
  const cw = Math.max(6, Math.round(w * 0.16));
  const ch = Math.max(6, Math.round(h * 0.16));
  const cornerColors = {
    topLeft: sampleCornerColor(imgData, w, h, 0, 0, cw, ch),
    bottomRight: sampleCornerColor(imgData, w, h, w - cw, h - ch, w, h),
  };

  // Step 2: Border-prior background model + Sobel edge saliency map
  const bgClusters = estimateBorderBackgroundClusters(imgData, w, h);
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

    let minDistSq = Infinity;
    for (let c = 0; c < bgClusters.length; c++) {
      const bc = bgClusters[c];
      const d = colorDistSq(r, g, b, bc[0], bc[1], bc[2]);
      if (d < minDistSq) minDistSq = d;
    }
    const colorScore = Math.min(255, Math.sqrt(minDistSq) * 0.45);
    const combined = Math.min(255, colorScore * 0.8 + edgeMap[i] * 0.35);
    saliency[i] = Math.round(combined);
  }

  // Adaptive Otsu thresholding modulated by sensitivity
  const otsu = computeOtsuThreshold(saliency);
  const sensBias = sensitivity === 'detailed' ? -10 : sensitivity === 'coarse' ? 14 : 0;
  const threshold = Math.max(20, Math.min(135, otsu + sensBias));

  const binaryRaw = new Uint8Array(w * h);
  let fgCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (saliency[i] >= threshold) {
      binaryRaw[i] = 1;
      fgCount++;
    }
  }

  // Fallback for busy scenic photos where border model misses a central subject:
  // use center-weighted saliency contrast against outer ring mean!
  const fgRatio = fgCount / (w * h);
  let workingBinary = binaryRaw;
  if (fgRatio < 0.015 || fgRatio > 0.82) {
    workingBinary = new Uint8Array(w * h);
    const centerScores = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const ny = (y / h - 0.5) * 2;
      for (let x = 0; x < w; x++) {
        const nx = (x / w - 0.5) * 2;
        const centerWeight = Math.max(0.25, 1.15 - Math.sqrt(nx * nx + ny * ny) * 0.65);
        const idx = y * w + x;
        centerScores[idx] = Math.min(255, Math.round((edgeMap[idx] * 0.6 + saliency[idx] * 0.6) * centerWeight));
      }
    }
    const fallbackThresh = Math.max(24, computeOtsuThreshold(centerScores));
    for (let i = 0; i < w * h; i++) {
      workingBinary[i] = centerScores[i] >= fallbackThresh ? 1 : 0;
    }
  }

  // Morphological close (connect tight graphic strokes & text characters cleanly)
  const closed = erodeBinary(dilateBinary(workingBinary, w, h, 1), w, h, 1);

  // Step 3: Connected Components + Intelligent Grouping (Thai/EN text lines & objects)
  const rawComponents = extractConnectedComponents(closed, edgeMap, imgData, w, h);
  const merged = mergeRelatedComponents(rawComponents, w, h, sensitivity);

  const totalWorkPixels = w * h;
  const minAreaRatio = sensitivity === 'detailed' ? 0.0025 : sensitivity === 'coarse' ? 0.012 : 0.0045;
  const maxElements = sensitivity === 'detailed' ? 10 : sensitivity === 'coarse' ? 5 : 8;

  const candidates = merged
    .filter((c) => {
      const bw = c.maxX - c.minX + 1;
      const bh = c.maxY - c.minY + 1;
      const boxAreaRatio = (bw * bh) / totalWorkPixels;
      const pixRatio = c.pixelCount / totalWorkPixels;
      // Exclude noise and full-frame backgrounds
      return (
        bw >= 8 &&
        bh >= 8 &&
        pixRatio >= minAreaRatio * 0.45 &&
        boxAreaRatio >= minAreaRatio &&
        boxAreaRatio <= 0.86
      );
    })
    .sort((a, b) => {
      const scoreA = a.pixelCount + a.edgePixels * 1.4;
      const scoreB = b.pixelCount + b.edgePixels * 1.4;
      return scoreB - scoreA;
    })
    .slice(0, maxElements);

  disposeCanvas(workCanvas);

  // Step 4: Cut out each element with crisp transparent alpha mask & build unified inpaint mask
  onProgress?.('inpaint');
  await nextFrame();

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullW;
  fullCanvas.height = fullH;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
  if (!fullCtx) throw new Error('Full 2D context unavailable');
  fullCtx.drawImage(sourceImg, 0, 0, fullW, fullH);

  // Unified full-res inpaint mask (painted via canvas for fast anti-aliased upscaling)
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
    const aspect = bwWork / Math.max(1, bhWork);
    const edgeDensity = comp.edgePixels / Math.max(1, comp.pixelCount);
    const fillRatio = comp.pixelCount / Math.max(1, bwWork * bhWork);

    // Heuristic classification: wide, moderately high-edge, thin-height strips are text blocks
    const isTextLike =
      aspect >= 2.1 &&
      bhWork <= h * 0.22 &&
      edgeDensity >= 0.24 &&
      fillRatio <= 0.72;

    // Build local alpha mask in analysis resolution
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

    // For objects/cards/badges, fill interior holes so white highlights stay solid;
    // for text blocks, slightly dilate strokes so Thai vowels & serifs stay crisp!
    const refinedLocal = isTextLike
      ? dilateBinary(
          rawLocal.map((v) => (v > 0 ? 1 : 0)),
          bwWork,
          bhWork,
          1
        ).map((v) => (v > 0 ? 255 : 0))
      : fillInteriorHoles(rawLocal, bwWork, bhWork);

    // Compute full-res bounding box with small comfortable margin
    const padFull = Math.max(4, Math.round(Math.max(scaleX, scaleY) * 1.5));
    const fx0 = Math.max(0, Math.floor(comp.minX * scaleX) - padFull);
    const fy0 = Math.max(0, Math.floor(comp.minY * scaleY) - padFull);
    const fx1 = Math.min(fullW - 1, Math.ceil((comp.maxX + 1) * scaleX) + padFull);
    const fy1 = Math.min(fullH - 1, Math.ceil((comp.maxY + 1) * scaleY) + padFull);
    const fw = Math.max(8, fx1 - fx0 + 1);
    const fh = Math.max(8, fy1 - fy0 + 1);

    // Small mask canvas -> smoothly upscaled & softly feathered full-res alpha mask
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
      fmCtx.filter = isTextLike ? 'blur(0.6px)' : 'blur(1.4px)';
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

    // Paint dilated silhouette into unified background inpaint mask (to prevent halo edges)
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

    // Cut out transparent PNG element
    const cutoutCanvas = document.createElement('canvas');
    cutoutCanvas.width = fw;
    cutoutCanvas.height = fh;
    const cCtx = cutoutCanvas.getContext('2d');
    if (cCtx) {
      cCtx.drawImage(fullCanvas, fx0, fy0, fw, fh, 0, 0, fw, fh);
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
      kind: isTextLike ? 'text-block' : 'object',
      blob,
      bounds: { x: fx0, y: fy0, width: fw, height: fh },
      dominantColor,
      areaRatio: (fw * fh) / (fullW * fullH),
    });

    disposeCanvas(smallMaskCanvas);
    disposeCanvas(fullMaskCanvas);
    disposeCanvas(cutoutCanvas);
  }

  // Step 5: Reconstruct clean background via fast multi-resolution directional edge-sampled inpainting
  // Runs diffusion at <=720px (<60ms even on mobile!) and blends ONLY masked holes onto full-res pixels!
  onProgress?.('assemble');
  await nextFrame();

  if (umCtx && elements.length > 0 && inpaintMaxX > inpaintMinX && inpaintMaxY > inpaintMinY) {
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

      ipMaskCtx.drawImage(unifiedMaskCanvas, 0, 0, ipW, ipH);
      const umData = ipMaskCtx.getImageData(0, 0, ipW, ipH).data;
      const inpaintMask = new Uint8Array(ipW * ipH);
      for (let i = 0; i < ipW * ipH; i++) {
        inpaintMask[i] = umData[i * 4 + 3] > 18 ? 255 : 0;
      }

      applyEdgeSampledPatch(ipCtx, ipW, ipH, inpaintMask, {
        x: Math.floor(inpaintMinX * ipScale),
        y: Math.floor(inpaintMinY * ipScale),
        w: Math.ceil((inpaintMaxX - inpaintMinX + 1) * ipScale),
        h: Math.ceil((inpaintMaxY - inpaintMinY + 1) * ipScale),
      });

      // Blend only the inpainted patches seamlessly onto the pristine full-res background
      const patchOverlay = document.createElement('canvas');
      patchOverlay.width = fullW;
      patchOverlay.height = fullH;
      const poCtx = patchOverlay.getContext('2d');
      if (poCtx) {
        poCtx.imageSmoothingEnabled = true;
        poCtx.imageSmoothingQuality = 'high';
        poCtx.drawImage(ipCanvas, 0, 0, fullW, fullH);
        poCtx.globalCompositeOperation = 'destination-in';
        poCtx.drawImage(unifiedMaskCanvas, 0, 0, fullW, fullH);
        poCtx.globalCompositeOperation = 'source-over';
        fullCtx.drawImage(patchOverlay, 0, 0, fullW, fullH);
      }
      disposeCanvas(patchOverlay);
    }

    disposeCanvas(ipCanvas);
    disposeCanvas(ipMaskCanvas);
  }

  const cleanBackgroundBlob = await canvasToBlob(fullCanvas, 'image/png', 0.96);

  disposeCanvas(unifiedMaskCanvas);
  disposeCanvas(fullCanvas);

  // Order layers intuitively: larger visual objects at bottom, smaller graphics & text blocks on top
  elements.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'object' ? -1 : 1;
    return b.areaRatio - a.areaRatio;
  });

  return {
    cleanBackgroundBlob,
    elements,
    cornerColors,
  };
}
