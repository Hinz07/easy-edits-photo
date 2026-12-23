'use client';

import React, { useState } from 'react';
import {
  Cpu,
  Lasso,
  Paintbrush,
  ScanText,
  Scissors,
  Settings,
  Sparkles,
  SquareDashed,
  Type,
  Wand2,
  Zap,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import type { LocalDecomposeSensitivity } from '@/lib/localAutoDecompose';

export function AiToolsInspector() {
  const { t } = useTranslation();
  const project = useStudioStore((s) => s.activeProject);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const toolMode = useStudioStore((s) => s.toolMode);
  const extractFeather = useStudioStore((s) => s.extractFeather);
  const extractTolerance = useStudioStore((s) => s.extractTolerance);
  const localSensitivity = useStudioStore((s) => s.localDecomposeSensitivity);
  const hasApiKey = useStudioStore((s) => Boolean(s.settings.geminiApiKey.trim()));

  const setToolMode = useStudioStore((s) => s.setToolMode);
  const setExtractFeather = useStudioStore((s) => s.setExtractFeather);
  const setExtractTolerance = useStudioStore((s) => s.setExtractTolerance);
  const setLocalDecomposeSensitivity = useStudioStore((s) => s.setLocalDecomposeSensitivity);
  const setMobileSheet = useStudioStore((s) => s.setMobileSheet);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const runLocalAutoDecomposeAction = useStudioStore((s) => s.runLocalAutoDecomposeAction);
  const replaceImageLayerWithEditableText = useStudioStore(
    (s) => s.replaceImageLayerWithEditableText
  );
  const runAiAutoDecompose = useStudioStore((s) => s.runAiAutoDecompose);
  const runAiRestyleSelectedLayer = useStudioStore((s) => s.runAiRestyleSelectedLayer);

  const [restylePrompt, setRestylePrompt] = useState('');
  const [preserveGeometry, setPreserveGeometry] = useState(true);

  const selectedLayer = project?.layers.find((l) => l.id === selectedLayerId) ?? null;

  const activateCanvasTool = (mode: typeof toolMode) => {
    setToolMode(toolMode === mode ? 'select' : mode);
    // On mobile, close bottom sheet so user can draw right on the canvas
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && toolMode !== mode) {
      setMobileSheet(null);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="studio-heading text-sm font-bold text-white">{t.ai.title}</h3>
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181f2c] px-2.5 text-[11px] font-medium text-amber-300 hover:border-amber-500/60"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>{t.ai.configureKeyBtn}</span>
        </button>
      </div>

      {/* PRIMARY ENGINE (NO API KEY NEEDED): 100% On-Device Automatic Layer Splitter */}
      <section className="rounded-2xl border border-emerald-500/45 bg-gradient-to-br from-emerald-500/15 via-[#142024] to-[#111621] p-4 shadow-lg shadow-emerald-950/30">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
          <Cpu className="h-3.5 w-3.5" />
          <span>{t.ai.localAutoBadge}</span>
        </div>

        <h4 className="studio-heading mt-2.5 text-sm font-bold text-white">
          {t.ai.localAutoTitle}
        </h4>
        <p className="mt-1 text-xs text-slate-300">{t.ai.localAutoDesc}</p>

        {/* Sensitivity Pills */}
        <div className="mt-3">
          <label className="mb-1.5 block text-[11px] font-semibold text-emerald-200/90">
            {t.ai.localSensitivity}
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#0d121a] p-1">
            {(['coarse', 'balanced', 'detailed'] as LocalDecomposeSensitivity[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLocalDecomposeSensitivity(lvl)}
                className={`min-h-[38px] rounded-lg px-2 py-1 text-xs font-semibold transition ${
                  localSensitivity === lvl
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.ai.sensitivities[lvl]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void runLocalAutoDecomposeAction()}
          className="mt-3.5 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-[0.99]"
        >
          <Zap className="h-4 w-4" />
          <span>{t.ai.localAutoBtn}</span>
        </button>

        {/* Quick Convert Selected Cutout Layer -> Native Editable Text */}
        {selectedLayer?.type === 'image' && (
          <button
            type="button"
            onClick={() => {
              replaceImageLayerWithEditableText(selectedLayer.id);
              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                setMobileSheet(null);
              }
            }}
            className="mt-2 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
          >
            <Type className="h-3.5 w-3.5" />
            <span>{t.ai.replaceWithEditableText}</span>
          </button>
        )}
      </section>

      {/* Engine B: Client-Side Smart Region Extract */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#10141c] p-4">
        <div className="flex items-center gap-2">
          <Scissors className="h-4 w-4 text-amber-400" />
          <h4 className="studio-heading text-xs font-bold text-white">
            {t.ai.manualExtract}
          </h4>
        </div>
        <p className="text-xs text-slate-400">{t.ai.manualExtractDesc}</p>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => activateCanvasTool('extract-rect')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
              toolMode === 'extract-rect'
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-700/80 bg-[#181f2c] text-slate-200 hover:border-amber-500/50'
            }`}
          >
            <SquareDashed className="h-4 w-4" />
            <span>{t.ai.extractModes.rect}</span>
          </button>
          <button
            type="button"
            onClick={() => activateCanvasTool('extract-lasso')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
              toolMode === 'extract-lasso'
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-700/80 bg-[#181f2c] text-slate-200 hover:border-amber-500/50'
            }`}
          >
            <Lasso className="h-4 w-4" />
            <span>{t.ai.extractModes.lasso}</span>
          </button>
          <button
            type="button"
            onClick={() => activateCanvasTool('extract-magic')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
              toolMode === 'extract-magic'
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-700/80 bg-[#181f2c] text-slate-200 hover:border-amber-500/50'
            }`}
          >
            <Wand2 className="h-4 w-4" />
            <span>{t.ai.extractModes.magic}</span>
          </button>
        </div>

        {/* Feather & Magic Tolerance */}
        <div className="space-y-2 pt-1">
          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>{t.ai.extractFeather}</span>
              <span className="font-mono text-amber-300">{extractFeather} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              value={extractFeather}
              onChange={(e) => setExtractFeather(Number(e.target.value))}
              className="studio-slider"
            />
          </div>
          {toolMode === 'extract-magic' && (
            <div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{t.ai.extractTolerance}</span>
                <span className="font-mono text-amber-300">{extractTolerance}</span>
              </div>
              <input
                type="range"
                min={8}
                max={95}
                value={extractTolerance}
                onChange={(e) => setExtractTolerance(Number(e.target.value))}
                className="studio-slider"
              />
            </div>
          )}
        </div>
      </section>

      {/* Tap-to-Edit Text Directly in Photo (Reads Original Text + Erases Old Text + Edits Live) */}
      <section className="space-y-2.5 rounded-2xl border border-sky-500/40 bg-gradient-to-br from-sky-500/15 via-[#131b29] to-[#10141c] p-4">
        <div className="flex items-center gap-2">
          <ScanText className="h-4 w-4 text-sky-400" />
          <h4 className="studio-heading text-xs font-bold text-white">
            {t.ai.editImageTextTitle}
          </h4>
        </div>
        <p className="text-xs text-slate-300">{t.ai.editImageTextDesc}</p>
        <button
          type="button"
          onClick={() => activateCanvasTool('edit-image-text')}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            toolMode === 'edit-image-text'
              ? 'border-sky-300 bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/20'
              : 'border-sky-500/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500 hover:text-slate-950'
          }`}
        >
          <ScanText className="h-4 w-4" />
          {t.ai.editImageTextBtn}
        </button>
      </section>

      {/* Optional Engine A: Cloud AI Auto Decompose (BYOK API) */}
      <section className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 via-[#151a27] to-[#111520] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-indigo-300">
            <Sparkles className="h-4 w-4" />
            <h4 className="studio-heading text-xs font-bold text-white">
              {t.ai.autoDecompose}
            </h4>
          </div>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
            {t.common.optional}
          </span>
        </div>
        <p className="mt-1.5 text-xs text-slate-400">{t.ai.autoDecomposeDesc}</p>
        {!hasApiKey && (
          <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200/90">
            {t.ai.noApiKeyNotice}
          </p>
        )}
        <button
          type="button"
          onClick={() => void runAiAutoDecompose()}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500/90 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4" />
          {t.ai.autoDecompose}
        </button>
      </section>

      {/* Optional AI Restyle Layer */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#10141c] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Paintbrush className="h-4 w-4 text-pink-400" />
            <h4 className="studio-heading text-xs font-bold text-white">
              {t.ai.restyleTitle}
            </h4>
          </div>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
            {t.common.optional}
          </span>
        </div>
        <p className="text-xs text-slate-400">{t.ai.restyleDesc}</p>

        <textarea
          rows={3}
          value={restylePrompt}
          onChange={(e) => setRestylePrompt(e.target.value)}
          placeholder={t.ai.restylePlaceholder}
          className="w-full rounded-xl border border-slate-700 bg-[#0c1017] px-3 py-2.5 text-xs leading-relaxed text-white outline-none focus:border-pink-500"
        />

        <div className="flex flex-wrap gap-1.5">
          {t.ai.restyleQuickPrompts.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setRestylePrompt(chip)}
              className="rounded-lg border border-slate-800 bg-[#171d2a] px-2.5 py-1.5 text-left text-[11px] text-slate-300 hover:border-pink-500/50 hover:text-pink-200"
            >
              {chip}
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={preserveGeometry}
            onChange={(e) => setPreserveGeometry(e.target.checked)}
            className="h-4 w-4 accent-pink-500"
          />
          <span>{t.ai.preserveGeometry}</span>
        </label>

        <button
          type="button"
          disabled={restylePrompt.trim().length < 2}
          onClick={() => void runAiRestyleSelectedLayer(restylePrompt, preserveGeometry)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-pink-400 disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" />
          {t.ai.restyleButton}
        </button>
      </section>
    </div>
  );
}
