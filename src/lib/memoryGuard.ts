import type { ExportScale } from '@/types/export';

const MOBILE_MAX_WORKING_EDGE = 2048;
const DESKTOP_MAX_WORKING_EDGE = 3200;

// iOS Safari & mobile Chrome canvas area safeguard (~16.7M pixels)
const MOBILE_MAX_EXPORT_AREA = 16_777_216;
const DESKTOP_MAX_EXPORT_AREA = 67_108_864;

export function isMobileEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const touchMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const narrowScreen = window.innerWidth < 1024;
  return touchMobile || narrowScreen;
}

export function getMaxWorkingEdge(): number {
  return isMobileEnvironment() ? MOBILE_MAX_WORKING_EDGE : DESKTOP_MAX_WORKING_EDGE;
}

export function getSafeExportScale(
  width: number,
  height: number,
  requestedScale: ExportScale
): {
  effectiveScale: number;
  wasClamped: boolean;
  outputWidth: number;
  outputHeight: number;
} {
  const maxArea = isMobileEnvironment() ? MOBILE_MAX_EXPORT_AREA : DESKTOP_MAX_EXPORT_AREA;
  const baseArea = Math.max(1, width * height);
  const maxScaleByArea = Math.sqrt(maxArea / baseArea);
  const effectiveScale = Math.max(0.5, Math.min(requestedScale, maxScaleByArea));
  const wasClamped = effectiveScale < requestedScale - 0.01;
  return {
    effectiveScale,
    wasClamped,
    outputWidth: Math.round(width * effectiveScale),
    outputHeight: Math.round(height * effectiveScale),
  };
}

export function disposeCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/png',
  quality = 0.95
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode canvas to Blob'));
        }
      },
      mimeType,
      quality
    );
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read blob as data URL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function prepareWorkingImageProxy(file: File | Blob): Promise<{
  blob: Blob;
  width: number;
  height: number;
  mimeType: string;
  thumbnailDataUrl: string;
}> {
  const img = await loadImageFromBlob(file);
  const maxEdge = getMaxWorkingEdge();
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > maxEdge ? maxEdge / longest : 1;

  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = targetWidth;
  workCanvas.height = targetHeight;
  const ctx = workCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D context unavailable');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const mimeType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const proxyBlob = await canvasToBlob(workCanvas, mimeType, 0.96);

  // Thumbnail for project card
  const thumbMax = 420;
  const thumbScale = Math.min(1, thumbMax / Math.max(targetWidth, targetHeight));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(targetWidth * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(targetHeight * thumbScale));
  const tctx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = '';
  if (tctx) {
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(workCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
  }

  disposeCanvas(workCanvas);
  disposeCanvas(thumbCanvas);

  return {
    blob: proxyBlob,
    width: targetWidth,
    height: targetHeight,
    mimeType,
    thumbnailDataUrl,
  };
}

export async function createThumbnailFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  maxEdge = 420
): Promise<string> {
  const scale = Math.min(1, maxEdge / Math.max(sourceCanvas.width, sourceCanvas.height, 1));
  const thumb = document.createElement('canvas');
  thumb.width = Math.max(1, Math.round(sourceCanvas.width * scale));
  thumb.height = Math.max(1, Math.round(sourceCanvas.height * scale));
  const ctx = thumb.getContext('2d');
  if (!ctx) {
    disposeCanvas(thumb);
    return '';
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, thumb.width, thumb.height);
  const url = thumb.toDataURL('image/jpeg', 0.82);
  disposeCanvas(thumb);
  return url;
}
