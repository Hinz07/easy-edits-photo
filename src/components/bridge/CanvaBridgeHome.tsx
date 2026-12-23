'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import {
  prepareWorkingImageProxy,
  loadImageFromBlob,
  disposeCanvas,
  createThumbnailFromCanvas,
} from '@/lib/memoryGuard';
import {
  runLocalAutoDecompose,
  type LocalDecomposeSensitivity,
} from '@/lib/localAutoDecompose';
import { buildLayeredPptxBlob, downloadProjectAsCanvaPptx } from '@/lib/pptxExporter';
import { createDemoProjectInDb } from '@/lib/demoProject';
import { renderProjectToOffscreenCanvas, sanitizeFilename } from '@/lib/exporter';
import { generateId, saveAssetToDb, saveProjectToDb } from '@/lib/db';
import {
  createDefaultAdjustments,
  type ColorZoneLayer,
  type ImageLayer,
  type Project,
  type TextLayer,
} from '@/types/project';

interface CanvaAuthStatus {
  loading: boolean;
  staticMode: boolean;
  configured: boolean;
  connected: boolean;
}

interface BridgeResult {
  project: Project;
  objectCount: number;
  textCount: number;
  pptxBlob?: Blob;
  canvaEditUrl?: string;
  canvaMode?: 'magic-layers' | 'layered-pptx';
}

const VERCEL_DEPLOY_URL =
  'https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FHinz07%2Feasy-edits-photo&env=CANVA_CLIENT_ID,CANVA_CLIENT_SECRET&project-name=easy-edits-photo';

export function CanvaBridgeHome() {
  const { t, lang, setLang } = useTranslation();

  const projects = useStudioStore((s) => s.projects);
  const goToDashboard = useStudioStore((s) => s.goToDashboard);
  const openProject = useStudioStore((s) => s.openProject);
  const pushToast = useStudioStore((s) => s.pushToast);
  const initialize = useStudioStore((s) => s.initialize);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [canvaStatus, setCanvaStatus] = useState<CanvaAuthStatus>({
    loading: true,
    staticMode: process.env.NEXT_PUBLIC_STATIC_MODE === 'true',
    configured: false,
    connected: false,
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [bridgeMode, setBridgeMode] = useState<'magic-layers' | 'local-pptx'>('local-pptx');
  const [sensitivity, setSensitivity] = useState<LocalDecomposeSensitivity>('balanced');

  const [workingStage, setWorkingStage] = useState<
    null | 'ocr' | 'analyze' | 'inpaint' | 'package' | 'canva'
  >(null);
  const [result, setResult] = useState<BridgeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check Canva OAuth backend status on mount
  useEffect(() => {
    let active = true;
    const checkCanva = async () => {
      if (process.env.NEXT_PUBLIC_STATIC_MODE === 'true') {
        if (active) {
          setCanvaStatus({ loading: false, staticMode: true, configured: false, connected: false });
        }
        return;
      }
      try {
        const res = await fetch('/api/canva/status', { cache: 'no-store' });
        if (!res.ok) throw new Error('no backend');
        const data = (await res.json()) as { configured: boolean; connected: boolean };
        if (active) {
          setCanvaStatus({
            loading: false,
            staticMode: false,
            configured: Boolean(data.configured),
            connected: Boolean(data.connected),
          });
          if (data.configured && data.connected) {
            setBridgeMode('magic-layers');
          }
        }
      } catch {
        if (active) {
          setCanvaStatus({ loading: false, staticMode: true, configured: false, connected: false });
        }
      }
    };
    void checkCanva();
    return () => {
      active = false;
    };
  }, []);

  // Revoke preview URL cleanly on change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleChooseFile = (file: File | undefined) => {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setResult(null);
    setErrorMsg(null);
  };

  const handleLoadSamplePoster = async () => {
    setErrorMsg(null);
    setWorkingStage('package');
    try {
      const demo = await createDemoProjectInDb(t);
      const { canvas } = await renderProjectToOffscreenCanvas(demo, 1);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob fail'))), 'image/jpeg', 0.94)
      );
      disposeCanvas(canvas);
      const sampleFile = new File([blob], 'sample-poster.jpg', { type: 'image/jpeg' });
      handleChooseFile(sampleFile);
    } catch {
      setErrorMsg(t.errors.invalidImage);
    } finally {
      setWorkingStage(null);
    }
  };

  const handleDisconnectCanva = async () => {
    await fetch('/api/canva/disconnect', { method: 'POST' }).catch(() => undefined);
    setCanvaStatus((s) => ({ ...s, connected: false }));
    setBridgeMode('local-pptx');
    pushToast(t.toast.canvaDisconnected, 'info');
  };

  const handleProcessAndBridge = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    setResult(null);

    const canUseCanvaApi =
      !canvaStatus.staticMode && canvaStatus.configured && canvaStatus.connected;

    try {
      // Prepare clean working proxy image
      const prepared = await prepareWorkingImageProxy(selectedFile);
      const projectId = generateId('proj');
      const now = Date.now();
      const baseTitle = selectedFile.name.replace(/\.[^.]+$/, '').trim() || 'Easy edits Photo';

      const sourceAssetId = generateId('asset');
      await saveAssetToDb({
        id: sourceAssetId,
        projectId,
        mimeType: prepared.mimeType,
        width: prepared.width,
        height: prepared.height,
        blob: prepared.blob,
        createdAt: now,
      });

      // PATH A: Direct Canva Magic Layers via connected Canva Account
      if (bridgeMode === 'magic-layers' && canUseCanvaApi) {
        setWorkingStage('canva');
        const form = new FormData();
        form.set('mode', 'magic-layers');
        form.set('title', baseTitle);
        form.set('file', selectedFile);

        const res = await fetch('/api/canva/send-to-canva', {
          method: 'POST',
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as {
          editUrl?: string;
          messageTh?: string;
          messageEn?: string;
        };

        if (!res.ok || !data.editUrl) {
          setErrorMsg(
            lang === 'th'
              ? data.messageTh || t.errors.exportFailed
              : data.messageEn || t.errors.exportFailed
          );
          setWorkingStage(null);
          return;
        }

        const bgLayer: ImageLayer = {
          id: generateId('layer'),
          name: t.layers.defaultNames.background,
          type: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 0,
          y: 0,
          width: prepared.width,
          height: prepared.height,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 0,
          assetId: sourceAssetId,
          naturalWidth: prepared.width,
          naturalHeight: prepared.height,
          adjustments: createDefaultAdjustments(),
        };

        const savedProject: Project = {
          id: projectId,
          name: baseTitle,
          width: prepared.width,
          height: prepared.height,
          backgroundColor: '#111319',
          sourceAssetId,
          thumbnailDataUrl: prepared.thumbnailDataUrl,
          globalMood: createDefaultAdjustments(),
          layers: [bgLayer],
          createdAt: now,
          updatedAt: now,
          schemaVersion: 1,
        };
        await saveProjectToDb(savedProject);
        await useStudioStore.getState().initialize();

        setResult({
          project: savedProject,
          objectCount: 0,
          textCount: 0,
          canvaEditUrl: data.editUrl,
          canvaMode: 'magic-layers',
        });
        pushToast(t.toast.canvaSentSuccess, 'success');
        setWorkingStage(null);
        return;
      }

      // PATH B: On-Device Auto Layer Split + Thai/EN OCR -> Layered .pptx -> (Canva API OR Direct Download!)
      setWorkingStage('ocr');
      const sourceImg = await loadImageFromBlob(prepared.blob);
      const decomposed = await runLocalAutoDecompose(sourceImg, sensitivity, (stage) => {
        if (stage === 'ocr') setWorkingStage('ocr');
        else if (stage === 'analyze') setWorkingStage('analyze');
        else setWorkingStage('inpaint');
      });

      setWorkingStage('package');

      const cleanBgAssetId = generateId('asset');
      await saveAssetToDb({
        id: cleanBgAssetId,
        projectId,
        mimeType: 'image/png',
        width: prepared.width,
        height: prepared.height,
        blob: decomposed.cleanBackgroundBlob,
        createdAt: now,
      });

      const cleanBgLayer: ImageLayer = {
        id: generateId('layer'),
        name: t.layers.defaultNames.autoCleanBg,
        type: 'background',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 0,
        y: 0,
        width: prepared.width,
        height: prepared.height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 0,
        assetId: cleanBgAssetId,
        naturalWidth: prepared.width,
        naturalHeight: prepared.height,
        adjustments: createDefaultAdjustments(),
      };

      const zoneLayer: ColorZoneLayer = {
        id: generateId('layer'),
        name: t.layers.defaultNames.colorZone,
        type: 'color-zone',
        visible: true,
        locked: false,
        opacity: 0.2,
        blendMode: 'soft-light',
        x: 0,
        y: 0,
        width: prepared.width,
        height: prepared.height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 1,
        points: [
          {
            id: generateId('zone'),
            label: t.zones.positions['top-left'],
            presetPosition: 'top-left',
            nx: 0.12,
            ny: 0.12,
            radius: 0.68,
            color: decomposed.cornerColors.topLeft,
            intensity: 0.3,
            temperature: 10,
            enabled: true,
          },
        ],
      };

      const liftedLayers: ImageLayer[] = [];
      let objIdx = 0;
      let panelIdx = 0;
      for (const el of decomposed.elements) {
        const elAssetId = generateId('asset');
        await saveAssetToDb({
          id: elAssetId,
          projectId,
          mimeType: 'image/png',
          width: el.bounds.width,
          height: el.bounds.height,
          blob: el.blob,
          createdAt: now,
        });
        const name =
          el.kind === 'panel'
            ? `${t.layers.defaultNames.autoPanel} ${++panelIdx}`
            : `${t.layers.defaultNames.autoObject} ${++objIdx}`;
        liftedLayers.push({
          id: generateId('layer'),
          name,
          type: 'image',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: Math.round(el.bounds.x),
          y: Math.round(el.bounds.y),
          width: Math.max(16, Math.round(el.bounds.width)),
          height: Math.max(16, Math.round(el.bounds.height)),
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 2 + liftedLayers.length,
          assetId: elAssetId,
          naturalWidth: el.bounds.width,
          naturalHeight: el.bounds.height,
          adjustments: createDefaultAdjustments(),
        });
      }

      const textLayers: TextLayer[] = decomposed.textBlocks.map((tb, idx) => ({
        id: generateId('layer'),
        name: tb.text.slice(0, 26),
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: Math.round(tb.bounds.x),
        y: Math.round(Math.max(0, tb.bounds.y - tb.fontSize * 0.14)),
        width: Math.max(100, Math.round(tb.bounds.width * 1.14)),
        height: Math.max(42, Math.round(tb.bounds.height * 1.28)),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 20 + idx,
        text: tb.text,
        fontFamily: tb.fontFamily,
        fontSize: tb.fontSize,
        fontWeight: tb.fontWeight,
        fontStyle: 'normal',
        fill: tb.fill,
        align: tb.align,
        letterSpacing: 0,
        lineHeight: 1.5,
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowEnabled: false,
        shadowColor: 'rgba(0,0,0,0.45)',
        shadowBlur: 8,
        shadowOffsetX: 0,
        shadowOffsetY: 2,
        badgeEnabled: false,
        badgeColor: '#000000',
        badgeOpacity: 0.75,
        badgePaddingX: 16,
        badgePaddingY: 8,
        badgeRadius: 12,
      }));

      const assembledProject: Project = {
        id: projectId,
        name: baseTitle,
        width: prepared.width,
        height: prepared.height,
        backgroundColor: '#111319',
        sourceAssetId,
        thumbnailDataUrl: prepared.thumbnailDataUrl,
        globalMood: createDefaultAdjustments(),
        layers: [cleanBgLayer, zoneLayer, ...liftedLayers, ...textLayers].map((l, idx) => ({
          ...l,
          zIndex: idx,
        })),
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      };

      // Update thumbnail from reconstructed project
      try {
        const { canvas } = await renderProjectToOffscreenCanvas(assembledProject, 1);
        assembledProject.thumbnailDataUrl = await createThumbnailFromCanvas(canvas, 420);
        disposeCanvas(canvas);
      } catch {
        // Keep original proxy thumbnail
      }

      await saveProjectToDb(assembledProject);
      // Refresh project list in store
      useStudioStore.setState((s) => ({
        projects: [assembledProject, ...s.projects.filter((p) => p.id !== assembledProject.id)],
      }));

      const pptxBlob = await buildLayeredPptxBlob(assembledProject);

      // If user is connected to Canva OAuth on Vercel, immediately import .pptx into Canva & return live edit_url!
      let canvaEditUrl: string | undefined;
      if (canUseCanvaApi) {
        setWorkingStage('canva');
        const form = new FormData();
        form.set('mode', 'layered-pptx');
        form.set('title', baseTitle);
        form.set(
          'file',
          new File([pptxBlob], `${sanitizeFilename(baseTitle)}.pptx`, {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          })
        );
        const res = await fetch('/api/canva/send-to-canva', { method: 'POST', body: form });
        const data = (await res.json().catch(() => ({}))) as {
          editUrl?: string;
          messageTh?: string;
          messageEn?: string;
        };
        if (res.ok && data.editUrl) {
          canvaEditUrl = data.editUrl;
          pushToast(t.toast.canvaSentSuccess, 'success');
        } else {
          setErrorMsg(
            lang === 'th'
              ? data.messageTh || t.errors.exportFailed
              : data.messageEn || t.errors.exportFailed
          );
        }
      } else {
        pushToast(t.toast.localDecomposeDone, 'success');
      }

      setResult({
        project: assembledProject,
        objectCount: liftedLayers.length,
        textCount: textLayers.length,
        pptxBlob,
        canvaEditUrl,
        canvaMode: 'layered-pptx',
      });
    } catch {
      setErrorMsg(t.errors.exportFailed);
    } finally {
      setWorkingStage(null);
      void initialize();
    }
  };

  const triggerDownloadResultPptx = () => {
    if (!result) return;
    if (result.pptxBlob) {
      const url = URL.createObjectURL(result.pptxBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilename(result.project.name)}.pptx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      pushToast(t.toast.exportedPptx, 'success');
    } else {
      void downloadProjectAsCanvaPptx(result.project);
    }
  };

  const canUseCanvaApi =
    !canvaStatus.staticMode && canvaStatus.configured && canvaStatus.connected;

  const stageText =
    workingStage === 'ocr'
      ? t.bridge.workingOcr
      : workingStage === 'analyze' || workingStage === 'inpaint'
        ? t.bridge.workingLayout
        : workingStage === 'package'
          ? t.bridge.workingPackage
          : workingStage === 'canva'
            ? t.bridge.workingSendCanva
            : '';

  return (
    <div className="min-h-dvh bg-[#0d1017] text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          handleChooseFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Minimal Studio-Grade Bridge Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#111520]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 shadow-lg shadow-violet-600/25">
              <Layers className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="studio-heading truncate text-base font-bold text-white sm:text-lg">
                {t.app.name}
              </h1>
              <p className="hidden text-xs text-cyan-300/90 sm:block">{t.bridge.badge}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Canva Connection Pill */}
            {canvaStatus.configured && (
              canvaStatus.connected ? (
                <button
                  type="button"
                  onClick={() => void handleDisconnectCanva()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="hidden sm:inline">{t.canva.statusConnected}</span>
                  <LogOut className="h-3.5 w-3.5 opacity-75" />
                </button>
              ) : (
                <a
                  href="/api/canva/auth"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3.5 text-xs font-bold text-white shadow-md hover:opacity-95"
                >
                  <Link2 className="h-4 w-4" />
                  <span>{t.canva.connectBtn}</span>
                </a>
              )
            )}

            {/* Switch to Full Studio Mode (optional) */}
            <button
              type="button"
              onClick={() => void goToDashboard()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#171d2b] px-3 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">{t.bridge.openStudioBtn}</span>
            </button>

            {/* TH | EN */}
            <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#171d2b] p-0.5">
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
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Clean Focused Hero */}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-1 text-xs font-semibold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" />
            {t.bridge.badge}
          </span>
          <h2 className="studio-heading mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {t.bridge.heroTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-400">
            {t.bridge.heroSubtitle}
          </p>
        </div>

        {/* Main Single-Card Bridge Workflow */}
        <section className="mt-7 overflow-hidden rounded-3xl border border-slate-800 bg-[#131824] shadow-2xl">
          {/* Step 1: Image Dropzone / Preview */}
          <div className="border-b border-slate-800/90 p-5 sm:p-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="studio-heading text-sm font-bold text-white">
                {t.bridge.step1Title}
              </h3>
              <button
                type="button"
                disabled={workingStage !== null}
                onClick={() => void handleLoadSamplePoster()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#1a2130] px-3 text-xs font-medium text-cyan-300 hover:border-cyan-500/50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t.bridge.trySampleImage}
              </button>
            </div>

            {!previewUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleChooseFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
                  isDragging
                    ? 'border-cyan-400 bg-cyan-500/10'
                    : 'border-slate-700 bg-[#0e121b] hover:border-cyan-500/70'
                }`}
              >
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 text-cyan-300 ring-1 ring-cyan-500/30">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <p className="studio-heading text-base font-semibold text-white">
                  {t.bridge.dropPlaceholder}
                </p>
                <p className="mt-1 text-xs text-slate-400">{t.bridge.dropHint}</p>
                <span className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-5 text-sm font-bold text-white shadow-lg">
                  <Upload className="h-4 w-4" />
                  {t.dashboard.uploadSourceImage}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-800 bg-[#0d1119] p-4 sm:flex-row">
                <div className="h-44 w-full shrink-0 overflow-hidden rounded-xl bg-[#090c12] sm:h-40 sm:w-40">
                  <img
                    src={previewUrl}
                    alt={selectedFile?.name || 'preview'}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex flex-1 flex-col items-center text-center sm:items-start sm:text-left">
                  <p className="studio-heading max-w-full truncate text-sm font-bold text-white">
                    {selectedFile?.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedFile ? `${Math.round(selectedFile.size / 1024)} KB` : ''}
                  </p>
                  <button
                    type="button"
                    disabled={workingStage !== null}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181f2d] px-3.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t.bridge.changeImage}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Engine Choice + Run Action */}
          <div className="p-5 sm:p-7">
            <h3 className="studio-heading mb-3 text-sm font-bold text-white">
              {t.bridge.step2Title}
            </h3>

            <div className="grid gap-3 sm:grid-cols-2">
              {/* Option A: Canva Magic Layers (OAuth) */}
              <button
                type="button"
                onClick={() => setBridgeMode('magic-layers')}
                className={`rounded-2xl border p-4 text-left transition ${
                  bridgeMode === 'magic-layers'
                    ? 'border-violet-400 bg-violet-500/15'
                    : 'border-slate-800 bg-[#0f141e] hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300">
                    <Sparkles className="h-4 w-4" />
                    Canva Magic Layers
                  </span>
                  {canUseCanvaApi && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {t.canva.statusConnected}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs font-semibold text-white">
                  {t.bridge.optionMagicTitle}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">{t.bridge.optionMagicDesc}</p>
              </button>

              {/* Option B: On-Device Layer Split + Thai/EN OCR -> Layered .pptx */}
              <button
                type="button"
                onClick={() => setBridgeMode('local-pptx')}
                className={`rounded-2xl border p-4 text-left transition ${
                  bridgeMode === 'local-pptx'
                    ? 'border-cyan-400 bg-cyan-500/15'
                    : 'border-slate-800 bg-[#0f141e] hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                    <Cpu className="h-4 w-4" />
                    {t.ai.localAutoBadge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-white">
                  {t.bridge.optionLocalPptxTitle}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">{t.bridge.optionLocalPptxDesc}</p>
              </button>
            </div>

            {/* Sensitivity controls when local-pptx selected */}
            {bridgeMode === 'local-pptx' && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0e121b] px-3.5 py-2.5">
                <span className="text-xs font-medium text-slate-300">
                  {t.ai.localSensitivity}
                </span>
                <div className="flex items-center gap-1">
                  {(['coarse', 'balanced', 'detailed'] as LocalDecomposeSensitivity[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSensitivity(lvl)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                        sensitivity === lvl
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-[#171e2c] text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.ai.sensitivities[lvl]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Notice if Magic Layers selected while Canva OAuth isn't connected yet */}
            {bridgeMode === 'magic-layers' && !canUseCanvaApi && (
              <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                {canvaStatus.configured ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t.bridge.canvaNeedConnectHint}</span>
                    <a
                      href="/api/canva/auth"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 px-3.5 font-bold text-white"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {t.canva.connectBtn}
                    </a>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p>{t.canva.statusStaticNotice}</p>
                    <a
                      href={VERCEL_DEPLOY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-950 hover:bg-slate-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t.bridge.deployVercelBtn}
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Primary Big Action Button */}
            <button
              type="button"
              disabled={
                !selectedFile ||
                workingStage !== null ||
                (bridgeMode === 'magic-layers' && !canUseCanvaApi)
              }
              onClick={() => void handleProcessAndBridge()}
              className="mt-5 inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-500 to-violet-600 px-6 py-3.5 text-sm font-bold text-white shadow-xl shadow-violet-600/25 transition hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 sm:text-base"
            >
              {workingStage ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{stageText}</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>
                    {canUseCanvaApi
                      ? t.bridge.runBridgeCanvaBtn
                      : t.bridge.runBridgePptxBtn}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {errorMsg && (
              <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* RESULT CARD */}
            {result && (
              <div className="mt-6 rounded-2xl border border-emerald-500/45 bg-gradient-to-br from-emerald-500/15 via-[#132024] to-[#101622] p-5">
                <div className="flex items-center gap-2.5 text-emerald-300">
                  <CheckCircle2 className="h-6 w-6 shrink-0" />
                  <h4 className="studio-heading text-base font-bold text-white">
                    {t.bridge.resultReadyTitle}
                  </h4>
                </div>

                {result.canvaMode !== 'magic-layers' && (
                  <p className="mt-2 text-xs text-emerald-100/90">
                    {t.bridge.resultLayersSummary}{' '}
                    <strong className="text-white">{result.objectCount}</strong>{' '}
                    {t.bridge.resultObjectsLabel} •{' '}
                    <strong className="text-white">{result.textCount}</strong>{' '}
                    {t.bridge.resultTextsLabel} •{' '}
                    <strong className="text-white">1</strong> {t.bridge.resultBgLabel}
                  </p>
                )}

                {result.canvaEditUrl ? (
                  <>
                    <p className="mt-1.5 text-xs text-slate-300">{t.canva.resultDesc}</p>
                    <div className="mt-4 flex flex-wrap gap-2.5">
                      <a
                        href={result.canvaEditUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-5 text-sm font-bold text-white shadow-lg hover:opacity-95"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>{t.canva.openInCanva}</span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(result.canvaEditUrl || '')
                            .catch(() => undefined);
                          pushToast(t.toast.canvaLinkCopied, 'success');
                        }}
                        className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-[#142220] px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <Copy className="h-4 w-4" />
                        <span>{t.canva.copyLink}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-xs text-slate-300">{t.bridge.pptxReadyGuide}</p>
                    <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={triggerDownloadResultPptx}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
                      >
                        <Download className="h-4 w-4" />
                        <span>{t.bridge.downloadPptxBtn}</span>
                      </button>
                      <a
                        href="https://www.canva.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 text-sm font-bold text-white shadow-lg hover:opacity-95"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>{t.bridge.openCanvaUploadBtn}</span>
                      </a>
                    </div>
                  </>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-3">
                  <button
                    type="button"
                    onClick={() => void openProject(result.project.id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-cyan-300 hover:bg-cyan-500/10"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{t.bridge.editInStudioBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewUrl(null);
                      setResult(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-slate-300 hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.bridge.startAnotherBtn}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Recent Conversions History */}
        {projects.length > 0 && (
          <section className="mt-8">
            <h3 className="studio-heading mb-3 text-sm font-bold text-slate-200">
              {t.bridge.recentTitle}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#131824] p-3"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#0a0d14]">
                    {p.thumbnailDataUrl ? (
                      <img
                        src={p.thumbnailDataUrl}
                        alt={p.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-600">
                        <Layers className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-white">{p.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {p.layers.length} {t.dashboard.layersCount}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await downloadProjectAsCanvaPptx(p);
                          pushToast(t.toast.exportedPptx, 'success');
                        }}
                        className="rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                      >
                        .pptx
                      </button>
                      <button
                        type="button"
                        onClick={() => void openProject(p.id)}
                        className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
                      >
                        {t.bridge.openStudioBtn}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
