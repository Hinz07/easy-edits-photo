'use client';

import React from 'react';
import { Palette, Sliders, Sparkles, Type } from 'lucide-react';
import { useStudioStore, type DesktopInspectorTab } from '@/store/useStudioStore';
import { useTranslation } from '@/i18n';
import { LayoutInspector } from './inspectors/LayoutInspector';
import { ColorMoodInspector } from './inspectors/ColorMoodInspector';
import { TypographyInspector } from './inspectors/TypographyInspector';
import { AiToolsInspector } from './inspectors/AiToolsInspector';

export function RightInspector() {
  const { t } = useTranslation();
  const inspectorTab = useStudioStore((s) => s.inspectorTab);
  const setInspectorTab = useStudioStore((s) => s.setInspectorTab);

  const tabs: Array<{
    id: DesktopInspectorTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'layout', label: t.tabs.layout, icon: Sliders },
    { id: 'color', label: t.tabs.colorMood, icon: Palette },
    { id: 'typography', label: t.tabs.typography, icon: Type },
    { id: 'ai', label: t.tabs.aiTools, icon: Sparkles },
  ];

  return (
    <aside className="flex h-full flex-col border-l border-slate-800/90 bg-[#141822]">
      {/* Tab Bar */}
      <div className="grid grid-cols-4 gap-1 border-b border-slate-800 bg-[#11151e] p-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInspectorTab(tab.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="leading-snug">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="studio-scroll flex-1 overflow-y-auto">
        {inspectorTab === 'layout' && <LayoutInspector />}
        {inspectorTab === 'color' && <ColorMoodInspector mode="full" />}
        {inspectorTab === 'typography' && <TypographyInspector />}
        {inspectorTab === 'ai' && <AiToolsInspector />}
      </div>
    </aside>
  );
}
