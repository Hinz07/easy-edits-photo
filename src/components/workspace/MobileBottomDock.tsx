'use client';

import React from 'react';
import {
  Layers,
  Palette,
  Sliders,
  Sparkles,
  Sun,
  Type,
  X,
} from 'lucide-react';
import { useStudioStore, type MobileSheetTab } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { LeftLayerPanel } from './LeftLayerPanel';
import { TypographyInspector } from './inspectors/TypographyInspector';
import { ColorMoodInspector } from './inspectors/ColorMoodInspector';
import { AiToolsInspector } from './inspectors/AiToolsInspector';
import { LayoutInspector } from './inspectors/LayoutInspector';

export function MobileBottomDock() {
  const { t } = useTranslation();
  const mobileSheet = useStudioStore((s) => s.mobileSheet);
  const setMobileSheet = useStudioStore((s) => s.setMobileSheet);

  const dockItems: Array<{
    id: Exclude<MobileSheetTab, null>;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'layers', label: t.tabs.layers, icon: Layers },
    { id: 'typography', label: t.tabs.typography, icon: Type },
    { id: 'color', label: t.tabs.colorMood, icon: Palette },
    { id: 'zones', label: t.tabs.cornerZone, icon: Sun },
    { id: 'ai', label: t.tabs.aiShort, icon: Sparkles },
    { id: 'layout', label: t.tabs.layout, icon: Sliders },
  ];

  const activeItem = dockItems.find((d) => d.id === mobileSheet);

  return (
    <div className="lg:hidden">
      {/* Slide-Up Bottom Sheet */}
      {mobileSheet && (
        <>
          <div
            onClick={() => setMobileSheet(null)}
            className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px]"
          />
          <div className="fixed inset-x-0 bottom-[74px] z-40 flex max-h-[66dvh] flex-col overflow-hidden rounded-t-2xl border-t border-slate-700 bg-[#141822] shadow-2xl">
            {/* Sheet Grab Handle & Header */}
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-8 rounded-full bg-slate-600" />
                <span className="studio-heading text-sm font-bold text-white">
                  {activeItem?.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label={t.common.close}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="studio-scroll flex-1 overflow-y-auto">
              {mobileSheet === 'layers' && <LeftLayerPanel />}
              {mobileSheet === 'typography' && <TypographyInspector />}
              {mobileSheet === 'color' && <ColorMoodInspector mode="color-only" />}
              {mobileSheet === 'zones' && <ColorMoodInspector mode="zones-only" />}
              {mobileSheet === 'ai' && <AiToolsInspector />}
              {mobileSheet === 'layout' && <LayoutInspector />}
            </div>
          </div>
        </>
      )}

      {/* Horizontal Touch-First Dock (all 6 tabs visible cleanly on 360px+ screens, >= 44px touch targets) */}
      <nav className="pb-safe relative z-40 border-t border-slate-800 bg-[#121620] px-1 pt-1.5">
        <div className="grid grid-cols-6 gap-0.5">
          {dockItems.map((item) => {
            const Icon = item.icon;
            const active = mobileSheet === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileSheet(active ? null : item.id)}
                className={`flex min-h-[58px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1.5 text-[10px] font-semibold transition ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="max-w-full truncate leading-relaxed">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
