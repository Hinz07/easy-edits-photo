'use client';

import React, { useState } from 'react';
import {
  Lasso,
  Paintbrush,
  Scissors,
  Settings,
  Sparkles,
  SquareDashed,
  Type,
  Wand2,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';

export function AiToolsInspector() {
  const { t } = useTranslation();
  const toolMode = useStudioStore((s) => s.toolMode);
  const extractFeather = useStudioStore((s) => s.extractFeather);
  const extractTolerance = useStudioStore((s) => s.extractTolerance);
  const hasApiKey = useStudioStore((s) => Boolean(s.settings.geminiApiKey.trim()));

  const setToolMode = useStudioStore((s) => s.setToolMode);
  const setExtractFeather = useStudioStore((s) => s.setExtractFeather);
  const setExtractTolerance = useStudioStore((s) => s.setExtractTolerance);
  const setMobileSheet = useStudioStore((s) => s.setMobileSheet);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const runAiAutoDecompose = useStudioStore((s) => s.runAiAutoDecompose);
  const runAiRestyleSelectedLayer = useStudioStore((s) => s.runAiRestyleSelectedLayer);

  const [restylePrompt, setRestylePrompt] = useState('');
  const [preserveGeometry, setPreserveGeometry] = useState(true);

  const activateCanvasTool = (mode: typeof toolMode) => {
    setToolMode(toolMode === mode ? 'select' : mode);
    // On mobile, close bottom sheet so user can draw right on the canvas
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && toolMode !== mode) {
      setMobileSheet(null);
    }
  };

  return (
    <div className="space-y-5 p-4">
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

      {!hasApiKey && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
          <p>{t.ai.noApiKeyNotice}</p>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="mt-2.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Settings className="h-3.5 w-3.5" />
            {t.ai.configureKeyBtn}
          </button>
        </div>
      )}

      {/* Engine A: AI Auto Decompose */}
      <section className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-500/15 via-[#161c2a] to-[#121621] p-4">
        <div className="flex items-center gap-2 text-indigo-300">
          <Sparkles className="h-4 w-4" />
          <h4 className="studio-heading text-xs font-bold text-white">
            {t.ai.autoDecompose}
          </h4>
        </div>
        <p className="mt-1.5 text-xs text-slate-300">{t.ai.autoDecomposeDesc}</p>
        <button
          type="button"
          onClick={() => void runAiAutoDecompose()}
          className="mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4" />
          {t.ai.autoDecompose}
        </button>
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

      {/* Engine B: Cover & Replace Text */}
      <section className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#10141c] p-4">
        <div className="flex items-center gap-2">
          <Type className="h-4 w-4 text-emerald-400" />
          <h4 className="studio-heading text-xs font-bold text-white">
            {t.ai.coverReplaceText}
          </h4>
        </div>
        <p className="text-xs text-slate-400">{t.ai.coverReplaceDesc}</p>
        <button
          type="button"
          onClick={() => activateCanvasTool('cover-text')}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
            toolMode === 'cover-text'
              ? 'border-emerald-400 bg-emerald-500 text-slate-950'
              : 'border-slate-700 bg-[#181f2c] text-emerald-300 hover:border-emerald-500/60'
          }`}
        >
          <Type className="h-4 w-4" />
          {t.ai.coverReplaceText}
        </button>
      </section>

      {/* AI Restyle Layer */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#10141c] p-4">
        <div className="flex items-center gap-2">
          <Paintbrush className="h-4 w-4 text-pink-400" />
          <h4 className="studio-heading text-xs font-bold text-white">
            {t.ai.restyleTitle}
          </h4>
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
