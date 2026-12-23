'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Group,
  Layer as KonvaLayer,
  Line,
  Rect,
  Stage,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import { Check, Pipette, Scissors, Type, X, Zap } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { LayerNode } from './LayerNode';
import { computeSnapGuides, type SnapGuideLine } from '@/lib/snapGuides';
import { rgbToHex } from '@/lib/imageProcessor';
import type { ColorZoneLayer, ImageLayer, Layer, TextLayer } from '@/types/project';

function getTouchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
}

function getTouchCenter(t1: Touch, t2: Touch): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

export function CanvasStage() {
  const { t } = useTranslation();

  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectedZonePointId = useStudioStore((s) => s.selectedZonePointId);
  const editingTextLayerId = useStudioStore((s) => s.editingTextLayerId);
  const toolMode = useStudioStore((s) => s.toolMode);
  const extractFeather = useStudioStore((s) => s.extractFeather);
  const extractTolerance = useStudioStore((s) => s.extractTolerance);
  const activeSwapIdForEyedropper = useStudioStore((s) => s.activeSwapIdForEyedropper);
  const snapEnabled = useStudioStore((s) => s.settings.snapEnabled);
  const stageScale = useStudioStore((s) => s.stageScale);
  const stagePos = useStudioStore((s) => s.stagePos);
  const fitRequestNonce = useStudioStore((s) => s.fitRequestNonce);

  const selectLayer = useStudioStore((s) => s.selectLayer);
  const selectZonePoint = useStudioStore((s) => s.selectZonePoint);
  const setEditingTextLayerId = useStudioStore((s) => s.setEditingTextLayerId);
  const setToolMode = useStudioStore((s) => s.setToolMode);
  const setStageView = useStudioStore((s) => s.setStageView);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const updateColorZonePoint = useStudioStore((s) => s.updateColorZonePoint);
  const snapshotForHistory = useStudioStore((s) => s.snapshotForHistory);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const deleteLayer = useStudioStore((s) => s.deleteLayer);
  const applyManualRegionExtract = useStudioStore((s) => s.applyManualRegionExtract);
  const applyCoverAndReplaceText = useStudioStore((s) => s.applyCoverAndReplaceText);
  const extractAndEditTextAtCanvasTarget = useStudioStore(
    (s) => s.extractAndEditTextAtCanvasTarget
  );
  const runLocalAutoDecomposeAction = useStudioStore((s) => s.runLocalAutoDecomposeAction);
  const pushToast = useStudioStore((s) => s.pushToast);

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());

  const [viewport, setViewport] = useState({ width: 900, height: 680 });
  const [guides, setGuides] = useState<SnapGuideLine[]>([]);
  const [spacePressed, setSpacePressed] = useState(false);

  // Interactive drawing state for rect / lasso / cover-text
  const [dragRect, setDragRect] = useState<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [isDrawingTool, setIsDrawingTool] = useState(false);

  // Pinch-to-zoom ref state
  const pinchRef = useRef<{
    active: boolean;
    lastDist: number;
    lastCenter: { x: number; y: number };
  }>({ active: false, lastDist: 0, lastCenter: { x: 0, y: 0 } });

  const registerNodeRef = useCallback((layerId: string, node: Konva.Node | null) => {
    if (node) nodeRefs.current.set(layerId, node);
    else nodeRefs.current.delete(layerId);
  }, []);

  // Observe container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit canvas when project changes or Fit button clicked
  useEffect(() => {
    if (!project || viewport.width < 50 || viewport.height < 50) return;
    const padding = viewport.width < 640 ? 28 : 56;
    const availW = Math.max(100, viewport.width - padding * 2);
    const availH = Math.max(100, viewport.height - padding * 2);
    const fitScale = Math.min(availW / project.width, availH / project.height, 1.2);
    const clampedScale = Math.max(0.12, Number(fitScale.toFixed(3)));
    const x = Math.round((viewport.width - project.width * clampedScale) / 2);
    const y = Math.round((viewport.height - project.height * clampedScale) / 2);
    setStageView(clampedScale, { x, y });
  }, [project?.id, project?.width, project?.height, fitRequestNonce, viewport.width, viewport.height, setStageView]);

  // Attach Konva Transformer to currently selected unlocked non-color-zone layer
  const sortedLayers = useMemo(() => {
    if (!project) return [];
    return [...project.layers].sort((a, b) => a.zIndex - b.zIndex);
  }, [project]);

  const selectedLayer = useMemo(
    () => sortedLayers.find((l) => l.id === selectedLayerId) ?? null,
    [sortedLayers, selectedLayerId]
  );

  const editingTextLayer = useMemo(
    () =>
      editingTextLayerId
        ? (sortedLayers.find((l) => l.id === editingTextLayerId && l.type === 'text') as
            | TextLayer
            | undefined) ?? null
        : null,
    [sortedLayers, editingTextLayerId]
  );

  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (
      toolMode !== 'select' ||
      !selectedLayer ||
      selectedLayer.locked ||
      !selectedLayer.visible ||
      selectedLayer.type === 'color-zone'
    ) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const targetNode = nodeRefs.current.get(selectedLayer.id);
    if (targetNode) {
      tr.nodes([targetNode]);
      tr.getLayer()?.batchDraw();
    } else {
      tr.nodes([]);
    }
  }, [selectedLayer, toolMode, sortedLayers]);

  // Keyboard shortcuts (Undo, Redo, Delete, Nudge, Space-to-pan, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (editingTextLayerId) setEditingTextLayerId(null);
        else if (toolMode !== 'select') setToolMode('select');
        return;
      }

      if (isTyping || editingTextLayerId) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayer && !selectedLayer.locked) {
        e.preventDefault();
        deleteLayer(selectedLayer.id);
        return;
      }

      if (
        selectedLayer &&
        !selectedLayer.locked &&
        selectedLayer.type !== 'color-zone' &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateLayer(selectedLayer.id, { x: selectedLayer.x + dx, y: selectedLayer.y + dy }, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    editingTextLayerId,
    toolMode,
    selectedLayer,
    undo,
    redo,
    deleteLayer,
    updateLayer,
    setEditingTextLayerId,
    setToolMode,
  ]);

  const toCanvasCoords = useCallback(
    (pointer: { x: number; y: number }): { x: number; y: number } => ({
      x: (pointer.x - stagePos.x) / stageScale,
      y: (pointer.y - stagePos.y) / stageScale,
    }),
    [stagePos, stageScale]
  );

  const sampleColorAtPointer = useCallback(
    (stagePointer: { x: number; y: number }) => {
      const stage = stageRef.current;
      if (!stage || !project) return;
      const ratio = window.devicePixelRatio || 1;
      const canvas = stage.toCanvas({ pixelRatio: ratio });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round(stagePointer.x * ratio)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round(stagePointer.y * ratio)));
      const data = ctx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(data[0], data[1], data[2]);

      if (toolMode === 'eyedropper-text' && selectedLayer?.type === 'text') {
        updateLayer<TextLayer>(selectedLayer.id, { fill: hex }, true);
        pushToast(`${t.toast.colorPicked}: ${hex}`, 'success');
      } else if (toolMode === 'eyedropper-swap' && selectedLayer) {
        if (selectedLayer.type === 'image' || selectedLayer.type === 'background') {
          const imgLayer = selectedLayer as ImageLayer;
          const swaps = imgLayer.adjustments.selectiveSwaps;
          const updated = activeSwapIdForEyedropper
            ? swaps.map((s) => (s.id === activeSwapIdForEyedropper ? { ...s, targetHex: hex } : s))
            : swaps;
          updateLayer<ImageLayer>(
            imgLayer.id,
            {
              adjustments: {
                ...imgLayer.adjustments,
                selectiveSwaps: updated,
              },
            },
            true
          );
          pushToast(`${t.toast.colorPicked}: ${hex}`, 'success');
        }
      }
      setToolMode('select');
    },
    [
      project,
      toolMode,
      selectedLayer,
      activeSwapIdForEyedropper,
      updateLayer,
      pushToast,
      t.toast.colorPicked,
      setToolMode,
    ]
  );

  // Wheel Zoom
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const zoomFactor = 1.07;
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const nextScale = Math.max(
      0.12,
      Math.min(4, direction > 0 ? stageScale * zoomFactor : stageScale / zoomFactor)
    );
    const mousePointTo = {
      x: (pointer.x - stagePos.x) / stageScale,
      y: (pointer.y - stagePos.y) / stageScale,
    };
    setStageView(nextScale, {
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    });
  };

  // Multi-touch Pinch-to-Zoom & Two-Finger Pan
  const handleTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const touches = e.evt.touches;
    if (touches.length === 2) {
      e.evt.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.container().getBoundingClientRect();
      const dist = getTouchDistance(touches[0], touches[1]);
      const centerRaw = getTouchCenter(touches[0], touches[1]);
      const center = { x: centerRaw.x - rect.left, y: centerRaw.y - rect.top };

      if (!pinchRef.current.active) {
        pinchRef.current = { active: true, lastDist: dist, lastCenter: center };
        return;
      }

      const scaleDelta = dist / Math.max(1, pinchRef.current.lastDist);
      const nextScale = Math.max(0.12, Math.min(4, stageScale * scaleDelta));
      const dx = center.x - pinchRef.current.lastCenter.x;
      const dy = center.y - pinchRef.current.lastCenter.y;

      const pointTo = {
        x: (center.x - stagePos.x) / stageScale,
        y: (center.y - stagePos.y) / stageScale,
      };
      setStageView(nextScale, {
        x: center.x - pointTo.x * nextScale + dx,
        y: center.y - pointTo.y * nextScale + dy,
      });

      pinchRef.current.lastDist = dist;
      pinchRef.current.lastCenter = center;
    } else if (isDrawingTool && touches.length === 1) {
      handleToolPointerMove();
    }
  };

  const handleTouchEnd = () => {
    if (pinchRef.current.active) {
      pinchRef.current.active = false;
    }
    if (isDrawingTool) {
      void handleToolPointerUp();
    }
  };

  const isInteractiveSelection = toolMode === 'select' && !spacePressed;
  const isPanning = toolMode === 'pan' || spacePressed;

  const handleStagePointerDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ('touches' in e.evt && e.evt.touches.length >= 2) return;
    const stage = stageRef.current;
    if (!stage || !project) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    if (toolMode === 'eyedropper-text' || toolMode === 'eyedropper-swap') {
      sampleColorAtPointer(pointer);
      return;
    }

    const pt = toCanvasCoords(pointer);

    if (toolMode === 'extract-magic') {
      void applyManualRegionExtract({
        mode: 'magic',
        startX: pt.x,
        startY: pt.y,
        tolerance: extractTolerance,
        feather: extractFeather,
      });
      return;
    }

    if (toolMode === 'extract-rect' || toolMode === 'cover-text' || toolMode === 'edit-image-text') {
      setIsDrawingTool(true);
      setDragRect({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, width: 0, height: 0 });
      return;
    }

    if (toolMode === 'extract-lasso') {
      setIsDrawingTool(true);
      setLassoPoints([pt]);
      return;
    }

    // Clicked on empty background outside any layer -> deselect
    if (e.target === stage || e.target.name() === 'canvas-backdrop-rect') {
      selectLayer(null);
    }
  };

  const handleToolPointerMove = () => {
    if (!isDrawingTool) return;
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const pt = toCanvasCoords(pointer);

    if (toolMode === 'extract-rect' || toolMode === 'cover-text' || toolMode === 'edit-image-text') {
      setDragRect((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          x: Math.min(prev.startX, pt.x),
          y: Math.min(prev.startY, pt.y),
          width: Math.abs(pt.x - prev.startX),
          height: Math.abs(pt.y - prev.startY),
        };
      });
    } else if (toolMode === 'extract-lasso') {
      setLassoPoints((prev) => {
        const last = prev[prev.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 4) {
          return [...prev, pt];
        }
        return prev;
      });
    }
  };

  const handleToolPointerUp = async () => {
    if (!isDrawingTool) return;
    setIsDrawingTool(false);

    if ((toolMode === 'extract-rect' || toolMode === 'cover-text' || toolMode === 'edit-image-text') && dragRect) {
      const rect = dragRect;
      setDragRect(null);
      if (toolMode === 'edit-image-text') {
        if (rect.width < 12 && rect.height < 12) {
          // Single tap on text inside image -> auto-expand & OCR!
          await extractAndEditTextAtCanvasTarget({
            mode: 'point',
            x: rect.startX,
            y: rect.startY,
          });
        } else {
          // Dragged box over text -> OCR that exact block!
          await extractAndEditTextAtCanvasTarget({
            mode: 'rect',
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          });
        }
      } else if (rect.width >= 10 && rect.height >= 10) {
        if (toolMode === 'extract-rect') {
          await applyManualRegionExtract({
            mode: 'rect',
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            feather: extractFeather,
          });
        } else {
          await applyCoverAndReplaceText({
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          });
        }
      }
    } else if (toolMode === 'extract-lasso' && lassoPoints.length >= 3) {
      const pts = lassoPoints;
      setLassoPoints([]);
      await applyManualRegionExtract({
        mode: 'lasso',
        points: pts,
        feather: extractFeather,
      });
    } else {
      setDragRect(null);
      setLassoPoints([]);
    }
  };

  const handleDragMoveNode = useCallback(
    (layer: Layer, node: Konva.Node) => {
      if (!project || pinchRef.current.active) return;
      const result = computeSnapGuides({
        draggingId: layer.id,
        x: node.x(),
        y: node.y(),
        width: layer.width * Math.abs(layer.scaleX || 1),
        height: layer.height * Math.abs(layer.scaleY || 1),
        canvasWidth: project.width,
        canvasHeight: project.height,
        otherLayers: project.layers,
        enabled: snapEnabled,
      });
      node.position({ x: result.x, y: result.y });
      setGuides(result.guides);
    },
    [project, snapEnabled]
  );

  const handleDragEndNode = useCallback(
    (layer: Layer, node: Konva.Node) => {
      setGuides([]);
      if (pinchRef.current.active) return;
      updateLayer(
        layer.id,
        { x: Math.round(node.x()), y: Math.round(node.y()) },
        true
      );
    },
    [updateLayer]
  );

  const handleTransformEndNode = useCallback(
    (layer: Layer, node: Konva.Node) => {
      const sx = node.scaleX();
      const sy = node.scaleY();
      const signX = sx < 0 ? -1 : 1;
      const signY = sy < 0 ? -1 : 1;
      const nextW = Math.max(20, Math.round(layer.width * Math.abs(sx)));
      const nextH = Math.max(20, Math.round(layer.height * Math.abs(sy)));

      node.scaleX(signX);
      node.scaleY(signY);

      if (layer.type === 'text') {
        const textLayer = layer as TextLayer;
        const nextFontSize = Math.max(
          10,
          Math.min(320, Math.round(textLayer.fontSize * Math.abs(sy)))
        );
        updateLayer<TextLayer>(
          layer.id,
          {
            x: Math.round(node.x()),
            y: Math.round(node.y()),
            width: nextW,
            height: nextH,
            fontSize: nextFontSize,
            rotation: Math.round(node.rotation()),
            scaleX: signX,
            scaleY: signY,
          },
          true
        );
      } else {
        updateLayer(
          layer.id,
          {
            x: Math.round(node.x()),
            y: Math.round(node.y()),
            width: nextW,
            height: nextH,
            rotation: Math.round(node.rotation()),
            scaleX: signX,
            scaleY: signY,
          },
          true
        );
      }
    },
    [updateLayer]
  );

  if (!project) return null;

  const activeColorZone =
    selectedLayer?.type === 'color-zone' && selectedLayer.visible
      ? (selectedLayer as ColorZoneLayer)
      : null;

  const toolBannerText =
    toolMode === 'edit-image-text'
      ? t.ai.editImageTextBanner
      : toolMode === 'extract-rect' || toolMode === 'extract-lasso'
        ? t.ai.extractActiveBanner
        : toolMode === 'extract-magic'
          ? t.ai.extractMagicBanner
          : toolMode === 'cover-text'
            ? t.ai.coverActiveBanner
            : toolMode === 'eyedropper-text'
              ? t.typography.eyedropperActive
              : toolMode === 'eyedropper-swap'
                ? t.color.selectiveSwap.pickingHint
                : null;

  return (
    <div
      ref={containerRef}
      className={`canvas-checkerboard relative h-full w-full overflow-hidden touch-none select-none ${
        isPanning
          ? 'cursor-grab active:cursor-grabbing'
          : toolMode.startsWith('eyedropper') ||
              toolMode.startsWith('extract') ||
              toolMode === 'cover-text' ||
              toolMode === 'edit-image-text'
            ? 'cursor-crosshair'
            : 'cursor-default'
      }`}
    >
      {/* One-Tap Floating Action Pills when a freshly uploaded flat single-layer image is open */}
      {!toolBannerText &&
        project.layers.length === 1 &&
        project.layers[0].type === 'background' && (
          <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void runLocalAutoDecomposeAction()}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border border-emerald-400/70 bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-xl shadow-emerald-950/50 transition hover:bg-emerald-400 active:scale-[0.98] sm:px-5 sm:text-sm"
            >
              <Zap className="h-4 w-4 shrink-0" />
              <span>{t.ai.quickBannerCta}</span>
            </button>
            <button
              type="button"
              onClick={() => setToolMode('edit-image-text')}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border border-sky-400/70 bg-[#131c2b]/95 px-4 py-2 text-xs font-bold text-sky-300 shadow-xl backdrop-blur-md transition hover:bg-sky-500 hover:text-slate-950 active:scale-[0.98] sm:text-sm"
            >
              <Type className="h-4 w-4 shrink-0" />
              <span>{t.ai.editImageTextBtn}</span>
            </button>
          </div>
        )}

      {/* Active Special Tool Floating Banner */}
      {toolBannerText && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-amber-500/50 bg-[#141923]/95 px-4 py-2 text-xs font-medium text-amber-100 shadow-xl backdrop-blur-md">
          {toolMode.startsWith('eyedropper') ? (
            <Pipette className="h-4 w-4 shrink-0 text-amber-400" />
          ) : toolMode === 'cover-text' || toolMode === 'edit-image-text' ? (
            <Type className="h-4 w-4 shrink-0 text-sky-400" />
          ) : (
            <Scissors className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span className="line-clamp-2">{toolBannerText}</span>
          <button
            type="button"
            onClick={() => setToolMode('select')}
            className="ml-1 inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-slate-800 px-2.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            {t.ai.cancelTool}
          </button>
        </div>
      )}

      {/* Quick Mobile/Touch "Edit Text" Pill when a text layer is selected */}
      {selectedLayer?.type === 'text' && !editingTextLayerId && toolMode === 'select' && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 -translate-x-1/2">
          <button
            type="button"
            onClick={() => setEditingTextLayerId(selectedLayer.id)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-amber-400/60 bg-[#151a24]/95 px-5 py-2 text-xs font-semibold text-amber-300 shadow-xl backdrop-blur-md transition hover:bg-amber-500 hover:text-slate-950"
          >
            <Type className="h-4 w-4" />
            {t.typography.editTextBtn}
          </button>
        </div>
      )}

      <Stage
        ref={stageRef}
        width={viewport.width}
        height={viewport.height}
        scaleX={stageScale}
        scaleY={stageScale}
        x={stagePos.x}
        y={stagePos.y}
        draggable={isPanning}
        onDragEnd={(e) => {
          if (e.target === stageRef.current) {
            setStageView(stageScale, { x: e.target.x(), y: e.target.y() });
          }
        }}
        onWheel={handleWheel}
        onMouseDown={handleStagePointerDown}
        onMouseMove={handleToolPointerMove}
        onMouseUp={() => void handleToolPointerUp()}
        onTouchStart={handleStagePointerDown}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Main Composition Layer */}
        <KonvaLayer>
          {/* Artboard Frame Shadow & Base Fill */}
          <Rect
            name="canvas-backdrop-rect"
            x={0}
            y={0}
            width={project.width}
            height={project.height}
            fill={project.backgroundColor || '#101218'}
            shadowColor="#000000"
            shadowBlur={36 / stageScale}
            shadowOpacity={0.55}
            shadowOffsetY={10 / stageScale}
          />

          {/* Clipped Artboard Contents */}
          <Group
            clipX={0}
            clipY={0}
            clipWidth={project.width}
            clipHeight={project.height}
          >
            {sortedLayers.map((layer) => (
              <LayerNode
                key={layer.id}
                layer={layer}
                globalMood={project.globalMood}
                isSelected={layer.id === selectedLayerId}
                interactive={isInteractiveSelection}
                onSelect={selectLayer}
                onDragMoveNode={handleDragMoveNode}
                onDragEndNode={handleDragEndNode}
                onTransformEndNode={handleTransformEndNode}
                onDoubleActivateText={(id) => setEditingTextLayerId(id)}
                onDoubleActivateImage={(layerId, cx, cy) => {
                  void extractAndEditTextAtCanvasTarget({
                    mode: 'point',
                    x: cx,
                    y: cy,
                    targetLayerId: layerId,
                  });
                }}
                registerNodeRef={registerNodeRef}
              />
            ))}
          </Group>
        </KonvaLayer>

        {/* UI Overlays Layer (Guides, Transformer, Color Zone Draggable Pins, Manual Extract Selection) */}
        <KonvaLayer>
          {/* Artboard subtle border */}
          <Rect
            x={0}
            y={0}
            width={project.width}
            height={project.height}
            stroke="rgba(148,163,184,0.28)"
            strokeWidth={1.2 / stageScale}
            listening={false}
          />

          {/* Smart Snap Guides */}
          {guides.map((g, idx) =>
            g.orientation === 'vertical' ? (
              <Line
                key={`v-${idx}`}
                points={[g.position, 0, g.position, project.height]}
                stroke="#F59E0B"
                strokeWidth={1.6 / stageScale}
                dash={[6 / stageScale, 4 / stageScale]}
                listening={false}
              />
            ) : (
              <Line
                key={`h-${idx}`}
                points={[0, g.position, project.width, g.position]}
                stroke="#F59E0B"
                strokeWidth={1.6 / stageScale}
                dash={[6 / stageScale, 4 / stageScale]}
                listening={false}
              />
            )
          )}

          {/* Interactive Draggable Pins for Selected Color Zone Layer */}
          {activeColorZone &&
            !activeColorZone.locked &&
            toolMode === 'select' &&
            activeColorZone.points.map((pt) => {
              const px = pt.nx * project.width;
              const py = pt.ny * project.height;
              const isPtSelected = pt.id === selectedZonePointId;
              const pinRadius = Math.max(12, 16 / stageScale);
              return (
                <Circle
                  key={pt.id}
                  x={px}
                  y={py}
                  radius={pinRadius}
                  fill={pt.color}
                  opacity={pt.enabled ? 0.95 : 0.35}
                  stroke={isPtSelected ? '#FFFFFF' : '#F59E0B'}
                  strokeWidth={(isPtSelected ? 4 : 2.5) / stageScale}
                  shadowColor="#000000"
                  shadowBlur={10 / stageScale}
                  draggable
                  onMouseDown={(e) => {
                    e.cancelBubble = true;
                    selectZonePoint(pt.id);
                    snapshotForHistory();
                  }}
                  onTouchStart={(e) => {
                    e.cancelBubble = true;
                    selectZonePoint(pt.id);
                    snapshotForHistory();
                  }}
                  onDragMove={(e) => {
                    const nx = Math.max(0, Math.min(1, e.target.x() / project.width));
                    const ny = Math.max(0, Math.min(1, e.target.y() / project.height));
                    updateColorZonePoint(activeColorZone.id, pt.id, { nx, ny }, false);
                  }}
                  onDragEnd={(e) => {
                    const nx = Math.max(0, Math.min(1, e.target.x() / project.width));
                    const ny = Math.max(0, Math.min(1, e.target.y() / project.height));
                    updateColorZonePoint(activeColorZone.id, pt.id, { nx, ny }, false);
                  }}
                />
              );
            })}

          {/* Rectangular Extract / Cover-Text Marquee */}
          {dragRect && (
            <Rect
              x={dragRect.x}
              y={dragRect.y}
              width={dragRect.width}
              height={dragRect.height}
              fill="rgba(245, 158, 11, 0.18)"
              stroke="#F59E0B"
              strokeWidth={2 / stageScale}
              dash={[8 / stageScale, 5 / stageScale]}
              listening={false}
            />
          )}

          {/* Freehand Lasso Selection Path */}
          {lassoPoints.length > 1 && (
            <Line
              points={lassoPoints.flatMap((p) => [p.x, p.y])}
              closed={false}
              fill="rgba(245, 158, 11, 0.16)"
              stroke="#F59E0B"
              strokeWidth={2.5 / stageScale}
              dash={[6 / stageScale, 4 / stageScale]}
              listening={false}
            />
          )}

          {/* Konva Transformer Handles */}
          <Transformer
            ref={transformerRef}
            rotateEnabled={true}
            keepRatio={false}
            anchorSize={viewport.width < 1024 ? 14 : 10}
            anchorCornerRadius={4}
            anchorFill="#FFFFFF"
            anchorStroke="#F59E0B"
            anchorStrokeWidth={2}
            borderStroke="#F59E0B"
            borderStrokeWidth={1.6}
            rotateAnchorOffset={28}
            boundBoxFunc={(oldBox, newBox) => {
              if (Math.abs(newBox.width) < 18 || Math.abs(newBox.height) < 18) {
                return oldBox;
              }
              return newBox;
            }}
          />
        </KonvaLayer>
      </Stage>

      {/* Responsive Native Thai/English Text Editor Overlay (No Mobile Viewport Zoom Glitches) */}
      {editingTextLayer && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="w-full max-w-lg rounded-t-2xl border border-slate-700 bg-[#151923] p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="studio-heading text-base font-bold text-white">
                {t.typography.editModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTextLayerId(null)}
                aria-label={t.common.close}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <textarea
              rows={4}
              autoFocus
              value={editingTextLayer.text}
              placeholder={t.typography.editPlaceholder}
              onChange={(e) => {
                updateLayer<TextLayer>(
                  editingTextLayer.id,
                  { text: e.target.value, name: e.target.value.slice(0, 26) || editingTextLayer.name },
                  false
                );
              }}
              className="w-full rounded-xl border border-slate-700 bg-[#0d1118] px-4 py-3 text-base leading-relaxed text-white outline-none focus:border-amber-500"
            />
            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">{t.typography.thaiSafetyNote}</span>
              <button
                type="button"
                onClick={() => {
                  snapshotForHistory();
                  setEditingTextLayerId(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Check className="h-4 w-4" />
                {t.common.done}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
