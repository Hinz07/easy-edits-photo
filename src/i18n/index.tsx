'use client';

import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { th, type TranslationDictionary } from './th';
import { en } from './en';
import { useStudioStore } from '@/store/useStudioStore';

export type Language = 'th' | 'en';

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationDictionary;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'th',
  setLang: () => undefined,
  t: th,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const language = useStudioStore((s) => s.settings.language);
  const updateSettings = useStudioStore((s) => s.updateSettings);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang: language,
      setLang: (nextLang: Language) => {
        void updateSettings({ language: nextLang });
      },
      t: language === 'th' ? th : en,
    }),
    [language, updateSettings]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  return useContext(I18nContext);
}
