'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Image as KonvaImage, Rect, Text as KonvaText } from 'react-konva';
import type Konva from 'konva';
import type {
  ColorZoneLayer,
  ImageAdjustments,
  ImageLayer,
  Layer,
  TextLayer,
} from '@/types/project';
import {
  getCachedAssetImageSync,
  loadCachedAssetImage,
  useStudioStore,
} from '@/store/useStudioStore';
import {
  hexToRgb,
  renderAdjustedImageCanvas,
  renderColorZoneCanvas,
} from '@/lib/imageProcessor';
import { disposeCanvas } from '@/lib/memoryGuard';
import { resolveCanvasFontFamily } from '@/lib/fonts';

interface LayerNodeProps {
  layer: Layer;
  globalMood: ImageAdjustments;
  isSelected: boolean;
  interactive: boolean;
  onSelect: (id: string) => void;
  onDragMoveNode: (layer: Layer, node: Konva.Node) => void;
  onDragEndNode: (layer: Layer, node: Konva.Node) => void;
  onTransformEndNode: (layer: Layer, node: Konva.Node) => void;
  onDoubleActivateText: (layerId: string) => void;
  onDoubleActivateImage?: (layerId: string, canvasX: number, canvasY: number) => void;
  registerNodeRef: (layerId: string, node: Konva.Node | null) => void;
}

const PREVIEW_MAX_EDGE = 1400;

export const LayerNode = React.memo(function LayerNode({
  layer,
  globalMood,
  interactive,
  onSelect,
  onDragMoveNode,
  onDragEndNode,
  onTransformEndNode,
  onDoubleActivateText,
  onDoubleActivateImage,
  registerNodeRef,
}: LayerNodeProps) {
  const assetVersion = useStudioStore((s) => s.assetVersion);

  if (!layer.visible) return null;

  if (layer.type === 'background' || layer.type === 'image') {
    return (
      <ImageLayerNode
        layer={layer}
        globalMood={globalMood}
        assetVersion={assetVersion}
        interactive={interactive}
        onSelect={onSelect}
        onDragMoveNode={onDragMoveNode}
        onDragEndNode={onDragEndNode}
        onTransformEndNode={onTransformEndNode}
        onDoubleActivateImage={onDoubleActivateImage}
        registerNodeRef={registerNodeRef}
      />
    );
  }

  if (layer.type === 'color-zone') {
    return (
      <ColorZoneLayerNode
        layer={layer}
        interactive={interactive}
        onSelect={onSelect}
        registerNodeRef={registerNodeRef}
      />
    );
  }

  if (layer.type !== 'text') return null;

  return (
    <TextLayerNode
      layer={layer}
      interactive={interactive}
      onSelect={onSelect}
      onDragMoveNode={onDragMoveNode}
      onDragEndNode={onDragEndNode}
      onTransformEndNode={onTransformEndNode}
      onDoubleActivateText={onDoubleActivateText}
      registerNodeRef={registerNodeRef}
    />
  );
});

function ImageLayerNode({
  layer,
  globalMood,
  assetVersion,
  interactive,
  onSelect,
  onDragMoveNode,
  onDragEndNode,
  onTransformEndNode,
  onDoubleActivateImage,
  registerNodeRef,
}: {
  layer: ImageLayer;
  globalMood: ImageAdjustments;
  assetVersion: number;
  interactive: boolean;
  onSelect: (id: string) => void;
  onDragMoveNode: (layer: Layer, node: Konva.Node) => void;
  onDragEndNode: (layer: Layer, node: Konva.Node) => void;
  onTransformEndNode: (layer: Layer, node: Konva.Node) => void;
  onDoubleActivateImage?: (layerId: string, canvasX: number, canvasY: number) => void;
  registerNodeRef: (layerId: string, node: Konva.Node | null) => void;
}) {
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(() =>
    getCachedAssetImageSync(layer.assetId)
  );

  useEffect(() => {
    let active = true;
    const cached = getCachedAssetImageSync(layer.assetId);
    if (cached) {
      setSourceImg(cached);
      return;
    }
    void loadCachedAssetImage(layer.assetId).then((img) => {
      if (active) setSourceImg(img);
    });
    return () => {
      active = false;
    };
  }, [layer.assetId, assetVersion]);

  const prevCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const processedCanvas = useMemo(() => {
    if (!sourceImg) return null;
    const next = renderAdjustedImageCanvas(
      sourceImg,
      layer.adjustments,
      globalMood,
      PREVIEW_MAX_EDGE
    );
    return next;
  }, [sourceImg, layer.adjustments, globalMood]);

  useEffect(() => {
    const prev = prevCanvasRef.current;
    if (prev && prev !== processedCanvas) {
      disposeCanvas(prev);
    }
    prevCanvasRef.current = processedCanvas;
  }, [processedCanvas]);

  useEffect(() => {
    return () => {
      disposeCanvas(prevCanvasRef.current);
      prevCanvasRef.current = null;
    };
  }, []);

  if (!processedCanvas) return null;

  const canDrag = interactive && !layer.locked;

  return (
    <KonvaImage
      ref={(node) => registerNodeRef(layer.id, node)}
      image={processedCanvas}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={layer.height}
      rotation={layer.rotation}
      scaleX={layer.scaleX}
      scaleY={layer.scaleY}
      opacity={layer.opacity}
      globalCompositeOperation={layer.blendMode}
      draggable={canDrag}
      listening={interactive}
      onClick={(e) => {
        if (!interactive) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onTap={(e) => {
        if (!interactive) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onDblClick={(e) => {
        if (!interactive || !onDoubleActivateImage) return;
        e.cancelBubble = true;
        const stage = e.target.getStage();
        const ptr = stage?.getPointerPosition();
        if (stage && ptr) {
          const cx = (ptr.x - stage.x()) / stage.scaleX();
          const cy = (ptr.y - stage.y()) / stage.scaleY();
          onDoubleActivateImage(layer.id, cx, cy);
        }
      }}
      onDblTap={(e) => {
        if (!interactive || !onDoubleActivateImage) return;
        e.cancelBubble = true;
        const stage = e.target.getStage();
        const ptr = stage?.getPointerPosition();
        if (stage && ptr) {
          const cx = (ptr.x - stage.x()) / stage.scaleX();
          const cy = (ptr.y - stage.y()) / stage.scaleY();
          onDoubleActivateImage(layer.id, cx, cy);
        }
      }}
      onDragMove={(e) => onDragMoveNode(layer, e.target)}
      onDragEnd={(e) => onDragEndNode(layer, e.target)}
      onTransformEnd={(e) => onTransformEndNode(layer, e.target)}
    />
  );
}

function ColorZoneLayerNode({
  layer,
  interactive,
  onSelect,
  registerNodeRef,
}: {
  layer: ColorZoneLayer;
  interactive: boolean;
  onSelect: (id: string) => void;
  registerNodeRef: (layerId: string, node: Konva.Node | null) => void;
}) {
  const prevCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const zoneCanvas = useMemo(() => {
    // Render gradient buffer at 50% scale max 900px for smooth 60fps corner drag
    const scale = Math.min(1, 900 / Math.max(layer.width, layer.height, 1));
    const w = Math.max(64, Math.round(layer.width * scale));
    const h = Math.max(64, Math.round(layer.height * scale));
    return renderColorZoneCanvas(w, h, layer.points);
  }, [layer.width, layer.height, layer.points]);

  useEffect(() => {
    const prev = prevCanvasRef.current;
    if (prev && prev !== zoneCanvas) {
      disposeCanvas(prev);
    }
    prevCanvasRef.current = zoneCanvas;
  }, [zoneCanvas]);

  useEffect(() => {
    return () => {
      disposeCanvas(prevCanvasRef.current);
      prevCanvasRef.current = null;
    };
  }, []);

  return (
    <KonvaImage
      ref={(node) => registerNodeRef(layer.id, node)}
      image={zoneCanvas}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={layer.height}
      rotation={layer.rotation}
      scaleX={layer.scaleX}
      scaleY={layer.scaleY}
      opacity={layer.opacity}
      globalCompositeOperation={layer.blendMode}
      listening={false}
      onClick={() => interactive && onSelect(layer.id)}
    />
  );
}

function TextLayerNode({
  layer,
  interactive,
  onSelect,
  onDragMoveNode,
  onDragEndNode,
  onTransformEndNode,
  onDoubleActivateText,
  registerNodeRef,
}: {
  layer: TextLayer;
  interactive: boolean;
  onSelect: (id: string) => void;
  onDragMoveNode: (layer: Layer, node: Konva.Node) => void;
  onDragEndNode: (layer: Layer, node: Konva.Node) => void;
  onTransformEndNode: (layer: Layer, node: Konva.Node) => void;
  onDoubleActivateText: (layerId: string) => void;
  onDoubleActivateImage?: (layerId: string, canvasX: number, canvasY: number) => void;
  registerNodeRef: (layerId: string, node: Konva.Node | null) => void;
}) {
  const textRef = useRef<Konva.Text>(null);
  const [measuredHeight, setMeasuredHeight] = useState(layer.height);

  const resolvedFont = resolveCanvasFontFamily(layer.fontFamily);
  // Thai vowel & tone mark safeguard: extra vertical padding so upper/lower vowels never clip
  const thaiSafePadY = Math.round(layer.fontSize * 0.34);
  const padX = layer.badgeEnabled ? layer.badgePaddingX : 0;
  const padY = layer.badgeEnabled ? layer.badgePaddingY : 0;
  const safeLineHeight = Math.max(1.4, layer.lineHeight || 1.5);

  useEffect(() => {
    const node = textRef.current;
    if (!node) return;
    const h = Math.ceil(node.height());
    if (h > 0) {
      setMeasuredHeight(Math.max(layer.height, h + padY * 2));
    }
  }, [
    layer.text,
    layer.fontSize,
    layer.fontFamily,
    layer.fontWeight,
    layer.width,
    layer.lineHeight,
    layer.letterSpacing,
    layer.height,
    padY,
  ]);

  const badgeFill = useMemo(() => {
    const rgb = hexToRgb(layer.badgeColor);
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${layer.badgeOpacity})`;
  }, [layer.badgeColor, layer.badgeOpacity]);

  const boxHeight = Math.max(layer.height, measuredHeight);
  const canDrag = interactive && !layer.locked;

  return (
    <Group
      ref={(node) => registerNodeRef(layer.id, node)}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={boxHeight}
      rotation={layer.rotation}
      scaleX={layer.scaleX}
      scaleY={layer.scaleY}
      opacity={layer.opacity}
      draggable={canDrag}
      listening={interactive}
      onClick={(e) => {
        if (!interactive) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onTap={(e) => {
        if (!interactive) return;
        e.cancelBubble = true;
        onSelect(layer.id);
      }}
      onDblClick={(e) => {
        if (!interactive || layer.locked) return;
        e.cancelBubble = true;
        onDoubleActivateText(layer.id);
      }}
      onDblTap={(e) => {
        if (!interactive || layer.locked) return;
        e.cancelBubble = true;
        onDoubleActivateText(layer.id);
      }}
      onDragMove={(e) => onDragMoveNode(layer, e.target)}
      onDragEnd={(e) => onDragEndNode(layer, e.target)}
      onTransformEnd={(e) => onTransformEndNode(layer, e.target)}
    >
      {layer.badgeEnabled && (
        <Rect
          x={0}
          y={0}
          width={layer.width}
          height={boxHeight}
          fill={badgeFill}
          cornerRadius={Math.min(layer.badgeRadius, boxHeight / 2, layer.width / 2)}
        />
      )}
      <KonvaText
        ref={textRef}
        x={padX}
        y={padY}
        width={Math.max(40, layer.width - padX * 2)}
        padding={thaiSafePadY * 0.45}
        text={layer.text}
        fontFamily={resolvedFont}
        fontSize={layer.fontSize}
        fontStyle={`${layer.fontStyle === 'italic' ? 'italic ' : ''}${layer.fontWeight}`}
        fill={layer.fill}
        align={layer.align}
        letterSpacing={layer.letterSpacing}
        lineHeight={safeLineHeight}
        stroke={layer.strokeWidth > 0 ? layer.strokeColor : undefined}
        strokeWidth={layer.strokeWidth > 0 ? layer.strokeWidth : 0}
        fillAfterStrokeEnabled={true}
        shadowEnabled={layer.shadowEnabled}
        shadowColor={layer.shadowColor}
        shadowBlur={layer.shadowBlur}
        shadowOffsetX={layer.shadowOffsetX}
        shadowOffsetY={layer.shadowOffsetY}
        wrap="word"
      />
    </Group>
  );
}
