import type Tesseract from 'tesseract.js';
import { rgbToHex } from './imageProcessor';
import { disposeCanvas } from './memoryGuard';

export interface RecognizedTextBlock {
  text: string;
  confidence: number;
  bounds: { x: number; y: number; width: number; height: number };
  fill: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  fontFamily: string;
  align: 'left' | 'center' | 'right';
}

let cachedWorker: Tesseract.Worker | null = null;
let workerInitPromise: Promise<Tesseract.Worker> | null = null;

async function getOcrWorker(
  onStatus?: (progress: number) => void
): Promise<Tesseract.Worker> {
  if (cachedWorker) return cachedWorker;
  if (workerInitPromise) return workerInitPromise;

  workerInitPromise = (async () => {
    const TesseractMod = await import('tesseract.js');
    const worker = await TesseractMod.createWorker('tha+eng', 1, {
      logger: (m) => {
        if (onStatus && typeof m.progress === 'number') {
          onStatus(Math.round(m.progress * 100));
        }
      },
    });
    cachedWorker = worker;
    return worker;
  })();

  try {
    return await workerInitPromise;
  } catch (err) {
    workerInitPromise = null;
    throw err;
  }
}

function containsThai(str: string): boolean {
  return /[\u0E00-\u0E7F]/.test(str);
}

function hasMeaningfulChars(str: string): boolean {
  const cleaned = str.replace(/[^\u0E00-\u0E7FA-Za-z0-9]/g, '');
  return cleaned.length >= 2;
}

/**
 * Reconstructs natural Thai + English spacing from Tesseract word bounding boxes.
 * Tesseract often inserts single spaces between Thai syllables; we only keep a space
 * between consecutive Thai words when the actual visual horizontal gap is wide enough.
 */
function reconstructLineTextFromWords(line: Tesseract.Line): string {
  const words = (line.words || []).filter((w) => w.text && w.text.trim().length > 0);
  if (words.length === 0) {
    return cleanFallbackThaiText(line.text || '');
  }

  // Estimate average character width in this line
  let totalChars = 0;
  let totalCharW = 0;
  for (const w of words) {
    const txt = w.text.trim();
    const bw = Math.max(1, w.bbox.x1 - w.bbox.x0);
    totalChars += txt.length;
    totalCharW += bw;
  }
  const avgCharW = Math.max(6, totalCharW / Math.max(1, totalChars));

  let result = '';
  for (let i = 0; i < words.length; i++) {
    const cur = words[i];
    const curTxt = cur.text.trim();
    if (!curTxt) continue;

    if (i === 0) {
      result = curTxt;
      continue;
    }

    const prev = words[i - 1];
    const prevTxt = prev.text.trim();
    const gap = cur.bbox.x0 - prev.bbox.x1;
    const prevEndsThai = /[\u0E00-\u0E7F]$/.test(prevTxt);
    const curStartsThai = /^[\u0E00-\u0E7F]/.test(curTxt);

    if (prevEndsThai && curStartsThai) {
      // Join Thai syllables unless there is a genuine phrase space (> 0.62 * avgCharW)
      if (gap > avgCharW * 0.62) {
        result += ' ' + curTxt;
      } else {
        result += curTxt;
      }
    } else {
      result += ' ' + curTxt;
    }
  }

  return normalizeOcrPunctuation(result);
}

function cleanFallbackThaiText(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  // Repeatedly collapse single spaces between Thai characters
  for (let i = 0; i < 4; i++) {
    s = s.replace(/([\u0E00-\u0E7F]) ([\u0E00-\u0E7F])/g, '$1$2');
  }
  return normalizeOcrPunctuation(s);
}

function normalizeOcrPunctuation(s: string): string {
  return s
    // Never leave whitespace before a Thai combining vowel or tone mark
    .replace(/\s+([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])/g, '$1')
    .replace(/^[\s|_~`'"]+/, '')
    .replace(/[\s|_~`'"]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Samples the exact ink color, background contrast, boldness, and recommended font
 * from the source image pixels inside a recognized text bounding box.
 */
function measureTextTypography(
  srcCtx: CanvasRenderingContext2D,
  imgW: number,
  imgH: number,
  bounds: { x: number; y: number; width: number; height: number },
  text: string
): {
  fill: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  fontFamily: string;
  align: 'left' | 'center' | 'right';
} {
  const bx = Math.max(0, Math.floor(bounds.x));
  const by = Math.max(0, Math.floor(bounds.y));
  const bw = Math.min(imgW - bx, Math.max(4, Math.ceil(bounds.width)));
  const bh = Math.min(imgH - by, Math.max(4, Math.ceil(bounds.height)));

  // Sample border strip around the box for local background color
  const pad = 4;
  const rx = Math.max(0, bx - pad);
  const ry = Math.max(0, by - pad);
  const rw = Math.min(imgW - rx, bw + pad * 2);
  const rh = Math.min(imgH - ry, bh + pad * 2);

  const imgData = srcCtx.getImageData(rx, ry, rw, rh).data;

  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgN = 0;

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      if (x >= 2 && x < rw - 2 && y >= 2 && y < rh - 2) continue;
      const p = (y * rw + x) * 4;
      bgR += imgData[p];
      bgG += imgData[p + 1];
      bgB += imgData[p + 2];
      bgN++;
    }
  }
  if (bgN > 0) {
    bgR /= bgN;
    bgG /= bgN;
    bgB /= bgN;
  }

  // Score interior pixels by color distance from local background -> top 22% furthest are text ink!
  const distances: Array<{ d: number; r: number; g: number; b: number }> = [];
  const step = Math.max(1, Math.floor(Math.sqrt((rw * rh) / 4000)));
  for (let y = 2; y < rh - 2; y += step) {
    for (let x = 2; x < rw - 2; x += step) {
      const p = (y * rw + x) * 4;
      const r = imgData[p];
      const g = imgData[p + 1];
      const b = imgData[p + 2];
      const d = (r - bgR) * (r - bgR) + (g - bgG) * (g - bgG) + (b - bgB) * (b - bgB);
      distances.push({ d, r, g, b });
    }
  }

  distances.sort((a, b) => b.d - a.d);
  const inkSampleCount = Math.max(1, Math.floor(distances.length * 0.16));
  let inkR = 0;
  let inkG = 0;
  let inkB = 0;
  let strongInkCount = 0;
  const maxDist = distances[0]?.d ?? 1;

  for (let i = 0; i < inkSampleCount; i++) {
    inkR += distances[i].r;
    inkG += distances[i].g;
    inkB += distances[i].b;
  }
  for (let i = 0; i < distances.length; i++) {
    if (distances[i].d > maxDist * 0.35) strongInkCount++;
  }

  const fill =
    inkSampleCount > 0
      ? rgbToHex(inkR / inkSampleCount, inkG / inkSampleCount, inkB / inkSampleCount)
      : '#FFFFFF';

  const inkDensity = strongInkCount / Math.max(1, distances.length);
  const isThai = containsThai(text);
  const lineCount = Math.max(1, text.split('\n').length);
  const singleLineH = bh / lineCount;

  // Thai lines with upper/lower vowels have taller bbox than cap height
  const fontSize = Math.max(
    12,
    Math.min(220, Math.round(singleLineH * (isThai ? 0.68 : 0.78)))
  );

  const fontWeight: '400' | '500' | '600' | '700' | '800' =
    inkDensity > 0.32 ? '700' : inkDensity > 0.22 ? '600' : '500';

  const isAllCapsLatin = !isThai && text === text.toUpperCase() && /[A-Z]/.test(text);
  const fontFamily = isThai
    ? fontSize >= 36
      ? 'Prompt'
      : 'IBM Plex Sans Thai'
    : isAllCapsLatin
      ? 'Montserrat'
      : 'Inter';

  const boxCenterX = bounds.x + bounds.width / 2;
  const isCentered = Math.abs(boxCenterX - imgW / 2) < imgW * 0.08;
  const align: 'left' | 'center' | 'right' = isCentered
    ? 'center'
    : bounds.x > imgW * 0.55
      ? 'right'
      : 'left';

  return { fill, fontSize, fontWeight, fontFamily, align };
}

/**
 * Prepares a high-contrast grayscale canvas optimized for Tesseract LSTM OCR.
 * Setting invert=true converts white/gold text on dark backgrounds into crisp dark-on-white!
 */
function buildPreprocessedOcrCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  crop: { x: number; y: number; width: number; height: number },
  targetScale: number,
  invert: boolean,
  padding = 20
): { canvas: HTMLCanvasElement; scale: number; padding: number } {
  const drawW = Math.max(16, Math.round(crop.width * targetScale));
  const drawH = Math.max(16, Math.round(crop.height * targetScale));

  const c = document.createElement('canvas');
  c.width = drawW + padding * 2;
  c.height = drawH + padding * 2;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas: c, scale: targetScale, padding };

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, padding, padding, drawW, drawH);

  const imgData = ctx.getImageData(padding, padding, drawW, drawH);
  const data = imgData.data;

  // Contrast-stretched luminance with optional polarity inversion
  let minL = 255;
  let maxL = 0;
  const lums = new Uint8Array(drawW * drawH);
  for (let i = 0; i < drawW * drawH; i++) {
    const p = i * 4;
    let l = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    if (invert) l = 255 - l;
    lums[i] = l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }

  const range = Math.max(24, maxL - minL);
  for (let i = 0; i < drawW * drawH; i++) {
    const norm = ((lums[i] - minL) / range) * 255;
    // Gentle S-curve contrast boost without destroying Thai vowel strokes
    const boosted = Math.max(0, Math.min(255, Math.round((norm - 128) * 1.25 + 128)));
    const p = i * 4;
    data[p] = boosted;
    data[p + 1] = boosted;
    data[p + 2] = boosted;
    data[p + 3] = 255;
  }
  ctx.putImageData(imgData, padding, padding);

  return { canvas: c, scale: targetScale, padding };
}

function boxIoU(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  return inter / Math.max(1, Math.min(areaA, areaB));
}

function extractLinesFromPage(
  page: Tesseract.Page,
  scale: number,
  padding: number,
  offsetX: number,
  offsetY: number,
  maxW: number,
  maxH: number
): Array<{
  text: string;
  confidence: number;
  bounds: { x: number; y: number; width: number; height: number };
}> {
  const results: Array<{
    text: string;
    confidence: number;
    bounds: { x: number; y: number; width: number; height: number };
  }> = [];

  for (const block of page.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const text = reconstructLineTextFromWords(line);
        if (!hasMeaningfulChars(text)) continue;

        const conf = line.confidence ?? 0;
        // Require stronger confidence for very short strings to avoid graphic noise false positives
        const minConf = text.length <= 3 ? 62 : 42;
        if (conf < minConf) continue;

        const x0 = Math.max(0, (line.bbox.x0 - padding) / scale + offsetX);
        const y0 = Math.max(0, (line.bbox.y0 - padding) / scale + offsetY);
        const x1 = Math.min(maxW, (line.bbox.x1 - padding) / scale + offsetX);
        const y1 = Math.min(maxH, (line.bbox.y1 - padding) / scale + offsetY);
        const w = x1 - x0;
        const h = y1 - y0;
        if (w < 12 || h < 8 || h > maxH * 0.35) continue;

        results.push({
          text,
          confidence: conf,
          bounds: {
            x: Math.round(x0),
            y: Math.round(y0),
            width: Math.round(w),
            height: Math.round(h),
          },
        });
      }
    }
  }
  return results;
}

/**
 * Dual-polarity Full-Image Thai + English OCR (handles both dark text on light backgrounds
 * AND white/bright text on dark posters/photos simultaneously, 100% offline with zero API!).
 */
export async function recognizeAllTextInImage(
  sourceImg: HTMLImageElement,
  onProgress?: (pct: number) => void
): Promise<RecognizedTextBlock[]> {
  const fullW = sourceImg.naturalWidth;
  const fullH = sourceImg.naturalHeight;
  const ocrMaxEdge = 1360;
  const scale = Math.min(1.2, ocrMaxEdge / Math.max(fullW, fullH, 1));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = fullW;
  srcCanvas.height = fullH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return [];
  srcCtx.drawImage(sourceImg, 0, 0, fullW, fullH);

  const worker = await getOcrWorker((p) => onProgress?.(Math.round(p * 0.25)));
  await worker.setParameters({
    tessedit_pageseg_mode: '11' as Tesseract.PSM, // SPARSE_TEXT — ideal for posters/infographics!
  });

  const crop = { x: 0, y: 0, width: fullW, height: fullH };
  const normalPrep = buildPreprocessedOcrCanvas(sourceImg, crop, scale, false, 16);
  const invertPrep = buildPreprocessedOcrCanvas(sourceImg, crop, scale, true, 16);

  const rawLines: Array<{
    text: string;
    confidence: number;
    bounds: { x: number; y: number; width: number; height: number };
  }> = [];

  try {
    onProgress?.(35);
    const resNormal = await worker.recognize(normalPrep.canvas, {}, { blocks: true });
    rawLines.push(
      ...extractLinesFromPage(
        resNormal.data,
        normalPrep.scale,
        normalPrep.padding,
        0,
        0,
        fullW,
        fullH
      )
    );

    onProgress?.(70);
    const resInvert = await worker.recognize(invertPrep.canvas, {}, { blocks: true });
    rawLines.push(
      ...extractLinesFromPage(
        resInvert.data,
        invertPrep.scale,
        invertPrep.padding,
        0,
        0,
        fullW,
        fullH
      )
    );
  } finally {
    disposeCanvas(normalPrep.canvas);
    disposeCanvas(invertPrep.canvas);
  }

  onProgress?.(92);

  // Deduplicate overlapping detections from normal + inverted passes, keeping highest quality
  rawLines.sort((a, b) => {
    const scoreA = a.confidence + Math.min(20, a.text.length * 1.2);
    const scoreB = b.confidence + Math.min(20, b.text.length * 1.2);
    return scoreB - scoreA;
  });

  const deduped: typeof rawLines = [];
  for (const item of rawLines) {
    const dup = deduped.some((kept) => boxIoU(kept.bounds, item.bounds) > 0.35);
    if (!dup) {
      deduped.push(item);
    }
  }

  // Merge adjacent line fragments on the same horizontal row if split by OCR
  deduped.sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
  const merged: typeof rawLines = [];
  for (const item of deduped) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const vOverlap =
        Math.min(prev.bounds.y + prev.bounds.height, item.bounds.y + item.bounds.height) -
        Math.max(prev.bounds.y, item.bounds.y);
      const minH = Math.min(prev.bounds.height, item.bounds.height);
      const hGap = item.bounds.x - (prev.bounds.x + prev.bounds.width);
      if (vOverlap > minH * 0.5 && hGap >= -10 && hGap < minH * 1.35) {
        const x0 = Math.min(prev.bounds.x, item.bounds.x);
        const y0 = Math.min(prev.bounds.y, item.bounds.y);
        const x1 = Math.max(prev.bounds.x + prev.bounds.width, item.bounds.x + item.bounds.width);
        const y1 = Math.max(prev.bounds.y + prev.bounds.height, item.bounds.y + item.bounds.height);
        prev.bounds = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        prev.text = `${prev.text} ${item.text}`.trim();
        prev.confidence = Math.max(prev.confidence, item.confidence);
        continue;
      }
    }
    merged.push({ ...item, bounds: { ...item.bounds } });
  }

  const finalBlocks: RecognizedTextBlock[] = merged.slice(0, 14).map((item) => {
    const typo = measureTextTypography(srcCtx, fullW, fullH, item.bounds, item.text);
    return {
      text: item.text,
      confidence: item.confidence,
      bounds: item.bounds,
      ...typo,
    };
  });

  disposeCanvas(srcCanvas);
  onProgress?.(100);
  return finalBlocks;
}

/**
 * Automatically expands a single tapped point (px, py) on an image into the local
 * horizontal text line bounding box so a user can just TAP a word on a photo to edit it!
 */
export function expandPointToTextLineRect(
  sourceImg: HTMLImageElement,
  px: number,
  py: number
): { x: number; y: number; width: number; height: number } {
  const fullW = sourceImg.naturalWidth;
  const fullH = sourceImg.naturalHeight;
  const scale = Math.min(1, 520 / Math.max(fullW, fullH, 1));
  const w = Math.max(32, Math.round(fullW * scale));
  const h = Math.max(32, Math.round(fullH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      x: Math.max(0, Math.round(px - fullW * 0.25)),
      y: Math.max(0, Math.round(py - fullH * 0.04)),
      width: Math.min(fullW, Math.round(fullW * 0.5)),
      height: Math.min(fullH, Math.round(fullH * 0.08)),
    };
  }
  ctx.drawImage(sourceImg, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const sx = Math.max(1, Math.min(w - 2, Math.round(px * scale)));
  const sy = Math.max(1, Math.min(h - 2, Math.round(py * scale)));

  // Estimate local background around the vertical band using outer columns & top/bottom margins
  const bandHalfH = Math.max(14, Math.round(h * 0.09));
  const yMin = Math.max(0, sy - bandHalfH);
  const yMax = Math.min(h - 1, sy + bandHalfH);

  // Compute row-wise horizontal edge energy to pinpoint exact line top & bottom!
  const rowEdge = new Float32Array(yMax - yMin + 1);
  const xScan0 = Math.max(1, sx - Math.round(w * 0.35));
  const xScan1 = Math.min(w - 2, sx + Math.round(w * 0.35));

  for (let y = yMin; y <= yMax; y++) {
    let e = 0;
    for (let x = xScan0; x <= xScan1; x++) {
      const p = (y * w + x) * 4;
      const pr = (y * w + x + 1) * 4;
      const diff =
        Math.abs(data[p] - data[pr]) +
        Math.abs(data[p + 1] - data[pr + 1]) +
        Math.abs(data[p + 2] - data[pr + 2]);
      if (diff > 55) e++;
    }
    rowEdge[y - yMin] = e;
  }

  let peakRow = sy - yMin;
  let peakVal = 0;
  for (let r = 0; r < rowEdge.length; r++) {
    // Prefer rows close to tapped sy
    const distPen = 1 - Math.abs(r - (sy - yMin)) / (bandHalfH * 1.4);
    const weighted = rowEdge[r] * Math.max(0.2, distPen);
    if (weighted > peakVal) {
      peakVal = weighted;
      peakRow = r;
    }
  }

  const rowThresh = Math.max(2, rowEdge[peakRow] * 0.16);
  let topR = peakRow;
  while (topR > 0 && rowEdge[topR - 1] >= rowThresh) topR--;
  let botR = peakRow;
  while (botR < rowEdge.length - 1 && rowEdge[botR + 1] >= rowThresh) botR++;

  const lineTop = Math.max(0, yMin + topR - 5);
  const lineBot = Math.min(h - 1, yMin + botR + 5);
  const lineH = Math.max(12, lineBot - lineTop + 1);

  // Now scan columns inside [lineTop..lineBot] outward from sx to find full text line width
  const colHasInk = new Uint8Array(w);
  for (let x = 1; x < w - 1; x++) {
    let colE = 0;
    for (let y = lineTop; y <= lineBot; y++) {
      const p = (y * w + x) * 4;
      const pr = (y * w + x + 1) * 4;
      const diff =
        Math.abs(data[p] - data[pr]) +
        Math.abs(data[p + 1] - data[pr + 1]) +
        Math.abs(data[p + 2] - data[pr + 2]);
      if (diff > 52) colE++;
    }
    if (colE >= 1) colHasInk[x] = 1;
  }

  const maxSpaceGap = Math.max(12, Math.round(lineH * 1.1));
  let leftX = sx;
  let gap = 0;
  for (let x = sx; x >= 1; x--) {
    if (colHasInk[x]) {
      leftX = x;
      gap = 0;
    } else {
      gap++;
      if (gap > maxSpaceGap) break;
    }
  }

  let rightX = sx;
  gap = 0;
  for (let x = sx; x < w - 1; x++) {
    if (colHasInk[x]) {
      rightX = x;
      gap = 0;
    } else {
      gap++;
      if (gap > maxSpaceGap) break;
    }
  }

  disposeCanvas(c);

  const padX = Math.max(8, Math.round(lineH * 0.45));
  const fx0 = Math.max(0, Math.floor((leftX - padX) / scale));
  const fy0 = Math.max(0, Math.floor((lineTop - 3) / scale));
  const fx1 = Math.min(fullW, Math.ceil((rightX + padX) / scale));
  const fy1 = Math.min(fullH, Math.ceil((lineBot + 3) / scale));

  const fw = Math.max(Math.round(fullW * 0.16), fx1 - fx0);
  const fh = Math.max(Math.round(fullH * 0.045), fy1 - fy0);

  return {
    x: Math.min(fullW - fw, fx0),
    y: Math.min(fullH - fh, fy0),
    width: Math.min(fullW, fw),
    height: Math.min(fullH, fh),
  };
}

/**
 * Recognizes text inside a specific tapped or dragged region of an image layer,
 * automatically testing both dark-on-light and light-on-dark polarities to return
 * the highest-confidence Thai/English text + exact tight bounding box & original color!
 */
export async function recognizeTextInRegion(
  sourceImg: HTMLImageElement,
  rect: { x: number; y: number; width: number; height: number }
): Promise<RecognizedTextBlock | null> {
  const fullW = sourceImg.naturalWidth;
  const fullH = sourceImg.naturalHeight;

  const rx = Math.max(0, Math.floor(rect.x));
  const ry = Math.max(0, Math.floor(rect.y));
  const rw = Math.min(fullW - rx, Math.max(16, Math.ceil(rect.width)));
  const rh = Math.min(fullH - ry, Math.max(12, Math.ceil(rect.height)));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = fullW;
  srcCanvas.height = fullH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return null;
  srcCtx.drawImage(sourceImg, 0, 0, fullW, fullH);

  // Upscale small text crops to at least ~96px tall for crystal-clear Thai vowel OCR
  const desiredScale = Math.max(1.2, Math.min(3.0, 96 / Math.max(16, rh)));
  const worker = await getOcrWorker();
  await worker.setParameters({
    tessedit_pageseg_mode: '6' as Tesseract.PSM, // SINGLE_BLOCK
  });

  const crop = { x: rx, y: ry, width: rw, height: rh };
  const normalPrep = buildPreprocessedOcrCanvas(sourceImg, crop, desiredScale, false, 24);
  const invertPrep = buildPreprocessedOcrCanvas(sourceImg, crop, desiredScale, true, 24);

  let bestText = '';
  let bestConf = -1;
  let bestTightBounds = { x: rx, y: ry, width: rw, height: rh };

  const evaluatePage = (page: Tesseract.Page, scale: number, padding: number) => {
    const lines = extractLinesFromPage(page, scale, padding, rx, ry, fullW, fullH);
    if (lines.length === 0) return;

    const joined = lines.map((l) => l.text).join('\n').trim();
    const avgConf = lines.reduce((s, l) => s + l.confidence, 0) / lines.length;
    const score = avgConf + Math.min(18, joined.length * 1.1);
    const bestScore = bestConf + Math.min(18, bestText.length * 1.1);

    if (hasMeaningfulChars(joined) && score > bestScore) {
      bestText = joined;
      bestConf = avgConf;
      const x0 = Math.min(...lines.map((l) => l.bounds.x));
      const y0 = Math.min(...lines.map((l) => l.bounds.y));
      const x1 = Math.max(...lines.map((l) => l.bounds.x + l.bounds.width));
      const y1 = Math.max(...lines.map((l) => l.bounds.y + l.bounds.height));
      bestTightBounds = {
        x: Math.max(0, x0 - 4),
        y: Math.max(0, y0 - 4),
        width: Math.min(fullW - Math.max(0, x0 - 4), x1 - x0 + 8),
        height: Math.min(fullH - Math.max(0, y0 - 4), y1 - y0 + 8),
      };
    }
  };

  try {
    const [resN, resI] = [
      await worker.recognize(normalPrep.canvas, {}, { blocks: true }),
      await worker.recognize(invertPrep.canvas, {}, { blocks: true }),
    ];
    evaluatePage(resN.data, normalPrep.scale, normalPrep.padding);
    evaluatePage(resI.data, invertPrep.scale, invertPrep.padding);
  } finally {
    disposeCanvas(normalPrep.canvas);
    disposeCanvas(invertPrep.canvas);
  }

  if (!bestText) {
    disposeCanvas(srcCanvas);
    return null;
  }

  const typo = measureTextTypography(srcCtx, fullW, fullH, bestTightBounds, bestText);
  disposeCanvas(srcCanvas);

  return {
    text: bestText,
    confidence: bestConf,
    bounds: bestTightBounds,
    ...typo,
  };
}
