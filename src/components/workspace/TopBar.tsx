'use client';

import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Hand,
  Layers,
  Loader2,
  Magnet,
  Maximize2,
  MousePointer2,
  Redo2,
  ScanText,
  Settings,
  Undo2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';

export function TopBar() {
  const { t, lang, setLang } = useTranslation();

  const project = useStudioStore((s) => s.activeProject);
  const saveStatus = useStudioStore((s) => s.saveStatus);
  const historyPast = useStudioStore((s) => s.historyPast);
  const historyFuture = useStudioStore((s) => s.historyFuture);
  const stageScale = useStudioStore((s) => s.stageScale);
  const stagePos = useStudioStore((s) => s.stagePos);
  const snapEnabled = useStudioStore((s) => s.settings.snapEnabled);
  const toolMode = useStudioStore((s) => s.toolMode);

  const goToDashboard = useStudioStore((s) => s.goToDashboard);
  const renameProject = useStudioStore((s) => s.renameProject);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const setStageView = useStudioStore((s) => s.setStageView);
  const requestZoomFit = useStudioStore((s) => s.requestZoomFit);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const setExportModalOpen = useStudioStore((s) => s.setExportModalOpen);
  const setCanvaModalOpen = useStudioStore((s) => s.setCanvaModalOpen);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const setToolMode = useStudioStore((s) => s.setToolMode);
  const runLocalAutoDecomposeAction = useStudioStore((s) => s.runLocalAutoDecomposeAction);

  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');

  if (!project) return null;

  const zoomPercent = Math.round(stageScale * 100);

  const adjustZoom = (delta: number) => {
    const next = Math.max(0.15, Math.min(3.5, Number((stageScale + delta).toFixed(2))));
    setStageView(next, stagePos);
  };

  return (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#131721] px-2.5 sm:px-4">
      {/* Left: Back + Brand + Editable Project Title */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={() => void goToDashboard()}
          title={t.nav.backToProjects}
          aria-label={t.nav.backToProjects}
          className="inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-[#191f2d] px-2.5 text-xs font-medium text-slate-200 transition hover:border-amber-500/60 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden xl:inline">{t.nav.myProjects}</span>
        </button>

        <div className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 via-pink-500 to-indigo-500 lg:flex">
          <Layers className="h-4 w-4 text-white" />
        </div>

        {/* Project Name (Desktop inline edit) */}
        <div className="hidden min-w-0 max-w-[200px] sm:block lg:max-w-[240px]">
          {editingTitle ? (
            <input
              type="text"
              autoFocus
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={() => {
                if (draftTitle.trim()) void renameProject(project.id, draftTitle);
                setEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (draftTitle.trim()) void renameProject(project.id, draftTitle);
                  setEditingTitle(false);
                } else if (e.key === 'Escape') {
                  setEditingTitle(false);
                }
              }}
              className="w-full rounded-lg border border-amber-500 bg-[#0d1118] px-2.5 py-1 text-xs font-semibold text-white outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftTitle(project.name);
                setEditingTitle(true);
              }}
              title={project.name}
              className="block w-full truncate rounded-lg px-2 py-1 text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 sm:text-sm"
            >
              {project.name}
            </button>
          )}
        </div>

        {/* Undo / Redo */}
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#10141c] p-0.5">
          <button
            type="button"
            disabled={historyPast.length === 0}
            onClick={undo}
            title={t.nav.undo}
            aria-label={t.nav.undo}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={historyFuture.length === 0}
            onClick={redo}
            title={t.nav.redo}
            aria-label={t.nav.redo}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-200 transition hover:bg-slate-800 disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center: Desktop Select/Pan + Zoom + Smart Snap */}
      <div className="hidden items-center gap-2 lg:flex">
        <div className="flex items-center gap-0.5 rounded-xl border border-slate-800 bg-[#10141c] p-0.5">
          <button
            type="button"
            onClick={() => setToolMode('select')}
            title={t.nav.selectMode}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${
              toolMode === 'select'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <MousePointer2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setToolMode('pan')}
            title={t.nav.panMode}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${
              toolMode === 'pan'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Hand className="h-4 w-4" />
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#10141c] px-1.5 py-0.5">
          <button
            type="button"
            onClick={() => adjustZoom(-0.15)}
            title={t.nav.zoomOut}
            aria-label={t.nav.zoomOut}
            className="inline-flex h-9 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setStageView(1, stagePos)}
            title={t.nav.zoom100}
            className="min-w-[48px] rounded-lg px-1.5 py-1 font-mono text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.15)}
            title={t.nav.zoomIn}
            aria-label={t.nav.zoomIn}
            className="inline-flex h-9 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={requestZoomFit}
            title={t.nav.zoomFit}
            className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>{t.nav.zoomFit}</span>
          </button>
        </div>

        {/* Smart Snap Toggle */}
        <button
          type="button"
          onClick={() => void updateSettings({ snapEnabled: !snapEnabled })}
          title={t.nav.smartSnap}
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition ${
            snapEnabled
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
              : 'border-slate-800 bg-[#10141c] text-slate-400 hover:text-white'
          }`}
        >
          <Magnet className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{t.nav.smartSnap}</span>
        </button>

        {/* Quick One-Click Auto Split (No API) */}
        <button
          type="button"
          onClick={() => void runLocalAutoDecomposeAction()}
          title={t.ai.localAutoTitle}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
        >
          <Zap className="h-3.5 w-3.5 shrink-0" />
          <span>{t.ai.localAutoShort}</span>
        </button>

        {/* Quick Tap-to-Edit Text in Photo */}
        <button
          type="button"
          onClick={() =>
            setToolMode(toolMode === 'edit-image-text' ? 'select' : 'edit-image-text')
          }
          title={t.ai.editImageTextTitle}
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition ${
            toolMode === 'edit-image-text'
              ? 'border-sky-400 bg-sky-500 text-slate-950'
              : 'border-sky-500/45 bg-sky-500/15 text-sky-300 hover:bg-sky-500 hover:text-slate-950'
          }`}
        >
          <ScanText className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xl:inline">{t.ai.editImageTextShort}</span>
        </button>
      </div>

      {/* Right: Auto-save status, TH|EN, AI Settings, Export */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Auto-saved Status Badge */}
        <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-800 bg-[#10141c] px-2.5 py-1 text-[11px] font-medium text-slate-300 xl:flex">
          {saveStatus === 'saving' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              <span>{t.nav.saving}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>{t.nav.autoSaved}</span>
            </>
          )}
        </div>

        {/* TH | EN Switcher */}
        <div
          className="flex items-center rounded-xl border border-slate-700/80 bg-[#191f2d] p-0.5"
          role="group"
          aria-label={t.nav.languageLabel}
        >
          <button
            type="button"
            onClick={() => setLang('th')}
            className={`min-h-[36px] min-w-[36px] rounded-lg px-2 text-xs font-semibold transition ${
              lang === 'th' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            TH
          </button>
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`min-h-[36px] min-w-[36px] rounded-lg px-2 text-xs font-semibold transition ${
              lang === 'en' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            EN
          </button>
        </div>

        {/* AI Settings */}
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          title={t.nav.aiSettings}
          aria-label={t.nav.aiSettings}
          className="hidden h-11 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#191f2d] px-3 text-xs font-medium text-slate-200 transition hover:border-amber-500/60 hover:text-white md:inline-flex"
        >
          <Settings className="h-4 w-4 text-amber-400" />
          <span className="hidden 2xl:inline">{t.nav.aiSettings}</span>
        </button>

        {/* Send to Canva CTA */}
        <button
          type="button"
          onClick={() => setCanvaModalOpen(true)}
          title={t.nav.sendToCanva}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:opacity-95 active:scale-[0.98] sm:px-3.5"
        >
          <Layers className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">{t.nav.sendToCanva}</span>
          <span className="sm:hidden">Canva</span>
        </button>

        {/* Export Primary CTA */}
        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 shadow-md shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.98] sm:px-4 sm:text-sm"
        >
          <Download className="h-4 w-4" />
          <span>{t.nav.export}</span>
        </button>
      </div>
    </header>
  );
}
