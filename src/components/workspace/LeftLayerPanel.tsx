'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { loadCachedAssetImage, useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import type { ColorZoneLayer, ImageLayer, Layer, TextLayer } from '@/types/project';

function LayerThumbnail({ layer }: { layer: Layer }) {
  const assetVersion = useStudioStore((s) => s.assetVersion);
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);

  useEffect(() => {
    if (layer.type !== 'background' && layer.type !== 'image') {
      setThumbSrc(null);
      return;
    }
    let active = true;
    const imgLayer = layer as ImageLayer;
    void loadCachedAssetImage(imgLayer.assetId).then((img) => {
      if (!active || !img) return;
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 48;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const scale = Math.min(48 / img.naturalWidth, 48 / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (48 - dw) / 2, (48 - dh) / 2, dw, dh);
      setThumbSrc(c.toDataURL('image/png'));
      c.width = 0;
      c.height = 0;
    });
    return () => {
      active = false;
    };
  }, [layer, assetVersion]);

  if ((layer.type === 'background' || layer.type === 'image') && thumbSrc) {
    return (
      <img
        src={thumbSrc}
        alt={layer.name}
        className="h-full w-full rounded-[6px] object-contain"
      />
    );
  }

  if (layer.type === 'text') {
    const tl = layer as TextLayer;
    let bg = tl.badgeEnabled ? tl.badgeColor : undefined;
    if (!bg && tl.fill?.startsWith('#') && tl.fill.length === 7) {
      const r = parseInt(tl.fill.slice(1, 3), 16);
      const g = parseInt(tl.fill.slice(3, 5), 16);
      const b = parseInt(tl.fill.slice(5, 7), 16);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum < 78) bg = '#CBD5E1';
    }
    return (
      <span
        className="studio-heading flex h-full w-full items-center justify-center rounded-[5px] text-xs font-bold"
        style={{
          color: tl.fill || '#FFFFFF',
          backgroundColor: bg,
          textShadow: !bg ? '0 0 4px rgba(255,255,255,0.28)' : undefined,
        }}
      >
        กT
      </span>
    );
  }

  if (layer.type === 'color-zone') {
    const zl = layer as ColorZoneLayer;
    const c1 = zl.points[0]?.color || '#F59E0B';
    const c2 = zl.points[1]?.color || '#38BDF8';
    return (
      <span
        className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25"
        style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
      >
        <Sun className="h-3 w-3 text-white drop-shadow" />
      </span>
    );
  }

  return layer.type === 'background' ? (
    <Layers className="h-4 w-4 text-sky-400" />
  ) : (
    <ImageIcon className="h-4 w-4 text-emerald-400" />
  );
}

export function LeftLayerPanel() {
  const { t } = useTranslation();
  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);

  const selectLayer = useStudioStore((s) => s.selectLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const duplicateLayer = useStudioStore((s) => s.duplicateLayer);
  const deleteLayer = useStudioStore((s) => s.deleteLayer);
  const reorderLayersByIds = useStudioStore((s) => s.reorderLayersByIds);
  const moveLayerOrder = useStudioStore((s) => s.moveLayerOrder);
  const addTextLayer = useStudioStore((s) => s.addTextLayer);
  const addColorZoneLayer = useStudioStore((s) => s.addColorZoneLayer);
  const addOverlayImageFile = useStudioStore((s) => s.addOverlayImageFile);

  const overlayInputRef = useRef<HTMLInputElement>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const layersTopToBottom = useMemo(() => {
    if (!project) return [];
    return [...project.layers].sort((a, b) => b.zIndex - a.zIndex);
  }, [project]);

  if (!project) return null;

  const handleDropOnLayer = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const idsTopToBottom = layersTopToBottom.map((l) => l.id);
    const fromIdx = idsTopToBottom.indexOf(draggedId);
    const toIdx = idsTopToBottom.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...idsTopToBottom];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    reorderLayersByIds([...next].reverse());

    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <div className="flex h-full flex-col bg-[#141822]">
      <input
        ref={overlayInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void addOverlayImageFile(f);
          e.target.value = '';
        }}
      />

      {/* Quick Add Buttons */}
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="studio-heading text-xs font-bold tracking-wide text-slate-200">
            {t.layers.title} ({layersTopToBottom.length})
          </h2>
          <span className="text-[11px] text-slate-500">{t.layers.reorder}</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => addTextLayer()}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-[#1a202e] px-1 py-1.5 text-center text-[10.5px] font-medium leading-snug text-slate-200 transition hover:border-amber-500/60 hover:text-amber-300"
          >
            <Type className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.layers.addText}</span>
          </button>
          <button
            type="button"
            onClick={() => addColorZoneLayer()}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-[#1a202e] px-1 py-1.5 text-center text-[10.5px] font-medium leading-snug text-slate-200 transition hover:border-pink-500/60 hover:text-pink-300"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-pink-400" />
            <span>{t.layers.addColorZone}</span>
          </button>
          <button
            type="button"
            onClick={() => overlayInputRef.current?.click()}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-[#1a202e] px-1 py-1.5 text-center text-[10.5px] font-medium leading-snug text-slate-200 transition hover:border-emerald-500/60 hover:text-emerald-300"
          >
            <ImagePlus className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{t.layers.uploadOverlay}</span>
          </button>
        </div>
      </div>

      {/* Layer Stack List */}
      <div className="studio-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {layersTopToBottom.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
            {t.layers.empty}
          </div>
        ) : (
          layersTopToBottom.map((layer, index) => {
            const isSelected = layer.id === selectedLayerId;
            const isDropTarget = dragOverId === layer.id && draggedId !== layer.id;

            return (
              <div
                key={layer.id}
                draggable
                onDragStart={() => setDraggedId(layer.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverId(layer.id);
                }}
                onDragLeave={() => setDragOverId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnLayer(layer.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                onClick={() => selectLayer(layer.id)}
                className={`group rounded-xl border p-2 transition ${
                  isDropTarget
                    ? 'border-amber-400 bg-amber-500/15'
                    : isSelected
                      ? 'border-amber-500/70 bg-amber-500/10'
                      : 'border-slate-800/90 bg-[#191f2b] hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="cursor-grab text-slate-500 active:cursor-grabbing"
                    title={t.layers.dragHint}
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>

                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-700/70 bg-[#0f131b] p-0.5">
                    <LayerThumbnail layer={layer} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-xs font-semibold ${
                        layer.visible ? 'text-slate-100' : 'text-slate-500 line-through'
                      }`}
                    >
                      {layer.name}
                    </p>
                    <span className="inline-block rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                      {t.layers.types[layer.type]}
                    </span>
                  </div>

                  {/* Quick visibility & lock buttons */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title={layer.visible ? t.layers.hide : t.layers.show}
                      aria-label={t.layers.hideShow}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { visible: !layer.visible }, true);
                      }}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition ${
                        layer.visible
                          ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          : 'text-slate-500 hover:bg-slate-800'
                      }`}
                    >
                      {layer.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      title={layer.locked ? t.layers.unlock : t.layers.lock}
                      aria-label={t.layers.lock}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { locked: !layer.locked }, true);
                      }}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition ${
                        layer.locked
                          ? 'text-amber-400 hover:bg-slate-800'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {layer.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Layer Action Bar for Selected Layer (Zero hover-only controls!) */}
                {isSelected && (
                  <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-700/60 pt-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        title={t.layers.moveUp}
                        aria-label={t.layers.moveUp}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'up');
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800/90 text-slate-300 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === layersTopToBottom.length - 1}
                        title={t.layers.moveDown}
                        aria-label={t.layers.moveDown}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(layer.id, 'down');
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800/90 text-slate-300 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title={t.layers.duplicate}
                        aria-label={t.layers.duplicate}
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateLayer(layer.id);
                        }}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-800/90 px-2.5 text-[11px] text-slate-200 hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{t.layers.duplicate}</span>
                      </button>
                      <button
                        type="button"
                        title={t.layers.delete}
                        aria-label={t.layers.delete}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteLayer(layer.id);
                        }}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 text-[11px] text-rose-300 hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.layers.delete}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
