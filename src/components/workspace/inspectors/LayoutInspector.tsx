'use client';

import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  BringToFront,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Maximize,
  RotateCcw,
  SendToBack,
  Unlock,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';

export function LayoutInspector() {
  const { t } = useTranslation();
  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const snapshotForHistory = useStudioStore((s) => s.snapshotForHistory);
  const alignLayerToCanvas = useStudioStore((s) => s.alignLayerToCanvas);
  const flipLayer = useStudioStore((s) => s.flipLayer);
  const fitLayerToCanvas = useStudioStore((s) => s.fitLayerToCanvas);
  const moveLayerOrder = useStudioStore((s) => s.moveLayerOrder);

  const layer = project?.layers.find((l) => l.id === selectedLayerId) ?? null;

  if (!layer) {
    return (
      <div className="p-5 text-center">
        <p className="studio-heading text-sm font-semibold text-slate-300">
          {t.layers.noSelectionTitle}
        </p>
        <p className="mt-1.5 text-xs text-slate-500">{t.layers.noSelectionDesc}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center justify-between">
        <h3 className="studio-heading text-sm font-bold text-white">{t.layout.title}</h3>
        <span className="max-w-[140px] truncate rounded-lg bg-slate-800 px-2 py-0.5 text-[11px] text-amber-300">
          {layer.name}
        </span>
      </div>

      {layer.locked && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.layout.lockedNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => updateLayer(layer.id, { locked: false }, true)}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-xs font-semibold text-slate-950"
          >
            <Unlock className="h-3.5 w-3.5" />
            {t.layers.unlock}
          </button>
        </div>
      )}

      {/* Position X / Y */}
      <div className={layer.locked ? 'pointer-events-none opacity-45' : 'space-y-4'}>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            {t.layout.position}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#0f131b] px-3">
              <span className="text-xs font-semibold text-slate-500">X</span>
              <input
                type="number"
                value={Math.round(layer.x)}
                onChange={(e) => updateLayer(layer.id, { x: Number(e.target.value) || 0 }, true)}
                className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-xs text-white outline-none"
              />
            </div>
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#0f131b] px-3">
              <span className="text-xs font-semibold text-slate-500">Y</span>
              <input
                type="number"
                value={Math.round(layer.y)}
                onChange={(e) => updateLayer(layer.id, { y: Number(e.target.value) || 0 }, true)}
                className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-xs text-white outline-none"
              />
            </div>
          </div>
        </div>

        {/* Size W / H */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            {t.layout.size}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#0f131b] px-3">
              <span className="text-xs font-semibold text-slate-500">{t.layout.width}</span>
              <input
                type="number"
                min={16}
                value={Math.round(layer.width)}
                onChange={(e) =>
                  updateLayer(layer.id, { width: Math.max(16, Number(e.target.value) || 16) }, true)
                }
                className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-xs text-white outline-none"
              />
            </div>
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#0f131b] px-3">
              <span className="text-xs font-semibold text-slate-500">{t.layout.height}</span>
              <input
                type="number"
                min={16}
                value={Math.round(layer.height)}
                onChange={(e) =>
                  updateLayer(layer.id, { height: Math.max(16, Number(e.target.value) || 16) }, true)
                }
                className="w-full bg-transparent px-2 py-2.5 text-right font-mono text-xs text-white outline-none"
              />
            </div>
          </div>
        </div>

        {/* Rotation */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">{t.layout.rotation}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-amber-300">
                {Math.round(layer.rotation)}°
              </span>
              {layer.rotation !== 0 && (
                <button
                  type="button"
                  onClick={() => updateLayer(layer.id, { rotation: 0 }, true)}
                  title={t.common.reset}
                  className="text-slate-400 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={Math.round(layer.rotation)}
            onPointerDown={snapshotForHistory}
            onChange={(e) => updateLayer(layer.id, { rotation: Number(e.target.value) }, false)}
            className="studio-slider"
          />
        </div>

        {/* Opacity */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">{t.layout.opacity}</span>
            <span className="font-mono text-amber-300">{Math.round(layer.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(layer.opacity * 100)}
            onPointerDown={snapshotForHistory}
            onChange={(e) =>
              updateLayer(layer.id, { opacity: Number(e.target.value) / 100 }, false)
            }
            className="studio-slider"
          />
        </div>

        {/* Align to Canvas */}
        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-300">
            {t.layout.alignCanvas}
          </label>
          <div className="grid grid-cols-6 gap-1.5">
            <button
              type="button"
              title={t.layout.alignLeft}
              aria-label={t.layout.alignLeft}
              onClick={() => alignLayerToCanvas(layer.id, 'left')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignStartVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={t.layout.alignCenterH}
              aria-label={t.layout.alignCenterH}
              onClick={() => alignLayerToCanvas(layer.id, 'center-h')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignCenterVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={t.layout.alignRight}
              aria-label={t.layout.alignRight}
              onClick={() => alignLayerToCanvas(layer.id, 'right')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignEndVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={t.layout.alignTop}
              aria-label={t.layout.alignTop}
              onClick={() => alignLayerToCanvas(layer.id, 'top')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignStartHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={t.layout.alignCenterV}
              aria-label={t.layout.alignCenterV}
              onClick={() => alignLayerToCanvas(layer.id, 'center-v')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignCenterHorizontal className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={t.layout.alignBottom}
              aria-label={t.layout.alignBottom}
              onClick={() => alignLayerToCanvas(layer.id, 'bottom')}
              className="flex h-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#1a202e] text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              <AlignEndHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Flip & Fit */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => flipLayer(layer.id, 'x')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#1a202e] px-3 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white"
          >
            <FlipHorizontal2 className="h-4 w-4 text-sky-400" />
            {t.layout.flipHorizontal}
          </button>
          <button
            type="button"
            onClick={() => flipLayer(layer.id, 'y')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#1a202e] px-3 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white"
          >
            <FlipVertical2 className="h-4 w-4 text-sky-400" />
            {t.layout.flipVertical}
          </button>
        </div>

        <button
          type="button"
          onClick={() => fitLayerToCanvas(layer.id)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-[#1a202e] px-3 text-xs font-medium text-slate-200 hover:border-amber-500/60 hover:text-white"
        >
          <Maximize className="h-4 w-4 text-amber-400" />
          {t.layout.fitToCanvas}
        </button>

        {/* Layer Order */}
        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-300">
            {t.layout.order}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => moveLayerOrder(layer.id, 'front')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#1a202e] px-3 text-xs font-medium text-slate-200 hover:text-white"
            >
              <BringToFront className="h-4 w-4 text-amber-400" />
              {t.layout.bringFront}
            </button>
            <button
              type="button"
              onClick={() => moveLayerOrder(layer.id, 'back')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#1a202e] px-3 text-xs font-medium text-slate-200 hover:text-white"
            >
              <SendToBack className="h-4 w-4 text-slate-400" />
              {t.layout.sendBack}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
