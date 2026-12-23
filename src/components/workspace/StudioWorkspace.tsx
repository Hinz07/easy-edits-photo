'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { TopBar } from './TopBar';
import { LeftLayerPanel } from './LeftLayerPanel';
import { RightInspector } from './RightInspector';
import { MobileBottomDock } from './MobileBottomDock';
import { StudioErrorBoundary } from '@/components/ErrorBoundary';
import { useTranslation } from '@/i18n';

const DynamicCanvasStage = dynamic(
  () => import('./CanvasStage').then((m) => m.CanvasStage),
  {
    ssr: false,
    loading: () => <CanvasLoadingFallback />,
  }
);

function CanvasLoadingFallback() {
  const { t } = useTranslation();
  return (
    <div className="canvas-checkerboard flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
      <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
      <span className="text-xs">{t.common.loading}</span>
    </div>
  );
}

export function StudioWorkspace() {
  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0e1015]">
      <TopBar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Sidebar: Layer Stack */}
        <aside className="hidden w-[272px] shrink-0 border-r border-slate-800/90 lg:block xl:w-[292px]">
          <StudioErrorBoundary sectionName="LeftLayerPanel">
            <LeftLayerPanel />
          </StudioErrorBoundary>
        </aside>

        {/* Center: Smooth Pan-and-Zoom Konva Canvas */}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <StudioErrorBoundary sectionName="CanvasStage">
            <DynamicCanvasStage />
          </StudioErrorBoundary>
        </main>

        {/* Desktop Right Sidebar: Context-Sensitive Inspector */}
        <div className="hidden w-[328px] shrink-0 lg:block xl:w-[352px]">
          <StudioErrorBoundary sectionName="RightInspector">
            <RightInspector />
          </StudioErrorBoundary>
        </div>
      </div>

      {/* Mobile Bottom Dock & Slide-Up Sheets */}
      <StudioErrorBoundary sectionName="MobileBottomDock">
        <MobileBottomDock />
      </StudioErrorBoundary>
    </div>
  );
}
