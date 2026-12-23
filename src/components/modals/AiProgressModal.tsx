'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Loader2,
  ScanText,
  Scissors,
  Settings,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';

export function AiProgressModal() {
  const { t } = useTranslation();
  const aiProgress = useStudioStore((s) => s.aiProgress);
  const closeAiProgress = useStudioStore((s) => s.closeAiProgress);
  const setToolMode = useStudioStore((s) => s.setToolMode);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const runLocalAutoDecomposeAction = useStudioStore((s) => s.runLocalAutoDecomposeAction);

  if (!aiProgress.open) return null;

  const isLocal = aiProgress.mode === 'local';
  const isOcrTap = aiProgress.mode === 'ocr-tap';
  const isError = aiProgress.step === 'error';
  const isDone = aiProgress.step === 'done';

  const stepLabel =
    isOcrTap
      ? aiProgress.step === 'inpaint'
        ? t.ai.progress.ocrTapStepErase
        : t.ai.progress.ocrTapStepRead
      : aiProgress.step === 'ocr'
        ? t.ai.progress.localStepOcr
        : aiProgress.step === 'analyze'
          ? isLocal
            ? t.ai.progress.localStepAnalyze
            : t.ai.progress.stepAnalyze
          : aiProgress.step === 'inpaint'
            ? isLocal
              ? t.ai.progress.localStepInpaint
              : t.ai.progress.stepInpaint
            : aiProgress.step === 'assemble'
              ? isLocal
                ? t.ai.progress.localStepAssemble
                : t.ai.progress.stepAssemble
              : aiProgress.step === 'restyle'
                ? t.ai.progress.stepRestyle
                : aiProgress.step === 'done'
                  ? isLocal
                    ? t.ai.progress.localDone
                    : t.ai.progress.stepDone
                  : aiProgress.errorMessage || t.ai.progress.fallbackDesc;

  const steps = isOcrTap
    ? ([
        { id: 'ocr', label: t.ai.progress.ocrTapStepRead },
        { id: 'inpaint', label: t.ai.progress.ocrTapStepErase },
      ] as const)
    : isLocal
      ? ([
          { id: 'ocr', label: t.ai.progress.localStepOcr },
          { id: 'analyze', label: t.ai.progress.localStepAnalyze },
          { id: 'inpaint', label: t.ai.progress.localStepInpaint },
          { id: 'assemble', label: t.ai.progress.localStepAssemble },
        ] as const)
      : ([
          { id: 'analyze', label: t.ai.progress.stepAnalyze },
          { id: 'inpaint', label: t.ai.progress.stepInpaint },
          { id: 'assemble', label: t.ai.progress.stepAssemble },
        ] as const);

  const activeOrder = isOcrTap
    ? aiProgress.step === 'ocr'
      ? 0
      : aiProgress.step === 'inpaint'
        ? 1
        : 2
    : isLocal
      ? aiProgress.step === 'ocr'
        ? 0
        : aiProgress.step === 'analyze'
          ? 1
          : aiProgress.step === 'inpaint'
            ? 2
            : aiProgress.step === 'assemble'
              ? 3
              : aiProgress.step === 'done'
                ? 4
                : -1
      : aiProgress.step === 'analyze'
        ? 0
        : aiProgress.step === 'inpaint'
          ? 1
          : aiProgress.step === 'assemble'
            ? 2
            : aiProgress.step === 'done'
              ? 3
              : -1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#151923] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                isError
                  ? 'bg-amber-500/15 text-amber-400'
                  : isDone
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : isOcrTap
                      ? 'bg-sky-500/15 text-sky-400'
                      : isLocal
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-indigo-500/15 text-indigo-400'
              }`}
            >
              {isError ? (
                <AlertCircle className="h-6 w-6" />
              ) : isDone ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : isOcrTap ? (
                <ScanText className="h-6 w-6 animate-pulse" />
              ) : isLocal ? (
                <Cpu className="h-6 w-6 animate-pulse" />
              ) : (
                <Sparkles className="h-6 w-6 animate-pulse" />
              )}
            </div>
            <h3 className="studio-heading text-base font-bold text-white">
              {isError
                ? t.ai.progress.fallbackTitle
                : isOcrTap
                  ? t.ai.progress.ocrTapTitle
                  : isLocal
                    ? t.ai.progress.localTitle
                    : t.ai.progress.title}
            </h3>
          </div>
          {(isError || isDone) && (
            <button
              type="button"
              onClick={closeAiProgress}
              aria-label={t.common.close}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="mt-4 text-sm text-slate-200">{stepLabel}</p>

        {!isError && aiProgress.step !== 'restyle' && (
          <div className="mt-5 space-y-2.5">
            {steps.map((s, idx) => {
              const completed = activeOrder > idx;
              const current = activeOrder === idx;
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                    completed
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                      : current
                        ? isOcrTap
                          ? 'border-sky-500/50 bg-sky-500/15 text-white'
                          : isLocal
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-white'
                            : 'border-indigo-500/50 bg-indigo-500/15 text-white'
                        : 'border-slate-800 bg-[#10141c] text-slate-500'
                  }`}
                >
                  {completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : current ? (
                    <Loader2
                      className={`h-4 w-4 shrink-0 animate-spin ${
                        isOcrTap
                          ? 'text-sky-400'
                          : isLocal
                            ? 'text-emerald-400'
                            : 'text-indigo-400'
                      }`}
                    />
                  ) : (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-700" />
                  )}
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {aiProgress.step === 'restyle' && (
          <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 text-xs text-indigo-200">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t.ai.progress.stepRestyle}</span>
          </div>
        )}

        {isError && (
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                closeAiProgress();
                void runLocalAutoDecomposeAction();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Zap className="h-4 w-4" />
              {t.ai.localAutoTitle}
            </button>
            <button
              type="button"
              onClick={() => {
                closeAiProgress();
                setToolMode('extract-rect');
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Scissors className="h-4 w-4" />
              {t.ai.progress.tryManualExtract}
            </button>
            <button
              type="button"
              onClick={() => {
                closeAiProgress();
                setSettingsModalOpen(true);
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#1c2331] px-4 py-2.5 text-sm font-medium text-slate-200 hover:text-white"
            >
              <Settings className="h-4 w-4 text-amber-400" />
              {t.ai.progress.openSettings}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
