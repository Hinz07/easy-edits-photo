'use client';

import React, { useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Pipette,
  Plus,
  ScanText,
  ShieldCheck,
  Type,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { BUILTIN_FONTS } from '@/lib/fonts';
import type { TextLayer } from '@/types/project';

const TEXT_SWATCHES = [
  '#FFFFFF',
  '#FFFBF2',
  '#18181B',
  '#F59E0B',
  '#FCD34D',
  '#EC4899',
  '#38BDF8',
  '#10B981',
];

export function TypographyInspector() {
  const { t } = useTranslation();
  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const customFonts = useStudioStore((s) => s.customFonts);

  const addTextLayer = useStudioStore((s) => s.addTextLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const snapshotForHistory = useStudioStore((s) => s.snapshotForHistory);
  const setEditingTextLayerId = useStudioStore((s) => s.setEditingTextLayerId);
  const setToolMode = useStudioStore((s) => s.setToolMode);
  const toolMode = useStudioStore((s) => s.toolMode);
  const setMobileSheet = useStudioStore((s) => s.setMobileSheet);
  const uploadCustomFont = useStudioStore((s) => s.uploadCustomFont);

  const fontInputRef = useRef<HTMLInputElement>(null);

  const selectedLayer = project?.layers.find((l) => l.id === selectedLayerId);
  const textLayer = selectedLayer?.type === 'text' ? (selectedLayer as TextLayer) : null;

  const thaiFonts = BUILTIN_FONTS.filter((f) => f.group === 'thai');
  const latinFonts = BUILTIN_FONTS.filter((f) => f.group === 'latin');

  return (
    <div className="space-y-4 p-4">
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff2"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadCustomFont(f);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <h3 className="studio-heading text-sm font-bold text-white">{t.typography.title}</h3>
        <button
          type="button"
          onClick={() => addTextLayer()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-400"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.typography.addText}
        </button>
      </div>

      {/* Tap-to-Edit Baked-In Text Directly on Image (OCR + Clean Erase + Live Edit) */}
      <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3">
        <button
          type="button"
          onClick={() => {
            const nextMode = toolMode === 'edit-image-text' ? 'select' : 'edit-image-text';
            setToolMode(nextMode);
            if (typeof window !== 'undefined' && window.innerWidth < 1024 && nextMode === 'edit-image-text') {
              setMobileSheet(null);
            }
          }}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
            toolMode === 'edit-image-text'
              ? 'bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/25'
              : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
          }`}
        >
          <ScanText className="h-4 w-4 shrink-0" />
          <span>{t.ai.editImageTextBtn}</span>
        </button>
        <p className="mt-1.5 text-[11px] text-sky-100/85">{t.ai.editImageTextDesc}</p>
      </div>

      {!textLayer ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#10141d] p-6 text-center">
          <Type className="mx-auto h-7 w-7 text-slate-500" />
          <p className="mt-2 text-xs text-slate-400">{t.typography.noTextSelected}</p>
          <button
            type="button"
            onClick={() => addTextLayer()}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            {t.typography.addText}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Quick Edit Content */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">
                {t.typography.editModalTitle}
              </label>
              <button
                type="button"
                onClick={() => setEditingTextLayerId(textLayer.id)}
                className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                {t.typography.editTextBtn}
              </button>
            </div>
            <textarea
              rows={2}
              value={textLayer.text}
              onFocus={snapshotForHistory}
              onChange={(e) =>
                updateLayer<TextLayer>(
                  textLayer.id,
                  {
                    text: e.target.value,
                    name: e.target.value.slice(0, 26) || textLayer.name,
                  },
                  false
                )
              }
              className="w-full rounded-xl border border-slate-700 bg-[#0e121a] px-3 py-2.5 text-sm leading-relaxed text-white outline-none focus:border-amber-500"
            />
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-emerald-300/90">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{t.typography.thaiSafetyNote}</span>
            </p>
          </div>

          {/* Font Family + Custom Upload */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {t.typography.fontFamily}
            </label>
            <select
              value={textLayer.fontFamily}
              onChange={(e) =>
                updateLayer<TextLayer>(textLayer.id, { fontFamily: e.target.value }, true)
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#181f2c] px-3 text-xs text-white outline-none focus:border-amber-500"
            >
              {customFonts.length > 0 && (
                <optgroup label={t.typography.customFontsGroup}>
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.familyName}>
                      {f.familyName}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={t.typography.thaiFontsGroup}>
                {thaiFonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t.typography.latinFontsGroup}>
                {latinFonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            </select>

            <button
              type="button"
              onClick={() => fontInputRef.current?.click()}
              className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-700 bg-[#121620] px-3 text-xs font-medium text-slate-300 hover:border-amber-500/60 hover:text-amber-300"
            >
              <Upload className="h-3.5 w-3.5" />
              {t.typography.uploadFont}
            </button>
          </div>

          {/* Font Size & Weight */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#10141c] p-3.5">
            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">{t.typography.fontSize}</span>
                <span className="font-mono text-amber-300">{Math.round(textLayer.fontSize)} px</span>
              </div>
              <input
                type="range"
                min={12}
                max={200}
                value={Math.round(textLayer.fontSize)}
                onPointerDown={snapshotForHistory}
                onChange={(e) =>
                  updateLayer<TextLayer>(textLayer.id, { fontSize: Number(e.target.value) }, false)
                }
                className="studio-slider"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {t.typography.fontWeight}
              </label>
              <div className="grid grid-cols-5 gap-1">
                {(['400', '500', '600', '700', '800'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => updateLayer<TextLayer>(textLayer.id, { fontWeight: w }, true)}
                    className={`min-h-[38px] rounded-lg text-[11px] font-semibold transition ${
                      textLayer.fontWeight === w
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-[#1a2130] text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.typography.weights[w]}
                  </button>
                ))}
              </div>
            </div>

            {/* Letter Spacing & Line Height */}
            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">{t.typography.letterSpacing}</span>
                <span className="font-mono text-amber-300">{textLayer.letterSpacing} px</span>
              </div>
              <input
                type="range"
                min={-4}
                max={24}
                step={0.5}
                value={textLayer.letterSpacing}
                onPointerDown={snapshotForHistory}
                onChange={(e) =>
                  updateLayer<TextLayer>(
                    textLayer.id,
                    { letterSpacing: Number(e.target.value) },
                    false
                  )
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="font-medium text-slate-300">{t.typography.lineHeight}</span>
                <span className="font-mono text-amber-300">{textLayer.lineHeight.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={1.4}
                max={2.4}
                step={0.05}
                value={Math.max(1.4, textLayer.lineHeight)}
                onPointerDown={snapshotForHistory}
                onChange={(e) =>
                  updateLayer<TextLayer>(
                    textLayer.id,
                    { lineHeight: Number(e.target.value) },
                    false
                  )
                }
                className="studio-slider"
              />
            </div>

            {/* Alignment */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {t.typography.alignment}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'left', icon: AlignLeft, label: t.typography.alignLeft },
                    { id: 'center', icon: AlignCenter, label: t.typography.alignCenter },
                    { id: 'right', icon: AlignRight, label: t.typography.alignRight },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateLayer<TextLayer>(textLayer.id, { align: item.id }, true)}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border text-xs font-medium transition ${
                        textLayer.align === item.id
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700/80 bg-[#181f2c] text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Text Color + Eyedropper */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#10141c] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-300">
                {t.typography.textColor}
              </label>
              <button
                type="button"
                onClick={() => setToolMode('eyedropper-text')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1a202e] px-2.5 text-xs font-medium text-amber-300 hover:border-amber-500"
              >
                <Pipette className="h-3.5 w-3.5" />
                {t.typography.eyedropper}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={textLayer.fill}
                onChange={(e) =>
                  updateLayer<TextLayer>(textLayer.id, { fill: e.target.value }, true)
                }
                className="h-10 w-12 cursor-pointer rounded-lg border border-slate-700 bg-transparent"
              />
              <div className="flex flex-wrap gap-1.5">
                {TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => updateLayer<TextLayer>(textLayer.id, { fill: hex }, true)}
                    className={`h-7 w-7 rounded-full border transition ${
                      textLayer.fill.toUpperCase() === hex
                        ? 'scale-110 border-amber-400 ring-2 ring-amber-500/40'
                        : 'border-slate-600'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Stroke */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#10141c] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">{t.typography.stroke}</span>
              <input
                type="color"
                value={textLayer.strokeColor}
                onChange={(e) =>
                  updateLayer<TextLayer>(textLayer.id, { strokeColor: e.target.value }, true)
                }
                className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{t.typography.strokeWidth}</span>
                <span className="font-mono text-amber-300">{textLayer.strokeWidth} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={0.5}
                value={textLayer.strokeWidth}
                onPointerDown={snapshotForHistory}
                onChange={(e) =>
                  updateLayer<TextLayer>(
                    textLayer.id,
                    { strokeWidth: Number(e.target.value) },
                    false
                  )
                }
                className="studio-slider"
              />
            </div>
          </div>

          {/* Shadow */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#10141c] p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-slate-300">
              <span>{t.typography.shadow}</span>
              <input
                type="checkbox"
                checked={textLayer.shadowEnabled}
                onChange={(e) =>
                  updateLayer<TextLayer>(
                    textLayer.id,
                    { shadowEnabled: e.target.checked },
                    true
                  )
                }
                className="h-4 w-4 accent-amber-500"
              />
            </label>
            {textLayer.shadowEnabled && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{t.typography.shadowColor}</span>
                  <input
                    type="color"
                    value={textLayer.shadowColor.startsWith('#') ? textLayer.shadowColor : '#000000'}
                    onChange={(e) =>
                      updateLayer<TextLayer>(textLayer.id, { shadowColor: e.target.value }, true)
                    }
                    className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>{t.typography.shadowBlur}</span>
                    <span className="font-mono text-amber-300">{textLayer.shadowBlur}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={textLayer.shadowBlur}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateLayer<TextLayer>(
                        textLayer.id,
                        { shadowBlur: Number(e.target.value) },
                        false
                      )
                    }
                    className="studio-slider"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{t.typography.shadowOffsetX}</span>
                      <span className="font-mono">{textLayer.shadowOffsetX}</span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={textLayer.shadowOffsetX}
                      onPointerDown={snapshotForHistory}
                      onChange={(e) =>
                        updateLayer<TextLayer>(
                          textLayer.id,
                          { shadowOffsetX: Number(e.target.value) },
                          false
                        )
                      }
                      className="studio-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{t.typography.shadowOffsetY}</span>
                      <span className="font-mono">{textLayer.shadowOffsetY}</span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={textLayer.shadowOffsetY}
                      onPointerDown={snapshotForHistory}
                      onChange={(e) =>
                        updateLayer<TextLayer>(
                          textLayer.id,
                          { shadowOffsetY: Number(e.target.value) },
                          false
                        )
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Capsule / Pill Badge Backdrop */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#10141c] p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-slate-300">
              <span>{t.typography.badge}</span>
              <input
                type="checkbox"
                checked={textLayer.badgeEnabled}
                onChange={(e) =>
                  updateLayer<TextLayer>(
                    textLayer.id,
                    { badgeEnabled: e.target.checked },
                    true
                  )
                }
                className="h-4 w-4 accent-amber-500"
              />
            </label>
            {textLayer.badgeEnabled && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{t.typography.badgeColor}</span>
                  <input
                    type="color"
                    value={textLayer.badgeColor}
                    onChange={(e) =>
                      updateLayer<TextLayer>(textLayer.id, { badgeColor: e.target.value }, true)
                    }
                    className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-transparent"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>{t.typography.badgeOpacity}</span>
                    <span className="font-mono text-amber-300">
                      {Math.round(textLayer.badgeOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(textLayer.badgeOpacity * 100)}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateLayer<TextLayer>(
                        textLayer.id,
                        { badgeOpacity: Number(e.target.value) / 100 },
                        false
                      )
                    }
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>{t.typography.badgeRadius}</span>
                    <span className="font-mono text-amber-300">{textLayer.badgeRadius} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    value={Math.min(120, textLayer.badgeRadius)}
                    onPointerDown={snapshotForHistory}
                    onChange={(e) =>
                      updateLayer<TextLayer>(
                        textLayer.id,
                        { badgeRadius: Number(e.target.value) },
                        false
                      )
                    }
                    className="studio-slider"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{t.typography.badgePaddingX}</span>
                      <span className="font-mono">{textLayer.badgePaddingX}</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={64}
                      value={textLayer.badgePaddingX}
                      onPointerDown={snapshotForHistory}
                      onChange={(e) =>
                        updateLayer<TextLayer>(
                          textLayer.id,
                          { badgePaddingX: Number(e.target.value) },
                          false
                        )
                      }
                      className="studio-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{t.typography.badgePaddingY}</span>
                      <span className="font-mono">{textLayer.badgePaddingY}</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={40}
                      value={textLayer.badgePaddingY}
                      onPointerDown={snapshotForHistory}
                      onChange={(e) =>
                        updateLayer<TextLayer>(
                          textLayer.id,
                          { badgePaddingY: Number(e.target.value) },
                          false
                        )
                      }
                      className="studio-slider"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
