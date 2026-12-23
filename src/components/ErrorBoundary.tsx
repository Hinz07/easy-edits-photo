'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { th } from '@/i18n/th';
import { en } from '@/i18n/en';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionName?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class StudioErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[LayerMorph ErrorBoundary]', this.props.sectionName, error);
  }

  handleRecover = async () => {
    try {
      await useStudioStore.getState().recoverLastSavedState();
    } finally {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  render() {
    if (this.state.hasError) {
      const lang = useStudioStore.getState().settings.language;
      const dict = lang === 'th' ? th : en;

      return (
        <div className="flex h-full min-h-[240px] w-full flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-[#151922] p-6 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h3 className="studio-heading text-base font-semibold text-white">
            {dict.errors.boundaryTitle}
          </h3>
          <p className="mt-2 max-w-md text-sm text-slate-300">
            {dict.errors.boundaryDesc}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              {dict.errors.recoverBtn}
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {dict.errors.reloadPage}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
