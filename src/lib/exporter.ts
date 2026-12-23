import { jsPDF } from 'jspdf';
import type {
  AssetRecord,
  ImageLayer,
  Layer,
  Project,
  TextLayer,
} from '@/types/project';
import {
  ProjectBackupSchema,
  type JpegExportOptions,
  type PdfExportOptions,
  type ProjectBackupPayload,
} from '@/types/export';
import {
  generateId,
  getAssetFromDb,
  getProjectAssetsFromDb,
  saveAssetToDb,
  saveProjectToDb,
} from './db';
import { ensureProjectFontsReady, resolveCanvasFontFamily } from './fonts';
import {
  blobToDataUrl,
  canvasToBlob,
  dataUrlToBlob,
  disposeCanvas,
  getSafeExportScale,
  loadImageFromBlob,
} from './memoryGuard';
import {
  hexToRgb,
  renderAdjustedImageCanvas,
  renderColorZoneCanvas,
} from './imageProcessor';

function mapBlendMode(mode: Layer['blendMode']): GlobalCompositeOperation {
  const valid: GlobalCompositeOperation[] = [
    'source-over',
    'multiply',
    'screen',
    'overlay',
    'soft-light',
    'color',
    'luminosity',
    'hue',
  ];
  return valid.includes(mode as GlobalCompositeOperation)
    ? (mode as GlobalCompositeOperation)
    : 'source-over';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  letterSpacing: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  const measureWithSpacing = (str: string) => {
    const base = ctx.measureText(str).width;
    return base + Math.max(0, str.length - 1) * letterSpacing;
  };

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    // Use Intl.Segmenter for proper Thai & English word wrapping when available
    let tokens: string[];
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter('th', { granularity: 'word' });
      tokens = Array.from(seg.segment(para), (s) => s.segment);
    } else {
      tokens = para.split(/(\s+)/);
    }

    let current = '';
    for (const token of tokens) {
      const candidate = current + token;
      if (current && measureWithSpacing(candidate) > maxWidth) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : [''];
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  line: string,
  x: number,
  y: number,
  letterSpacing: number,
  strokeWidth: number
): void {
  if (letterSpacing === 0) {
    if (strokeWidth > 0) ctx.strokeText(line, x, y);
    ctx.fillText(line, x, y);
    return;
  }

  // Use Intl.Segmenter grapheme clusters so Thai vowels & tone marks stay attached to their consonant!
  let clusters: string[];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('th', { granularity: 'grapheme' });
    clusters = Array.from(seg.segment(line), (s) => s.segment);
  } else {
    clusters = Array.from(line);
  }

  const totalWidth =
    clusters.reduce((acc, g) => acc + ctx.measureText(g).width, 0) +
    Math.max(0, clusters.length - 1) * letterSpacing;

  let cursorX = x;
  if (ctx.textAlign === 'center') cursorX = x - totalWidth / 2;
  else if (ctx.textAlign === 'right') cursorX = x - totalWidth;

  const savedAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (const cluster of clusters) {
    if (strokeWidth > 0) ctx.strokeText(cluster, cursorX, y);
    ctx.fillText(cluster, cursorX, y);
    cursorX += ctx.measureText(cluster).width + letterSpacing;
  }
  ctx.textAlign = savedAlign;
}

function drawTextLayerToContext(ctx: CanvasRenderingContext2D, layer: TextLayer): void {
  const safeLineHeight = Math.max(1.4, layer.lineHeight || 1.5);
  const thaiSafePadY = Math.round(layer.fontSize * 0.34);
  const resolvedFont = resolveCanvasFontFamily(layer.fontFamily);

  ctx.save();
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.scale(layer.scaleX || 1, layer.scaleY || 1);
  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = mapBlendMode(layer.blendMode);

  ctx.font = `${layer.fontStyle} ${layer.fontWeight} ${layer.fontSize}px ${resolvedFont}`;
  ctx.textBaseline = 'top';

  const padX = layer.badgeEnabled ? layer.badgePaddingX : 0;
  const padY = layer.badgeEnabled ? layer.badgePaddingY : 0;
  const innerWidth = Math.max(40, layer.width - padX * 2);
  const lines = wrapTextLines(ctx, layer.text, innerWidth, layer.letterSpacing);
  const lineAdvance = layer.fontSize * safeLineHeight;
  const textBlockHeight = lines.length * lineAdvance + thaiSafePadY;

  if (layer.badgeEnabled) {
    const rgb = hexToRgb(layer.badgeColor);
    const boxW = Math.max(layer.width, 60);
    const boxH = Math.max(layer.height, textBlockHeight + padY * 2);
    const radius = Math.min(layer.badgeRadius, boxH / 2, boxW / 2);

    ctx.save();
    ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${layer.badgeOpacity})`;
    ctx.beginPath();
    ctx.roundRect(0, 0, boxW, boxH, radius);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = layer.fill;
  ctx.strokeStyle = layer.strokeColor;
  ctx.lineWidth = layer.strokeWidth * 2;
  ctx.lineJoin = 'round';
  ctx.textAlign = layer.align;

  if (layer.shadowEnabled) {
    ctx.shadowColor = layer.shadowColor;
    ctx.shadowBlur = layer.shadowBlur;
    ctx.shadowOffsetX = layer.shadowOffsetX;
    ctx.shadowOffsetY = layer.shadowOffsetY;
  }

  let anchorX = padX;
  if (layer.align === 'center') anchorX = layer.width / 2;
  else if (layer.align === 'right') anchorX = layer.width - padX;

  const startY = padY + thaiSafePadY * 0.55;
  lines.forEach((line, idx) => {
    const lineY = startY + idx * lineAdvance;
    drawSpacedText(ctx, line, anchorX, lineY, layer.letterSpacing, layer.strokeWidth);
  });

  ctx.restore();
}

export async function renderProjectToOffscreenCanvas(
  project: Project,
  requestedScale: 1 | 2 | 3
): Promise<{
  canvas: HTMLCanvasElement;
  effectiveScale: number;
  wasClamped: boolean;
}> {
  // 1. Pre-Export Integrity Check: guarantee all Thai/Latin & custom fonts are ready
  await ensureProjectFontsReady(project.layers);

  const safe = getSafeExportScale(project.width, project.height, requestedScale);
  const canvas = document.createElement('canvas');
  canvas.width = safe.outputWidth;
  canvas.height = safe.outputHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize export 2D context');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(safe.effectiveScale, safe.effectiveScale);

  // Base canvas fill (important for JPEG which has no alpha channel)
  ctx.fillStyle = project.backgroundColor || '#101218';
  ctx.fillRect(0, 0, project.width, project.height);

  const sortedLayers = [...project.layers].sort((a, b) => a.zIndex - b.zIndex);

  for (const layer of sortedLayers) {
    if (!layer.visible) continue;

    if (layer.type === 'background' || layer.type === 'image') {
      const imgLayer = layer as ImageLayer;
      const asset = await getAssetFromDb(imgLayer.assetId);
      if (!asset) continue;
      const img = await loadImageFromBlob(asset.blob);
      const processed = renderAdjustedImageCanvas(img, imgLayer.adjustments, project.globalMood);

      ctx.save();
      ctx.translate(imgLayer.x, imgLayer.y);
      ctx.rotate((imgLayer.rotation * Math.PI) / 180);
      ctx.scale(imgLayer.scaleX || 1, imgLayer.scaleY || 1);
      ctx.globalAlpha = imgLayer.opacity;
      ctx.globalCompositeOperation = mapBlendMode(imgLayer.blendMode);
      ctx.drawImage(processed, 0, 0, imgLayer.width, imgLayer.height);
      ctx.restore();

      disposeCanvas(processed);
    } else if (layer.type === 'color-zone') {
      const zoneCanvas = renderColorZoneCanvas(layer.width, layer.height, layer.points);
      ctx.save();
      ctx.translate(layer.x, layer.y);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.scale(layer.scaleX || 1, layer.scaleY || 1);
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = mapBlendMode(layer.blendMode);
      ctx.drawImage(zoneCanvas, 0, 0, layer.width, layer.height);
      ctx.restore();
      disposeCanvas(zoneCanvas);
    } else if (layer.type === 'text') {
      drawTextLayerToContext(ctx, layer);
    }
  }

  return {
    canvas,
    effectiveScale: safe.effectiveScale,
    wasClamped: safe.wasClamped,
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function sanitizeFilename(name: string, fallback = 'easy-edits-photo-export'): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export async function exportProjectAsJpeg(
  project: Project,
  options: JpegExportOptions
): Promise<{ width: number; height: number; wasClamped: boolean }> {
  const { canvas, wasClamped } = await renderProjectToOffscreenCanvas(project, options.scale);
  const width = canvas.width;
  const height = canvas.height;
  try {
    const blob = await canvasToBlob(canvas, 'image/jpeg', options.quality);
    const filename = `${sanitizeFilename(options.filename)}.jpg`;
    triggerBlobDownload(blob, filename);
    return { width, height, wasClamped };
  } finally {
    disposeCanvas(canvas);
  }
}

export async function exportProjectAsPdf(
  project: Project,
  options: PdfExportOptions
): Promise<{ width: number; height: number; wasClamped: boolean }> {
  const { canvas, wasClamped } = await renderProjectToOffscreenCanvas(project, options.scale);
  const imgWidthPx = canvas.width;
  const imgHeightPx = canvas.height;

  try {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
    const margin = Math.max(0, options.marginMm);

    let pdf: jsPDF;
    let pageW: number;
    let pageH: number;

    if (options.format === 'fit') {
      // 300 DPI print equivalent in mm: px / 300 * 25.4
      const contentW = (imgWidthPx / 300) * 25.4;
      const contentH = (imgHeightPx / 300) * 25.4;
      pageW = contentW + margin * 2;
      pageH = contentH + margin * 2;
      pdf = new jsPDF({
        orientation: pageW >= pageH ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [pageW, pageH],
        compress: true,
      });
    } else if (options.format === 'a4-portrait') {
      pageW = 210;
      pageH = 297;
      pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    } else if (options.format === 'a4-landscape') {
      pageW = 297;
      pageH = 210;
      pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    } else {
      pageW = 210;
      pageH = 210;
      pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [210, 210], compress: true });
    }

    const availW = Math.max(10, pageW - margin * 2);
    const availH = Math.max(10, pageH - margin * 2);
    const imgRatio = imgWidthPx / imgHeightPx;
    const boxRatio = availW / availH;

    let drawW = availW;
    let drawH = availH;
    if (imgRatio > boxRatio) {
      drawH = availW / imgRatio;
    } else {
      drawW = availH * imgRatio;
    }

    const offsetX = margin + (availW - drawW) / 2;
    const offsetY = margin + (availH - drawH) / 2;

    pdf.addImage(dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
    const filename = `${sanitizeFilename(options.filename)}.pdf`;
    pdf.save(filename);

    return { width: imgWidthPx, height: imgHeightPx, wasClamped };
  } finally {
    disposeCanvas(canvas);
  }
}

export async function exportProjectAsBackup(project: Project, filename?: string): Promise<void> {
  const assets = await getProjectAssetsFromDb(project.id);
  const serializedAssets = await Promise.all(
    assets.map(async (asset) => ({
      id: asset.id,
      mimeType: asset.mimeType,
      width: asset.width,
      height: asset.height,
      dataUrl: await blobToDataUrl(asset.blob),
    }))
  );

  const payload: ProjectBackupPayload = {
    format: 'layermorph-project-backup',
    version: 1,
    exportedAt: Date.now(),
    project,
    assets: serializedAssets,
  };

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const targetName = `${sanitizeFilename(filename || project.name)}.layermorph.json`;
  triggerBlobDownload(jsonBlob, targetName);
}

export async function importProjectFromBackupFile(file: File): Promise<Project> {
  const text = await file.text();
  const parsedJson: unknown = JSON.parse(text);
  const validated = ProjectBackupSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error('INVALID_BACKUP_SCHEMA');
  }

  const data = validated.data;
  const newProjectId = generateId('proj');
  const assetMap = new Map<string, string>();
  const now = Date.now();

  for (const item of data.assets) {
    const newAssetId = generateId('asset');
    assetMap.set(item.id, newAssetId);
    const blob = await dataUrlToBlob(item.dataUrl);
    const record: AssetRecord = {
      id: newAssetId,
      projectId: newProjectId,
      mimeType: item.mimeType,
      width: item.width,
      height: item.height,
      blob,
      createdAt: now,
    };
    await saveAssetToDb(record);
  }

  const rawLayers = data.project.layers as Layer[];
  const migratedLayers: Layer[] = rawLayers.map((layer) => {
    if (layer.type === 'background' || layer.type === 'image') {
      return {
        ...layer,
        assetId: assetMap.get(layer.assetId) ?? layer.assetId,
      };
    }
    return layer;
  });

  const restored: Project = {
    ...(data.project as Project),
    id: newProjectId,
    sourceAssetId: data.project.sourceAssetId
      ? (assetMap.get(data.project.sourceAssetId) ?? data.project.sourceAssetId)
      : undefined,
    layers: migratedLayers,
    createdAt: now,
    updatedAt: now,
  };

  await saveProjectToDb(restored);
  return restored;
}
