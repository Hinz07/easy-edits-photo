import type { Layer } from '@/types/project';

export interface SnapGuideLine {
  orientation: 'vertical' | 'horizontal';
  position: number; // canvas px
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuideLine[];
}

const SNAP_THRESHOLD = 7;

export function computeSnapGuides(params: {
  draggingId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
  otherLayers: Layer[];
  enabled: boolean;
}): SnapResult {
  const { draggingId, x, y, width, height, canvasWidth, canvasHeight, otherLayers, enabled } = params;
  if (!enabled) {
    return { x, y, guides: [] };
  }

  const verticalTargets: number[] = [0, canvasWidth / 2, canvasWidth];
  const horizontalTargets: number[] = [0, canvasHeight / 2, canvasHeight];

  for (const layer of otherLayers) {
    if (layer.id === draggingId || !layer.visible || layer.type === 'color-zone') continue;
    const lw = layer.width * Math.abs(layer.scaleX || 1);
    const lh = layer.height * Math.abs(layer.scaleY || 1);
    verticalTargets.push(layer.x, layer.x + lw / 2, layer.x + lw);
    horizontalTargets.push(layer.y, layer.y + lh / 2, layer.y + lh);
  }

  let bestX = x;
  let bestDx = SNAP_THRESHOLD + 1;
  let snappedV: number | null = null;

  const boxVEdges = [
    { offset: 0, val: x },
    { offset: width / 2, val: x + width / 2 },
    { offset: width, val: x + width },
  ];

  for (const edge of boxVEdges) {
    for (const target of verticalTargets) {
      const diff = Math.abs(edge.val - target);
      if (diff <= SNAP_THRESHOLD && diff < bestDx) {
        bestDx = diff;
        bestX = target - edge.offset;
        snappedV = target;
      }
    }
  }

  let bestY = y;
  let bestDy = SNAP_THRESHOLD + 1;
  let snappedH: number | null = null;

  const boxHEdges = [
    { offset: 0, val: y },
    { offset: height / 2, val: y + height / 2 },
    { offset: height, val: y + height },
  ];

  for (const edge of boxHEdges) {
    for (const target of horizontalTargets) {
      const diff = Math.abs(edge.val - target);
      if (diff <= SNAP_THRESHOLD && diff < bestDy) {
        bestDy = diff;
        bestY = target - edge.offset;
        snappedH = target;
      }
    }
  }

  const guides: SnapGuideLine[] = [];
  if (snappedV !== null) {
    guides.push({ orientation: 'vertical', position: snappedV });
  }
  if (snappedH !== null) {
    guides.push({ orientation: 'horizontal', position: snappedH });
  }

  return { x: bestX, y: bestY, guides };
}
