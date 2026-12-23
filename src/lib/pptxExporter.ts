import type { ImageLayer, Project, TextLayer } from '@/types/project';
import { getAssetFromDb } from './db';
import {
  renderAdjustedImageCanvas,
  renderColorZoneCanvas,
} from './imageProcessor';
import { disposeCanvas, loadImageFromBlob } from './memoryGuard';
import { sanitizeFilename } from './exporter';

function stripHash(hex: string, fallback = 'FFFFFF'): string {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9A-Fa-f]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9A-Fa-f]{3}$/.test(clean)) {
    return clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase();
  }
  return fallback;
}

/**
 * Builds a true multi-layered PowerPoint (.pptx) Blob where:
 * - Background & visual cutout objects are crisp transparent PNG layers
 * - Text layers are TRUE NATIVE EDITABLE TEXT BOXES (Thai & English)
 * Canva imports this .pptx into a fully editable multi-layer Canva Design!
 */
export async function buildLayeredPptxBlob(project: Project): Promise<Blob> {
  const PptxGenJSMod = await import('pptxgenjs');
  const PptxGenJS = PptxGenJSMod.default;
  const pptx = new PptxGenJS();

  // Compute proportional slide size in inches (longest edge = 10 inches)
  const maxInches = 10;
  const aspect = project.width / Math.max(1, project.height);
  const slideW = aspect >= 1 ? maxInches : Number((maxInches * aspect).toFixed(3));
  const slideH = aspect >= 1 ? Number((maxInches / aspect).toFixed(3)) : maxInches;

  pptx.defineLayout({ name: 'EASY_EDITS_CUSTOM', width: slideW, height: slideH });
  pptx.layout = 'EASY_EDITS_CUSTOM';
  pptx.title = project.name;
  pptx.author = 'Easy edits Photo';

  const slide = pptx.addSlide();
  slide.background = { color: stripHash(project.backgroundColor, '101218') };

  const pxToInX = slideW / Math.max(1, project.width);
  const pxToInY = slideH / Math.max(1, project.height);
  // 1 inch = 72 pt in PowerPoint
  const pxToPt = pxToInY * 72;

  const sortedLayers = [...project.layers].sort((a, b) => a.zIndex - b.zIndex);

  for (const layer of sortedLayers) {
    if (!layer.visible) continue;

    if (layer.type === 'background' || layer.type === 'image') {
      const imgLayer = layer as ImageLayer;
      const asset = await getAssetFromDb(imgLayer.assetId);
      if (!asset) continue;

      const img = await loadImageFromBlob(asset.blob);
      const processed = renderAdjustedImageCanvas(
        img,
        imgLayer.adjustments,
        project.globalMood,
        2048
      );

      // Apply layer opacity directly onto PNG alpha so Canva renders matching translucency
      let dataUrl: string;
      if (imgLayer.opacity < 0.99) {
        const opCanvas = document.createElement('canvas');
        opCanvas.width = processed.width;
        opCanvas.height = processed.height;
        const oCtx = opCanvas.getContext('2d');
        if (oCtx) {
          oCtx.globalAlpha = imgLayer.opacity;
          oCtx.drawImage(processed, 0, 0);
        }
        dataUrl = opCanvas.toDataURL('image/png');
        disposeCanvas(opCanvas);
      } else {
        dataUrl = processed.toDataURL('image/png');
      }
      disposeCanvas(processed);

      const drawW = Math.max(8, imgLayer.width * Math.abs(imgLayer.scaleX || 1));
      const drawH = Math.max(8, imgLayer.height * Math.abs(imgLayer.scaleY || 1));

      slide.addImage({
        data: dataUrl,
        x: imgLayer.x * pxToInX,
        y: imgLayer.y * pxToInY,
        w: drawW * pxToInX,
        h: drawH * pxToInY,
        rotate: imgLayer.rotation || 0,
        flipH: (imgLayer.scaleX || 1) < 0,
        flipV: (imgLayer.scaleY || 1) < 0,
      });
    } else if (layer.type === 'color-zone') {
      if (layer.opacity <= 0.02 || layer.points.filter((p) => p.enabled).length === 0) continue;
      const zoneCanvas = renderColorZoneCanvas(
        Math.min(1200, layer.width),
        Math.min(1200, layer.height),
        layer.points
      );
      const opCanvas = document.createElement('canvas');
      opCanvas.width = zoneCanvas.width;
      opCanvas.height = zoneCanvas.height;
      const oCtx = opCanvas.getContext('2d');
      if (oCtx) {
        oCtx.globalAlpha = Math.min(0.65, layer.opacity * 0.7);
        oCtx.drawImage(zoneCanvas, 0, 0);
      }
      const dataUrl = opCanvas.toDataURL('image/png');
      disposeCanvas(zoneCanvas);
      disposeCanvas(opCanvas);

      slide.addImage({
        data: dataUrl,
        x: layer.x * pxToInX,
        y: layer.y * pxToInY,
        w: layer.width * pxToInX,
        h: layer.height * pxToInY,
      });
    } else if (layer.type === 'text') {
      const tl = layer as TextLayer;
      const boxW = Math.max(40, tl.width * Math.abs(tl.scaleX || 1));
      const boxH = Math.max(24, tl.height * Math.abs(tl.scaleY || 1));
      const xIn = tl.x * pxToInX;
      const yIn = tl.y * pxToInY;
      const wIn = boxW * pxToInX;
      const hIn = boxH * pxToInY;

      // Optional capsule/badge background shape behind native text
      if (tl.badgeEnabled) {
        const transparency = Math.round((1 - tl.badgeOpacity) * 100);
        const cornerRatio = Math.min(0.5, tl.badgeRadius / Math.max(1, Math.min(boxW, boxH)));
        slide.addShape(pptx.ShapeType.roundRect, {
          x: xIn,
          y: yIn,
          w: wIn,
          h: hIn,
          rectRadius: cornerRatio,
          fill: {
            color: stripHash(tl.badgeColor, 'F59E0B'),
            transparency,
          },
          line: { type: 'none' },
          rotate: tl.rotation || 0,
        });
      }

      const fontSizePt = Math.max(8, Math.min(144, Number((tl.fontSize * pxToPt).toFixed(1))));
      const isBold = Number(tl.fontWeight) >= 600;
      const padXIn = tl.badgeEnabled ? tl.badgePaddingX * pxToInX : 0.04;
      const padYIn = tl.badgeEnabled ? tl.badgePaddingY * pxToInY : 0.02;

      slide.addText(tl.text, {
        x: xIn + padXIn * 0.5,
        y: yIn + padYIn * 0.4,
        w: Math.max(0.5, wIn - padXIn),
        h: Math.max(0.3, hIn - padYIn * 0.5),
        fontFace: tl.fontFamily || 'Prompt',
        fontSize: fontSizePt,
        bold: isBold,
        italic: tl.fontStyle === 'italic',
        color: stripHash(tl.fill, 'FFFFFF'),
        align: tl.align,
        valign: tl.badgeEnabled ? 'middle' : 'top',
        charSpacing: tl.letterSpacing ? Number((tl.letterSpacing * pxToPt).toFixed(1)) : 0,
        lineSpacingMultiple: Math.max(1.15, Math.min(2.2, tl.lineHeight || 1.4)),
        rotate: tl.rotation || 0,
        margin: 0,
        wrap: true,
        transparency: Math.round((1 - tl.opacity) * 100),
      });
    }
  }

  const out = await pptx.write({ outputType: 'blob' });
  return out as Blob;
}

export async function downloadProjectAsCanvaPptx(
  project: Project,
  filename?: string
): Promise<void> {
  const blob = await buildLayeredPptxBlob(project);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(filename || project.name)}.pptx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
