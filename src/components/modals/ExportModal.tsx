'use client';

import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Loader2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import {
  exportProjectAsBackup,
  exportProjectAsJpeg,
  exportProjectAsPdf,
} from '@/lib/exporter';
import { getSafeExportScale } from '@/lib/memoryGuard';
import type { ExportScale, JpegQualityPreset, PdfPageFormat } from '@/types/export';

export function ExportModal() {
  const { t } = useTranslation();
  const open = useStudioStore((s) => s.exportModalOpen);
  const setOpen = useStudioStore((s) => s.setExportModalOpen);
  const setCanvaModalOpen = useStudioStore((s) => s.setCanvaModalOpen);
  const project = useStudioStore((s) => s.activeProject);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [tab, setTab] = useState<'jpeg' | 'pdf' | 'backup'>('jpeg');
  const [filename, setFilename] = useState('');
  const [jpegQuality, setJpegQuality] = useState<JpegQualityPreset>(0.95);
  const [scale, setScale] = useState<ExportScale>(2);
  const [pdfFormat, setPdfFormat] = useState<PdfPageFormat>('fit');
  const [pdfMargin, setPdfMargin] = useState<number>(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open && project) {
      setFilename(project.name);
    }
  }, [open, project]);

  if (!open || !project) return null;

  const safeMetrics = getSafeExportScale(project.width, project.height, scale);

  const handleExport = async () => {
    setExporting(true);
    try {
      if (tab === 'jpeg') {
        await exportProjectAsJpeg(project, {
          filename: filename || project.name,
          quality: jpegQuality,
          scale,
        });
        pushToast(t.toast.exportedJpeg, 'success');
      } else if (tab === 'pdf') {
        await exportProjectAsPdf(project, {
          filename: filename || project.name,
          format: pdfFormat,
          marginMm: pdfMargin,
          scale,
        });
        pushToast(t.toast.exportedPdf, 'success');
      } else {
        await exportProjectAsBackup(project, filename || project.name);
        pushToast(t.toast.exportedBackup, 'success');
      }
      setOpen(false);
    } catch {
      pushToast(t.errors.exportFailed, 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-700 bg-[#151923] shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="studio-heading text-base font-bold text-white sm:text-lg">
              {t.export.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{t.export.subtitle}</p>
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

        {/* Format Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-slate-800 bg-[#11151d] p-2">
          <button
            type="button"
            onClick={() => setTab('jpeg')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition ${
              tab === 'jpeg'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <FileImage className="h-4 w-4" />
            <span className="truncate">{t.export.tabJpeg}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('pdf')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition ${
              tab === 'pdf'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span className="truncate">{t.export.tabPdf}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('backup')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition ${
              tab === 'backup'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Archive className="h-4 w-4" />
            <span className="truncate">{t.export.tabBackup}</span>
          </button>
        </div>

        {/* Body */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {/* File Name */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {t.export.filename}
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#0e1118] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>

          {tab === 'jpeg' && (
            <>
              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-300">
                  {t.export.quality}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { val: 0.85, label: t.export.qualities.standard },
                      { val: 0.95, label: t.export.qualities.high },
                      { val: 1.0, label: t.export.qualities.max },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() => setJpegQuality(item.val)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        jpegQuality === item.val
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700/80 bg-[#1a202d] text-slate-300 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-300">
                  {t.export.scale}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScale(s)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        scale === s
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700/80 bg-[#1a202d] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.export.scales[String(s) as '1' | '2' | '3']}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0f131b] p-3.5 text-xs text-slate-300">
                <div className="flex items-center justify-between">
                  <span>{t.export.outputResolution}</span>
                  <span className="font-mono font-semibold text-amber-300">
                    {safeMetrics.outputWidth} × {safeMetrics.outputHeight} px
                  </span>
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-400">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>{t.export.mobileSafetyNote}</span>
                </p>
              </div>
            </>
          )}

          {tab === 'pdf' && (
            <>
              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-300">
                  {t.export.pdfFormat}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['fit', 'a4-portrait', 'a4-landscape', 'square'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setPdfFormat(fmt)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        pdfFormat === fmt
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700/80 bg-[#1a202d] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.export.pdfFormats[fmt]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label className="font-semibold text-slate-300">{t.export.pdfMargin}</label>
                  <span className="font-mono text-amber-300">
                    {pdfMargin} {t.common.mm}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={pdfMargin}
                  onChange={(e) => setPdfMargin(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-300">
                  {t.export.scale}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScale(s)}
                      className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        scale === s
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-700/80 bg-[#1a202d] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.export.scales[String(s) as '1' | '2' | '3']}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{t.export.pdfDpiNote}</span>
              </div>
            </>
          )}

          {tab === 'backup' && (
            <div className="rounded-xl border border-slate-700/80 bg-[#10141d] p-4 text-sm text-slate-300">
              <p>{t.export.backupDesc}</p>
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="pb-safe flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#121620] px-5 py-3.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              setOpen(false);
              setCanvaModalOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-95"
          >
            <span>{t.nav.sendToCanva} (.pptx)</span>
          </button>
          <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => setOpen(false)}
            className="min-h-[44px] rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-white"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:opacity-60"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.export.exporting}
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                {tab === 'jpeg'
                  ? t.export.downloadJpeg
                  : tab === 'pdf'
                    ? t.export.downloadPdf
                    : t.export.downloadBackup}
              </>
            )}
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
