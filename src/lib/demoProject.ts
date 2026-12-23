import type {
  AssetRecord,
  ColorZoneLayer,
  ImageLayer,
  Project,
  TextLayer,
} from '@/types/project';
import { createDefaultAdjustments } from '@/types/project';
import { generateId, saveAssetToDb, saveProjectToDb } from './db';
import { canvasToBlob, createThumbnailFromCanvas, disposeCanvas } from './memoryGuard';
import type { TranslationDictionary } from '@/i18n/th';

function renderDemoBackgroundCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  // Rich editorial coffee-studio gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, width * 0.9, height);
  bg.addColorStop(0, '#241812');
  bg.addColorStop(0.45, '#191311');
  bg.addColorStop(1, '#0F1117');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Soft studio bokeh orbs
  const orbs = [
    { x: width * 0.18, y: height * 0.16, r: 340, color: 'rgba(245, 158, 11, 0.22)' },
    { x: width * 0.85, y: height * 0.28, r: 280, color: 'rgba(217, 119, 6, 0.16)' },
    { x: width * 0.78, y: height * 0.82, r: 360, color: 'rgba(56, 189, 248, 0.12)' },
    { x: width * 0.24, y: height * 0.72, r: 220, color: 'rgba(251, 191, 36, 0.10)' },
  ];
  for (const orb of orbs) {
    const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
    g.addColorStop(0, orb.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle architectural grid arcs
  ctx.strokeStyle = 'rgba(255, 236, 209, 0.06)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.54, 420, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.54, 320, 0, Math.PI * 2);
  ctx.stroke();

  // Warm wooden tabletop plane at bottom
  const tableTopY = height * 0.77;
  const tableGrad = ctx.createLinearGradient(0, tableTopY, 0, height);
  tableGrad.addColorStop(0, '#342218');
  tableGrad.addColorStop(0.25, '#261810');
  tableGrad.addColorStop(1, '#140C08');
  ctx.fillStyle = tableGrad;
  ctx.fillRect(0, tableTopY, width, height - tableTopY);

  // Subtle rim highlight along table horizon
  const rimGrad = ctx.createLinearGradient(0, tableTopY, width, tableTopY);
  rimGrad.addColorStop(0, 'rgba(251, 191, 36, 0.05)');
  rimGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.32)');
  rimGrad.addColorStop(1, 'rgba(251, 191, 36, 0.05)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, tableTopY, width, 3);

  // Fine wood grain lines
  ctx.strokeStyle = 'rgba(255, 224, 185, 0.035)';
  ctx.lineWidth = 1.5;
  for (let y = tableTopY + 18; y < height; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(width * 0.3, y - 5, width * 0.7, y + 6, width, y - 2);
    ctx.stroke();
  }

  return c;
}

function renderDemoCoffeeCupCanvas(): HTMLCanvasElement {
  const w = 520;
  const h = 680;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Soft grounded contact shadow
  const shadow = ctx.createRadialGradient(w * 0.5, h * 0.89, 20, w * 0.5, h * 0.89, 175);
  shadow.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  shadow.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.89, 170, 38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Straw
  ctx.save();
  ctx.translate(w * 0.58, h * 0.06);
  ctx.rotate(0.18);
  const strawGrad = ctx.createLinearGradient(-10, 0, 10, 0);
  strawGrad.addColorStop(0, '#B45309');
  strawGrad.addColorStop(0.45, '#FCD34D');
  strawGrad.addColorStop(1, '#92400E');
  ctx.fillStyle = strawGrad;
  ctx.beginPath();
  ctx.roundRect(-10, 0, 20, 260, 8);
  ctx.fill();
  ctx.restore();

  // Outer cup silhouette
  const topLeftX = 118;
  const topRightX = 402;
  const botLeftX = 160;
  const botRightX = 360;
  const topY = 205;
  const botY = 602;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topLeftX, topY);
  ctx.lineTo(topRightX, topY);
  ctx.lineTo(botRightX, botY);
  ctx.quadraticCurveTo(w * 0.5, botY + 26, botLeftX, botY);
  ctx.closePath();
  ctx.clip();

  // Milk & espresso layered liquid
  const liq = ctx.createLinearGradient(0, topY, 0, botY);
  liq.addColorStop(0, '#3D1E0E');
  liq.addColorStop(0.26, '#7C3F1D');
  liq.addColorStop(0.55, '#C88D55');
  liq.addColorStop(0.82, '#EED6B8');
  liq.addColorStop(1, '#DFBE95');
  ctx.fillStyle = liq;
  ctx.fillRect(100, topY, 320, botY - topY + 30);

  // Espresso marble swirls
  ctx.fillStyle = 'rgba(72, 34, 15, 0.52)';
  ctx.beginPath();
  ctx.moveTo(110, 315);
  ctx.bezierCurveTo(200, 360, 250, 270, 395, 345);
  ctx.lineTo(395, 435);
  ctx.bezierCurveTo(280, 385, 225, 465, 110, 415);
  ctx.closePath();
  ctx.fill();

  // Translucent ice cubes inside cup
  const cubes = [
    { x: 175, y: 245, s: 66, r: 0.22 },
    { x: 265, y: 235, s: 72, r: -0.18 },
    { x: 222, y: 315, s: 64, r: 0.12 },
    { x: 300, y: 310, s: 58, r: -0.25 },
  ];
  for (const cube of cubes) {
    ctx.save();
    ctx.translate(cube.x + cube.s / 2, cube.y + cube.s / 2);
    ctx.rotate(cube.r);
    const cg = ctx.createLinearGradient(-cube.s / 2, -cube.s / 2, cube.s / 2, cube.s / 2);
    cg.addColorStop(0, 'rgba(255, 250, 240, 0.48)');
    cg.addColorStop(1, 'rgba(255, 232, 200, 0.12)');
    ctx.fillStyle = cg;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-cube.s / 2, -cube.s / 2, cube.s, cube.s, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Glossy glass vertical reflections
  const sheen = ctx.createLinearGradient(topLeftX, 0, topRightX, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(0.14, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.84, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.26)');
  ctx.fillStyle = sheen;
  ctx.fillRect(100, topY, 320, botY - topY + 30);

  // Subtle cream foam collar at top
  ctx.fillStyle = 'rgba(255, 245, 230, 0.25)';
  ctx.fillRect(100, topY, 320, 24);
  ctx.restore();

  // Glass outline stroke
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(topLeftX, topY);
  ctx.lineTo(topRightX, topY);
  ctx.lineTo(botRightX, botY);
  ctx.quadraticCurveTo(w * 0.5, botY + 26, botLeftX, botY);
  ctx.closePath();
  ctx.stroke();

  // Dome lid
  const lidGrad = ctx.createRadialGradient(w * 0.42, 145, 18, w * 0.5, 195, 165);
  lidGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  lidGrad.addColorStop(0.65, 'rgba(255, 244, 228, 0.14)');
  lidGrad.addColorStop(1, 'rgba(255, 244, 228, 0.05)');
  ctx.fillStyle = lidGrad;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w * 0.5, topY - 4, 144, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lid rim band
  ctx.fillStyle = 'rgba(255, 250, 242, 0.82)';
  ctx.beginPath();
  ctx.roundRect(topLeftX - 10, topY - 11, topRightX - topLeftX + 20, 18, 9);
  ctx.fill();

  // Minimal cup label medallion
  ctx.fillStyle = 'rgba(20, 14, 10, 0.78)';
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(w * 0.5, 428, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Coffee bean icon inside cup medallion
  ctx.fillStyle = '#F59E0B';
  ctx.save();
  ctx.translate(w * 0.5, 428);
  ctx.rotate(-0.45);
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#140E0A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -21);
  ctx.bezierCurveTo(-6, -7, 6, 7, 0, 21);
  ctx.stroke();
  ctx.restore();

  return c;
}

function renderDemoEmblemCanvas(): HTMLCanvasElement {
  const size = 240;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Outer emerald-gold roast seal (great for testing Selective Color Swap!)
  const ringGrad = ctx.createLinearGradient(20, 20, size - 20, size - 20);
  ringGrad.addColorStop(0, '#F59E0B');
  ringGrad.addColorStop(1, '#D97706');

  ctx.fillStyle = 'rgba(20, 18, 16, 0.88)';
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dashed inner circle
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, 80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center stylized leaf/bean accent in teal-emerald (vivid contrasting color for selective color swap)
  ctx.fillStyle = '#10B981';
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFBEB';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.4);
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#065F46';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.bezierCurveTo(-7, -8, 7, 8, 0, 22);
  ctx.stroke();
  ctx.restore();

  return c;
}

export async function createDemoProjectInDb(t: TranslationDictionary): Promise<Project> {
  const width = 1080;
  const height = 1350;
  const projectId = generateId('proj');
  const now = Date.now();

  const bgCanvas = renderDemoBackgroundCanvas(width, height);
  const cupCanvas = renderDemoCoffeeCupCanvas();
  const emblemCanvas = renderDemoEmblemCanvas();

  const bgBlob = await canvasToBlob(bgCanvas, 'image/png', 0.96);
  const cupBlob = await canvasToBlob(cupCanvas, 'image/png', 1);
  const emblemBlob = await canvasToBlob(emblemCanvas, 'image/png', 1);

  const bgAssetId = generateId('asset');
  const cupAssetId = generateId('asset');
  const emblemAssetId = generateId('asset');

  const assets: AssetRecord[] = [
    { id: bgAssetId, projectId, mimeType: 'image/png', width, height, blob: bgBlob, createdAt: now },
    { id: cupAssetId, projectId, mimeType: 'image/png', width: cupCanvas.width, height: cupCanvas.height, blob: cupBlob, createdAt: now },
    { id: emblemAssetId, projectId, mimeType: 'image/png', width: emblemCanvas.width, height: emblemCanvas.height, blob: emblemBlob, createdAt: now },
  ];

  await Promise.all(assets.map((a) => saveAssetToDb(a)));

  // Compose quick thumbnail preview
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = width;
  previewCanvas.height = height;
  const pCtx = previewCanvas.getContext('2d')!;
  pCtx.drawImage(bgCanvas, 0, 0);
  pCtx.drawImage(cupCanvas, 510, 495, 490, 640);
  pCtx.drawImage(emblemCanvas, 775, 375, 195, 195);
  const thumbnailDataUrl = await createThumbnailFromCanvas(previewCanvas, 420);

  disposeCanvas(bgCanvas);
  disposeCanvas(cupCanvas);
  disposeCanvas(emblemCanvas);
  disposeCanvas(previewCanvas);

  const bgLayer: ImageLayer = {
    id: generateId('layer'),
    name: t.demo.bgName,
    type: 'background',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over',
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 0,
    assetId: bgAssetId,
    naturalWidth: width,
    naturalHeight: height,
    adjustments: createDefaultAdjustments(),
  };

  const zoneLayer: ColorZoneLayer = {
    id: generateId('layer'),
    name: t.demo.colorZoneName,
    type: 'color-zone',
    visible: true,
    locked: false,
    opacity: 0.78,
    blendMode: 'soft-light',
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 1,
    points: [
      {
        id: generateId('zone'),
        label: t.zones.positions['top-left'],
        presetPosition: 'top-left',
        nx: 0.12,
        ny: 0.14,
        radius: 0.75,
        color: '#F59E0B',
        intensity: 0.62,
        temperature: 32,
        enabled: true,
      },
      {
        id: generateId('zone'),
        label: t.zones.positions['bottom-right'],
        presetPosition: 'bottom-right',
        nx: 0.88,
        ny: 0.88,
        radius: 0.72,
        color: '#0EA5E9',
        intensity: 0.45,
        temperature: -28,
        enabled: true,
      },
    ],
  };

  const cupLayer: ImageLayer = {
    id: generateId('layer'),
    name: t.demo.productName,
    type: 'image',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over',
    x: 510,
    y: 495,
    width: 490,
    height: 640,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 2,
    assetId: cupAssetId,
    naturalWidth: 520,
    naturalHeight: 680,
    adjustments: createDefaultAdjustments(),
  };

  const emblemLayer: ImageLayer = {
    id: generateId('layer'),
    name: t.demo.badgeGraphicName,
    type: 'image',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over',
    x: 785,
    y: 380,
    width: 190,
    height: 190,
    rotation: -8,
    scaleX: 1,
    scaleY: 1,
    zIndex: 3,
    assetId: emblemAssetId,
    naturalWidth: 240,
    naturalHeight: 240,
    adjustments: createDefaultAdjustments(),
  };

  const englishTag: TextLayer = {
    id: generateId('layer'),
    name: t.demo.englishTagName,
    type: 'text',
    visible: true,
    locked: false,
    opacity: 0.92,
    blendMode: 'source-over',
    x: 84,
    y: 96,
    width: 680,
    height: 64,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 4,
    text: t.demo.englishTagText,
    fontFamily: 'Montserrat',
    fontSize: 24,
    fontWeight: '700',
    fontStyle: 'normal',
    fill: '#FCD34D',
    align: 'left',
    letterSpacing: 3,
    lineHeight: 1.45,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowEnabled: false,
    shadowColor: '#000000',
    shadowBlur: 8,
    shadowOffsetX: 0,
    shadowOffsetY: 3,
    badgeEnabled: false,
    badgeColor: '#1E293B',
    badgeOpacity: 0.85,
    badgePaddingX: 20,
    badgePaddingY: 10,
    badgeRadius: 999,
  };

  const headline: TextLayer = {
    id: generateId('layer'),
    name: t.demo.headlineName,
    type: 'text',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over',
    x: 84,
    y: 168,
    width: 900,
    height: 165,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 5,
    text: t.demo.headlineText,
    fontFamily: 'Prompt',
    fontSize: 78,
    fontWeight: '700',
    fontStyle: 'normal',
    fill: '#FFFBF2',
    align: 'left',
    letterSpacing: 0,
    lineHeight: 1.5,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowEnabled: true,
    shadowColor: 'rgba(0,0,0,0.55)',
    shadowBlur: 18,
    shadowOffsetX: 0,
    shadowOffsetY: 6,
    badgeEnabled: false,
    badgeColor: '#F59E0B',
    badgeOpacity: 0.9,
    badgePaddingX: 24,
    badgePaddingY: 12,
    badgeRadius: 20,
  };

  const subhead: TextLayer = {
    id: generateId('layer'),
    name: t.demo.subheadName,
    type: 'text',
    visible: true,
    locked: false,
    opacity: 0.94,
    blendMode: 'source-over',
    x: 84,
    y: 325,
    width: 650,
    height: 120,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 6,
    text: t.demo.subheadText,
    fontFamily: 'IBM Plex Sans Thai',
    fontSize: 38,
    fontWeight: '500',
    fontStyle: 'normal',
    fill: '#E7D8C9',
    align: 'left',
    letterSpacing: 0,
    lineHeight: 1.55,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowEnabled: true,
    shadowColor: 'rgba(0,0,0,0.45)',
    shadowBlur: 10,
    shadowOffsetX: 0,
    shadowOffsetY: 3,
    badgeEnabled: false,
    badgeColor: '#0F172A',
    badgeOpacity: 0.8,
    badgePaddingX: 20,
    badgePaddingY: 10,
    badgeRadius: 16,
  };

  const priceBadge: TextLayer = {
    id: generateId('layer'),
    name: t.demo.priceBadgeName,
    type: 'text',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over',
    x: 84,
    y: 1170,
    width: 720,
    height: 92,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 7,
    text: t.demo.priceBadgeText,
    fontFamily: 'Kanit',
    fontSize: 30,
    fontWeight: '600',
    fontStyle: 'normal',
    fill: '#1A120B',
    align: 'center',
    letterSpacing: 0.5,
    lineHeight: 1.5,
    strokeColor: '#000000',
    strokeWidth: 0,
    shadowEnabled: false,
    shadowColor: '#000000',
    shadowBlur: 6,
    shadowOffsetX: 0,
    shadowOffsetY: 2,
    badgeEnabled: true,
    badgeColor: '#F59E0B',
    badgeOpacity: 0.96,
    badgePaddingX: 28,
    badgePaddingY: 14,
    badgeRadius: 999,
  };

  const project: Project = {
    id: projectId,
    name: t.demo.projectName,
    width,
    height,
    backgroundColor: '#121010',
    sourceAssetId: bgAssetId,
    thumbnailDataUrl,
    globalMood: createDefaultAdjustments(),
    layers: [bgLayer, zoneLayer, cupLayer, emblemLayer, englishTag, headline, subhead, priceBadge],
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  };

  await saveProjectToDb(project);
  return project;
}
