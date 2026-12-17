import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { SupportedLanguage, TextDirection } from '@pharmacy-erp/shared';
import enDict from '@/locales/en.json';
import urDict from '@/locales/ur.json';
import { webEnv } from '@/utils/env';

type TranslationDictionary = typeof enDict;

type NestedKeyOf<T> = {
  [K in keyof T & string]: T[K] extends Record<string, unknown> ? `${K}.${NestedKeyOf<T[K]>}` : K;
}[keyof T & string];

export type TranslationKey = NestedKeyOf<TranslationDictionary>;

interface LocaleContextValue {
  lang: SupportedLanguage;
  dir: TextDirection;
  t: (key: TranslationKey) => string;
  toggleLanguage: () => void;
  setLanguage: (lang: SupportedLanguage) => void;
}

const dictionaries: Record<SupportedLanguage, TranslationDictionary> = {
  en: enDict,
  ur: urDict,
};

function resolveKey(dict: TranslationDictionary, key: string): string {
  const parts = key.split('.');
  let cur: unknown = dict;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof cur === 'string' ? cur : key;
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<SupportedLanguage>(webEnv.VITE_DEFAULT_LANG);
  const dir: TextDirection = lang === 'ur' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const toggleLanguage = () => setLang((prev) => (prev === 'en' ? 'ur' : 'en'));
  const t = (key: TranslationKey): string => resolveKey(dictionaries[lang], key);

  return (
    <LocaleContext.Provider value={{ lang, dir, t, toggleLanguage, setLanguage: setLang }}>
      {children}
    </LocaleContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return ctx;
}
