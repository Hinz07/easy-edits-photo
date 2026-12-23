'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';

export function SettingsModal() {
  const { t } = useTranslation();
  const open = useStudioStore((s) => s.settingsModalOpen);
  const setOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const settings = useStudioStore((s) => s.settings);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [apiKey, setApiKey] = useState(settings.geminiApiKey);
  const [visionModel, setVisionModel] = useState(settings.geminiVisionModel);
  const [imageModel, setImageModel] = useState(settings.geminiImageModel);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (open) {
      setApiKey(settings.geminiApiKey);
      setVisionModel(settings.geminiVisionModel);
      setImageModel(settings.geminiImageModel);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSave = async () => {
    await updateSettings({
      geminiApiKey: apiKey.trim(),
      geminiVisionModel: visionModel.trim() || 'gemini-2.5-flash',
      geminiImageModel: imageModel.trim() || 'gemini-2.5-flash-image-preview',
    });
    pushToast(t.settings.savedToast, 'success');
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-700 bg-[#151923] shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="studio-heading text-base font-bold text-white">
                {t.settings.title}
              </h2>
              <p className="text-xs text-slate-400">{t.settings.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.common.close}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-200">
              {t.settings.apiKeyLabel}
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={t.settings.apiKeyPlaceholder}
                className="w-full rounded-xl border border-slate-700 bg-[#0e1118] py-2.5 pl-3.5 pr-12 text-sm text-white outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-white"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">{t.settings.apiKeyHint}</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-200">
              {t.settings.visionModelLabel}
            </label>
            <input
              type="text"
              value={visionModel}
              onChange={(e) => setVisionModel(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0e1118] px-3.5 py-2.5 font-mono text-xs text-slate-200 outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-200">
              {t.settings.imageModelLabel}
            </label>
            <input
              type="text"
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0e1118] px-3.5 py-2.5 font-mono text-xs text-slate-200 outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{t.settings.privacyNote}</span>
          </div>
        </div>

        <div className="pb-safe flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#121620] px-5 py-3.5">
          <button
            type="button"
            onClick={() => setApiKey('')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
          >
            <Trash2 className="h-4 w-4" />
            {t.settings.clearKey}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-white"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              className="min-h-[44px] rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              {t.settings.saveSettings}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
