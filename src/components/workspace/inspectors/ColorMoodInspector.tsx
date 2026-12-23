'use client';

import React from 'react';
import {
  Pipette,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { MOOD_PRESET_LIST } from '@/lib/moodPresets';
import { generateId } from '@/lib/db';
import {
  createDefaultAdjustments,
  type BlendMode,
  type ColorZoneLayer,
  type ImageAdjustments,
  type ImageLayer,
  type SelectiveColorSwap,
  type ZonePresetPosition,
} from '@/types/project';

interface ColorMoodInspectorProps {
  mode?: 'full' | 'color-only' | 'zones-only';
}

const BLEND_MODES: BlendMode[] = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'color',
  'luminosity',
  'hue',
];

const CORNER_PRESETS: ZonePresetPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'center',
  'custom',
];

export function ColorMoodInspector({ mode = 'full' }: ColorMoodInspectorProps) {
  const { t } = useTranslation();
  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectedZonePointId = useStudioStore((s) => s.selectedZonePointId);
  const colorScope = useStudioStore((s) => s.colorScope);

  const setColorScope = useStudioStore((s) => s.setColorScope);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const selectZonePoint = useStudioStore((s) => s.selectZonePoint);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const mutateActiveProject = useStudioStore((s) => s.mutateActiveProject);
  const snapshotForHistory = useStudioStore((s) => s.snapshotForHistory);
  const startEyedropperForSwap = useStudioStore((s) => s.startEyedropperForSwap);
  const addColorZoneLayer = useStudioStore((s) => s.addColorZoneLayer);
  const addColorZonePoint = useStudioStore((s) => s.addColorZonePoint);
  const updateColorZonePoint = useStudioStore((s) => s.updateColorZonePoint);
  const deleteColorZonePoint = useStudioStore((s) => s.deleteColorZonePoint);

  if (!project) return null;

  const selectedLayer = project.layers.find((l) => l.id === selectedLayerId) ?? null;
  const isImageLayer =
    selectedLayer?.type === 'image' || selectedLayer?.type === 'background';
  const imageLayer = isImageLayer ? (selectedLayer as ImageLayer) : null;

  // Find selected or first color-zone layer for the Corner / Zone lighting controls
  const activeZoneLayer: ColorZoneLayer | null =
    selectedLayer?.type === 'color-zone'
      ? (selectedLayer as ColorZoneLayer)
      : (project.layers.find((l): l is ColorZoneLayer => l.type === 'color-zone') ?? null);

  const activeAdjustments: ImageAdjustments =
    colorScope === 'canvas' || !imageLayer ? project.globalMood : imageLayer.adjustments;

  const updateAdjustments = (patch: Partial<ImageAdjustments>, recordHistory = false) => {
    if (colorScope === 'canvas' || !imageLayer) {
      mutateActiveProject(
        (p) => ({
          ...p,
          globalMood: { ...p.globalMood, ...patch },
        }),
        { recordHistory }
      );
    } else {
      updateLayer<ImageLayer>(
        imageLayer.id,
        { adjustments: { ...imageLayer.adjustments, ...patch } },
        recordHistory
      );
    }
  };

  const resetAllAdjustments = () => {
    updateAdjustments(createDefaultAdjustments(), true);
  };

  const addSelectiveSwap = () => {
    const newSwap: SelectiveColorSwap = {
      id: generateId('swap'),
      enabled: true,
      targetHex: '#10B981',
      tolerance: 38,
      hueShift: 65,
      saturationShift: 10,
      lightnessShift: 0,
    };
    updateAdjustments(
      { selectiveSwaps: [...activeAdjustments.selectiveSwaps, newSwap] },
      true
    );
  };

  const updateSwap = (
    swapId: string,
    patch: Partial<SelectiveColorSwap>,
    recordHistory = false
  ) => {
    updateAdjustments(
      {
        selectiveSwaps: activeAdjustments.selectiveSwaps.map((s) =>
          s.id === swapId ? { ...s, ...patch } : s
        ),
      },
      recordHistory
    );
  };

  const deleteSwap = (swapId: string) => {
    updateAdjustments(
      {
        selectiveSwaps: activeAdjustments.selectiveSwaps.filter((s) => s.id !== swapId),
      },
      true
    );
  };

  const showColorSection = mode === 'full' || mode === 'color-only';
  const showZonesSection = mode === 'full' || mode === 'zones-only';

  return (
    <div className="space-y-6 p-4">
      {/* SECTION 1: Per-Layer / Global Color, Tone & Mood */}
      {showColorSection && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="studio-heading text-sm font-bold text-white">{t.color.title}</h3>
            <button
              type="button"
              onClick={resetAllAdjustments}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700/80 px-2.5 text-[11px] font-medium text-slate-300 hover:border-amber-500/60 hover:text-amber-300"
            >
              <RotateCcw className="h-3 w-3" />
              {t.common.reset}
            </button>
          </div>

          {/* Scope Toggle: Selected Layer vs Entire Canvas */}
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">
              {t.color.scopeLabel}
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0f131b] p-1">
              <button
                type="button"
                onClick={() => setColorScope('layer')}
                className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  colorScope === 'layer'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.color.scopeLayer}
              </button>
              <button
                type="button"
                onClick={() => setColorScope('canvas')}
                className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  colorScope === 'canvas'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.color.scopeCanvas}
              </button>
            </div>
          </div>

          {colorScope === 'layer' && !imageLayer && (
            <div className="rounded-xl border border-slate-800 bg-[#10141d] p-3 text-xs text-slate-400">
              {t.color.selectImageHint}
            </div>
          )}

          {/* Mood Presets */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">
              {t.color.moodPresets}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {MOOD_PRESET_LIST.map((preset) => {
                const active = activeAdjustments.moodPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateAdjustments({ moodPreset: preset.id }, true)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition ${
                      active
                        ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                        : 'border-slate-800 bg-[#181e2b] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span
                      className="h-5 w-5 shrink-0 rounded-full border border-white/20"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]}, ${preset.swatch[2]})`,
                      }}
                    />
                    <span className="line-clamp-1">{t.color.presets[preset.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#10141c] p-3.5">
            {(
              [
                { key: 'hue', label: t.color.sliders.hue, min: -180, max: 180, unit: '°' },
                { key: 'saturation', label: t.color.sliders.saturation, min: -100, max: 100, unit: '' },
                { key: 'brightness', label: t.color.sliders.brightness, min: -100, max: 100, unit: '' },
                { key: 'contrast', label: t.color.sliders.contrast, min: -100, max: 100, unit: '' },
                { key: 'exposure', label: t.color.sliders.exposure, min: -100, max: 100, unit: '' },
                { key: 'temperature', label: t.color.sliders.temperature, min: -100, max: 100, unit: '' },
                { key: 'tint', label: t.color.sliders.tint, min: -100, max: 100, unit: '' },
              ] as const
            ).map((item) => {
              const val = activeAdjustments[item.key];
              return (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">{item.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-amber-300">
                        {val > 0 ? `+${val}` : val}
                        {item.unit}
                      </span>
                      {val !== 0 && (
                        <button
                          type="button"
                          onClick={() => updateAdjustments({ [item.key]: 0 }, true)}
                          title={t.common.reset}
                          className="text-slate-500 hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={1}
                    value={val}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateAdjustments({ [item.key]: Number(e.target.value) }, false)
                    }
                    className="studio-slider"
                  />
                </div>
              );
            })}

            {/* Layer Opacity & Blend Mode (when image layer selected) */}
            {imageLayer && colorScope === 'layer' && (
              <>
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">{t.color.sliders.opacity}</span>
                    <span className="font-mono text-[11px] text-amber-300">
                      {Math.round(imageLayer.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(imageLayer.opacity * 100)}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateLayer(
                        imageLayer.id,
                        { opacity: Number(e.target.value) / 100 },
                        false
                      )
                    }
                    className="studio-slider"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    {t.color.blendMode}
                  </label>
                  <select
                    value={imageLayer.blendMode}
                    onChange={(e) =>
                      updateLayer(
                        imageLayer.id,
                        { blendMode: e.target.value as BlendMode },
                        true
                      )
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#181f2c] px-3 text-xs text-white outline-none focus:border-amber-500"
                  >
                    {BLEND_MODES.map((bm) => (
                      <option key={bm} value={bm}>
                        {t.color.blendModes[bm]}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {/* Selective Color Swap */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#11151e] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-white">{t.color.selectiveSwap.title}</h4>
                <p className="mt-0.5 text-[11px] text-slate-400">{t.color.selectiveSwap.desc}</p>
              </div>
              <button
                type="button"
                onClick={addSelectiveSwap}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-amber-500/15 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.common.add}
              </button>
            </div>

            {activeAdjustments.selectiveSwaps.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-3 text-center text-[11px] text-slate-500">
                {t.color.selectiveSwap.empty}
              </p>
            ) : (
              <div className="space-y-3">
                {activeAdjustments.selectiveSwaps.map((swap) => (
                  <div
                    key={swap.id}
                    className="space-y-2.5 rounded-xl border border-slate-800 bg-[#171c28] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={swap.enabled}
                          onChange={(e) => updateSwap(swap.id, { enabled: e.target.checked }, true)}
                          className="h-4 w-4 accent-amber-500"
                        />
                        <input
                          type="color"
                          value={swap.targetHex}
                          onChange={(e) => updateSwap(swap.id, { targetHex: e.target.value }, true)}
                          className="h-8 w-8 cursor-pointer rounded-lg border border-slate-700 bg-transparent"
                        />
                        <span className="font-mono text-xs text-slate-300">{swap.targetHex}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        {imageLayer && colorScope === 'layer' && (
                          <button
                            type="button"
                            onClick={() => startEyedropperForSwap(swap.id)}
                            title={t.color.selectiveSwap.pickFromImage}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-700 bg-[#10141c] px-2 text-[11px] text-amber-300 hover:border-amber-500"
                          >
                            <Pipette className="h-3.5 w-3.5" />
                            <span>{t.color.selectiveSwap.pickFromImage}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteSwap(swap.id)}
                          aria-label={t.common.delete}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{t.color.selectiveSwap.tolerance}</span>
                        <span className="font-mono text-amber-300">{swap.tolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={swap.tolerance}
                        onPointerDown={snapshotForHistory}
                        onChange={(e) => updateSwap(swap.id, { tolerance: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{t.color.selectiveSwap.hueShift}</span>
                        <span className="font-mono text-amber-300">{swap.hueShift}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={swap.hueShift}
                        onPointerDown={snapshotForHistory}
                        onChange={(e) => updateSwap(swap.id, { hueShift: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{t.color.selectiveSwap.saturationShift}</span>
                        <span className="font-mono text-amber-300">{swap.saturationShift}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={swap.saturationShift}
                        onPointerDown={snapshotForHistory}
                        onChange={(e) =>
                          updateSwap(swap.id, { saturationShift: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{t.color.selectiveSwap.lightnessShift}</span>
                        <span className="font-mono text-amber-300">{swap.lightnessShift}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={swap.lightnessShift}
                        onPointerDown={snapshotForHistory}
                        onChange={(e) =>
                          updateSwap(swap.id, { lightnessShift: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: Corner / Zone Lighting & Spatial Grading */}
      {showZonesSection && (
        <section className="space-y-3.5 border-t border-slate-800/90 pt-5 first:border-t-0 first:pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-pink-400" />
              <h3 className="studio-heading text-sm font-bold text-white">{t.zones.title}</h3>
            </div>
            {activeZoneLayer && selectedLayerId !== activeZoneLayer.id && (
              <button
                type="button"
                onClick={() => selectLayer(activeZoneLayer.id)}
                className="rounded-lg bg-pink-500/15 px-2.5 py-1 text-[11px] font-semibold text-pink-300 hover:bg-pink-500/25"
              >
                {activeZoneLayer.name}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">{t.zones.desc}</p>

          {!activeZoneLayer ? (
            <button
              type="button"
              onClick={() => addColorZoneLayer()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-pink-400"
            >
              <Sparkles className="h-4 w-4" />
              {t.zones.createLayer}
            </button>
          ) : (
            <div className="space-y-3">
              {/* Layer Blend Mode & Opacity */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    {t.zones.blendMode}
                  </label>
                  <select
                    value={activeZoneLayer.blendMode}
                    onChange={(e) =>
                      updateLayer(
                        activeZoneLayer.id,
                        { blendMode: e.target.value as BlendMode },
                        true
                      )
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#181f2c] px-2.5 text-xs text-white outline-none"
                  >
                    {(['soft-light', 'color', 'multiply', 'overlay', 'hue', 'screen', 'source-over'] as BlendMode[]).map(
                      (bm) => (
                        <option key={bm} value={bm}>
                          {t.color.blendModes[bm]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                    {t.color.sliders.opacity} ({Math.round(activeZoneLayer.opacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(activeZoneLayer.opacity * 100)}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateLayer(
                        activeZoneLayer.id,
                        { opacity: Number(e.target.value) / 100 },
                        false
                      )
                    }
                    className="studio-slider mt-1"
                  />
                </div>
              </div>

              {/* Quick Corner Presets */}
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold text-slate-400">
                  {t.zones.presetCorners}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {CORNER_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        selectLayer(activeZoneLayer.id);
                        addColorZonePoint(activeZoneLayer.id, preset);
                      }}
                      className="min-h-[38px] rounded-xl border border-slate-700/80 bg-[#1a202e] px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:border-pink-400/60 hover:text-pink-200"
                    >
                      + {t.zones.positions[preset]}
                    </button>
                  ))}
                </div>
              </div>

              <p className="rounded-lg bg-pink-500/10 px-3 py-2 text-[11px] text-pink-200">
                {t.zones.dragTip}
              </p>

              {/* Points List */}
              {activeZoneLayer.points.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                  {t.zones.noPoints}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeZoneLayer.points.map((pt) => {
                    const isFocused = pt.id === selectedZonePointId;
                    return (
                      <div
                        key={pt.id}
                        onClick={() => {
                          selectLayer(activeZoneLayer.id);
                          selectZonePoint(pt.id);
                        }}
                        className={`space-y-2.5 rounded-xl border p-3 transition ${
                          isFocused
                            ? 'border-pink-500/70 bg-pink-500/10'
                            : 'border-slate-800 bg-[#141925]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={pt.enabled}
                              onChange={(e) =>
                                updateColorZonePoint(
                                  activeZoneLayer.id,
                                  pt.id,
                                  { enabled: e.target.checked },
                                  true
                                )
                              }
                              className="h-4 w-4 accent-pink-500"
                            />
                            <input
                              type="color"
                              value={pt.color}
                              onChange={(e) =>
                                updateColorZonePoint(
                                  activeZoneLayer.id,
                                  pt.id,
                                  { color: e.target.value },
                                  true
                                )
                              }
                              className="h-8 w-8 cursor-pointer rounded-lg border border-slate-700 bg-transparent"
                            />
                            <span className="text-xs font-semibold text-white">{pt.label}</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteColorZonePoint(activeZoneLayer.id, pt.id);
                            }}
                            aria-label={t.common.delete}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400">
                            <span>{t.zones.intensity}</span>
                            <span className="font-mono text-pink-300">
                              {Math.round(pt.intensity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(pt.intensity * 100)}
                            onPointerDown={snapshotForHistory}
                            onChange={(e) =>
                              updateColorZonePoint(
                                activeZoneLayer.id,
                                pt.id,
                                { intensity: Number(e.target.value) / 100 },
                                false
                              )
                            }
                            className="studio-slider"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400">
                            <span>{t.zones.radius}</span>
                            <span className="font-mono text-pink-300">
                              {Math.round(pt.radius * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={15}
                            max={125}
                            value={Math.round(pt.radius * 100)}
                            onPointerDown={snapshotForHistory}
                            onChange={(e) =>
                              updateColorZonePoint(
                                activeZoneLayer.id,
                                pt.id,
                                { radius: Number(e.target.value) / 100 },
                                false
                              )
                            }
                            className="studio-slider"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400">
                            <span>{t.zones.temperature}</span>
                            <span className="font-mono text-pink-300">
                              {pt.temperature > 0 ? `+${pt.temperature}` : pt.temperature}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            value={pt.temperature}
                            onPointerDown={snapshotForHistory}
                            onChange={(e) =>
                              updateColorZonePoint(
                                activeZoneLayer.id,
                                pt.id,
                                { temperature: Number(e.target.value) },
                                false
                              )
                            }
                            className="studio-slider"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
