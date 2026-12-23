'use client';

import React, { useEffect } from 'react';
import { CheckCircle2, Info, Loader2, X, AlertTriangle } from 'lucide-react';
import { I18nProvider, useTranslation } from '@/i18n';
import { useStudioStore } from '@/store/useStudioStore';
import { CanvaBridgeHome } from './bridge/CanvaBridgeHome';
import { ProjectsDashboard } from './dashboard/ProjectsDashboard';
import { StudioWorkspace } from './workspace/StudioWorkspace';
import { ExportModal } from './modals/ExportModal';
import { CanvaBridgeModal } from './modals/CanvaBridgeModal';
import { SettingsModal } from './modals/SettingsModal';
import { AiProgressModal } from './modals/AiProgressModal';
import { StudioErrorBoundary } from './ErrorBoundary';

function StudioShell() {
  const { t } = useTranslation();
  const initialized = useStudioStore((s) => s.initialized);
  const view = useStudioStore((s) => s.view);
  const activeProject = useStudioStore((s) => s.activeProject);
  const initialize = useStudioStore((s) => s.initialize);
  const pushToast = useStudioStore((s) => s.pushToast);
  const setCanvaModalOpen = useStudioStore((s) => s.setCanvaModalOpen);
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);

  useEffect(() => {
    void initialize();
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
      navigator.serviceWorker.register(`${basePath}/sw.js`).catch(() => undefined);
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const canvaFlag = params.get('canva');
      if (canvaFlag) {
        if (canvaFlag === 'connected') {
          pushToast(t.toast.canvaConnected, 'success');
          setCanvaModalOpen(true);
        }
        params.delete('canva');
        const nextQuery = params.toString();
        const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    }
  }, [initialize, pushToast, setCanvaModalOpen, t.toast.canvaConnected]);

  if (!initialized) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0e1015] text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
        <p className="studio-heading text-sm font-medium">{t.common.loading}</p>
      </div>
    );
  }

  return (
    <>
      {view === 'workspace' && activeProject ? (
        <StudioWorkspace />
      ) : view === 'dashboard' ? (
        <ProjectsDashboard />
      ) : (
        <CanvaBridgeHome />
      )}

      {/* Global Modals wrapped in isolated Error Boundaries */}
      <StudioErrorBoundary sectionName="ExportModal">
        <ExportModal />
      </StudioErrorBoundary>
      <StudioErrorBoundary sectionName="CanvaBridgeModal">
        <CanvaBridgeModal />
      </StudioErrorBoundary>
      <StudioErrorBoundary sectionName="SettingsModal">
        <SettingsModal />
      </StudioErrorBoundary>
      <StudioErrorBoundary sectionName="AiProgressModal">
        <AiProgressModal />
      </StudioErrorBoundary>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed right-3 top-16 z-50 flex max-w-sm flex-col gap-2 sm:right-5">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
                toast.tone === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                  : toast.tone === 'error'
                    ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                    : toast.tone === 'warning'
                      ? 'border-amber-500/40 bg-amber-950/90 text-amber-100'
                      : 'border-slate-700 bg-[#151a25]/95 text-slate-100'
              }`}
            >
              {toast.tone === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : toast.tone === 'error' || toast.tone === 'warning' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-sky-400" />
              )}
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function StudioApp() {
  return (
    <I18nProvider>
      <StudioShell />
    </I18nProvider>
  );
}
