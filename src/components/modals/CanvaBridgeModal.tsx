'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Info,
  Layers,
  Link2,
  Loader2,
  LogOut,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { buildLayeredPptxBlob, downloadProjectAsCanvaPptx } from '@/lib/pptxExporter';
import { getAssetFromDb } from '@/lib/db';
import { sanitizeFilename } from '@/lib/exporter';
import type { ImageLayer } from '@/types/project';

interface CanvaStatus {
  loading: boolean;
  staticMode: boolean;
  configured: boolean;
  connected: boolean;
  redirectUri?: string;
}

interface CanvaResultLink {
  designId: string;
  title: string;
  editUrl: string;
  viewUrl?: string;
  mode: string;
}

export function CanvaBridgeModal() {
  const { t, lang } = useTranslation();
  const open = useStudioStore((s) => s.canvaModalOpen);
  const setOpen = useStudioStore((s) => s.setCanvaModalOpen);
  const project = useStudioStore((s) => s.activeProject);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [status, setStatus] = useState<CanvaStatus>({
    loading: true,
    staticMode: process.env.NEXT_PUBLIC_STATIC_MODE === 'true',
    configured: false,
    connected: false,
  });

  const [busyMode, setBusyMode] = useState<null | 'magic' | 'pptx-api' | 'pptx-download'>(null);
  const [resultLink, setResultLink] = useState<CanvaResultLink | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const refreshStatus = async () => {
    if (process.env.NEXT_PUBLIC_STATIC_MODE === 'true') {
      setStatus({ loading: false, staticMode: true, configured: false, connected: false });
      return;
    }
    try {
      const res = await fetch('/api/canva/status', { cache: 'no-store' });
      if (!res.ok) {
        setStatus({ loading: false, staticMode: true, configured: false, connected: false });
        return;
      }
      const data = (await res.json()) as {
        configured: boolean;
        connected: boolean;
        redirectUri?: string;
      };
      setStatus({
        loading: false,
        staticMode: false,
        configured: Boolean(data.configured),
        connected: Boolean(data.connected),
        redirectUri: data.redirectUri,
      });
    } catch {
      setStatus({ loading: false, staticMode: true, configured: false, connected: false });
    }
  };

  useEffect(() => {
    if (open) {
      setErrorBanner(null);
      void refreshStatus();
    }
  }, [open]);

  if (!open) return null;

  const handleDisconnect = async () => {
    await fetch('/api/canva/disconnect', { method: 'POST' }).catch(() => undefined);
    setStatus((s) => ({ ...s, connected: false }));
    setResultLink(null);
    pushToast(t.toast.canvaDisconnected, 'info');
  };

  const handleSendToCanva = async (mode: 'magic-layers' | 'layered-pptx') => {
    if (!project) {
      pushToast(t.canva.openProjectFirst, 'warning');
      return;
    }

    setErrorBanner(null);
    setResultLink(null);
    setBusyMode(mode === 'magic-layers' ? 'magic' : 'pptx-api');

    try {
      const form = new FormData();
      form.set('mode', mode);
      form.set('title', project.name);

      if (mode === 'magic-layers') {
        const bgLayer = project.layers.find(
          (l): l is ImageLayer => l.type === 'background' || l.type === 'image'
        );
        const sourceId = project.sourceAssetId || bgLayer?.assetId;
        if (!sourceId) {
          setErrorBanner(t.errors.noSourceImage);
          return;
        }
        const asset = await getAssetFromDb(sourceId);
        if (!asset) {
          setErrorBanner(t.errors.noSourceImage);
          return;
        }
        const ext = asset.mimeType === 'image/jpeg' ? 'jpg' : 'png';
        form.set(
          'file',
          new File([asset.blob], `${sanitizeFilename(project.name)}.${ext}`, {
            type: asset.mimeType,
          })
        );
      } else {
        const pptxBlob = await buildLayeredPptxBlob(project);
        form.set(
          'file',
          new File([pptxBlob], `${sanitizeFilename(project.name)}.pptx`, {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          })
        );
      }

      const res = await fetch('/api/canva/send-to-canva', {
        method: 'POST',
        body: form,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        designId?: string;
        title?: string;
        editUrl?: string;
        viewUrl?: string;
        mode?: string;
        messageTh?: string;
        messageEn?: string;
      };

      if (!res.ok || !payload.editUrl) {
        const errMsg =
          lang === 'th'
            ? payload.messageTh || t.errors.exportFailed
            : payload.messageEn || t.errors.exportFailed;
        setErrorBanner(errMsg);
        if (res.status === 401) {
          setStatus((s) => ({ ...s, connected: false }));
        }
        return;
      }

      setResultLink({
        designId: payload.designId || '',
        title: payload.title || project.name,
        editUrl: payload.editUrl,
        viewUrl: payload.viewUrl,
        mode: payload.mode || mode,
      });
      pushToast(t.toast.canvaSentSuccess, 'success');
    } catch {
      setErrorBanner(t.errors.exportFailed);
    } finally {
      setBusyMode(null);
    }
  };

  const handleDownloadPptx = async () => {
    if (!project) {
      pushToast(t.canva.openProjectFirst, 'warning');
      return;
    }
    setErrorBanner(null);
    setBusyMode('pptx-download');
    try {
      await downloadProjectAsCanvaPptx(project);
      pushToast(t.toast.exportedPptx, 'success');
    } catch {
      setErrorBanner(t.errors.exportFailed);
    } finally {
      setBusyMode(null);
    }
  };

  const canvaApiReady = !status.staticMode && status.configured && status.connected;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-700 bg-[#151923] shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 text-white shadow-lg shadow-violet-500/25">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="studio-heading text-base font-bold text-white sm:text-lg">
                {t.canva.title}
              </h2>
              <p className="text-xs text-slate-400">{t.canva.subtitle}</p>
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

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {/* Canva OAuth Connection Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#10141d] p-4">
            {status.loading ? (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                <span>{t.common.loading}</span>
              </div>
            ) : status.configured ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      status.connected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-xs font-semibold text-white">
                    {status.connected ? t.canva.statusConnected : t.canva.statusNotConnected}
                  </span>
                </div>
                {status.connected ? (
                  <button
                    type="button"
                    onClick={() => void handleDisconnect()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181f2c] px-3 text-xs font-medium text-slate-300 hover:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.canva.disconnectBtn}</span>
                  </button>
                ) : (
                  <a
                    href="/api/canva/auth"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95"
                  >
                    <Link2 className="h-4 w-4" />
                    <span>{t.canva.connectBtn}</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2 text-amber-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{t.canva.statusStaticNotice}</span>
                </div>
                <details className="rounded-xl border border-slate-800 bg-[#0c1017] p-3 text-slate-300">
                  <summary className="cursor-pointer font-semibold text-cyan-300">
                    {t.canva.setupGuideTitle}
                  </summary>
                  <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
                    <p>{t.canva.setupStep1}</p>
                    <p>{t.canva.setupStep2}</p>
                    <p>{t.canva.setupStep3}</p>
                  </div>
                </details>
              </div>
            )}
          </div>

          {/* Success Result Card with Direct Canva Edit Link */}
          {resultLink && (
            <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <h3 className="studio-heading text-sm font-bold text-white">
                  {t.canva.resultTitle}
                </h3>
              </div>
              <p className="mt-1 text-xs text-emerald-100/90">{t.canva.resultDesc}</p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <a
                  href={resultLink.editUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:opacity-95"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>{t.canva.openInCanva}</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(resultLink.editUrl).catch(() => undefined);
                    pushToast(t.toast.canvaLinkCopied, 'success');
                  }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-[#142220] px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                >
                  <Copy className="h-4 w-4" />
                  <span>{t.canva.copyLink}</span>
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorBanner && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              {errorBanner}
            </div>
          )}

          {/* Action 1: Direct Canva Magic Layers Import (OAuth API) */}
          <div className="rounded-2xl border border-violet-500/35 bg-gradient-to-br from-violet-500/15 via-[#151a28] to-[#111520] p-4">
            <div className="flex items-center gap-2 text-violet-300">
              <Sparkles className="h-4 w-4" />
              <h3 className="studio-heading text-xs font-bold text-white sm:text-sm">
                {t.canva.modeMagicTitle}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-300">{t.canva.modeMagicDesc}</p>
            <button
              type="button"
              disabled={!canvaApiReady || !project || busyMode !== null}
              onClick={() => void handleSendToCanva('magic-layers')}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/20 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyMode === 'magic' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.canva.sendingMagic}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>{t.canva.modeMagicBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Action 2: Push Easy edits Photo Layers to Canva via API (.pptx import) */}
          <div className="rounded-2xl border border-cyan-500/30 bg-[#101520] p-4">
            <div className="flex items-center gap-2 text-cyan-300">
              <Layers className="h-4 w-4" />
              <h3 className="studio-heading text-xs font-bold text-white sm:text-sm">
                {t.canva.modePptxApiTitle}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-400">{t.canva.modePptxApiDesc}</p>
            <button
              type="button"
              disabled={!canvaApiReady || !project || busyMode !== null}
              onClick={() => void handleSendToCanva('layered-pptx')}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyMode === 'pptx-api' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.canva.sendingPptx}</span>
                </>
              ) : (
                <>
                  <ExternalLink className="h-4 w-4" />
                  <span>{t.canva.modePptxApiBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Action 3: Always-Available Instant Layered .pptx Download (Works on GitHub Pages too!) */}
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
            <div className="flex items-center gap-2 text-amber-300">
              <Download className="h-4 w-4" />
              <h3 className="studio-heading text-xs font-bold text-white sm:text-sm">
                {t.canva.modePptxDownloadTitle}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-300">{t.canva.modePptxDownloadDesc}</p>
            <button
              type="button"
              disabled={!project || busyMode !== null}
              onClick={() => void handleDownloadPptx()}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
            >
              {busyMode === 'pptx-download' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.canva.downloadingPptx}</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>{t.canva.modePptxDownloadBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
