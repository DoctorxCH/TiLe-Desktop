import { createContext, useContext } from 'react';
import { formatMessage, type LocaleDictionary } from '../../shared/i18n';
import type { AppLanguage } from '../../shared/types';

export interface I18nContextValue {
  language: AppLanguage;
  locales: Record<string, LocaleDictionary>;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLanguage: (lang: AppLanguage) => void;
}

export const I18nContext = createContext<I18nContextValue>({
  language: 'de',
  locales: {},
  t: (key) => key,
  setLanguage: () => {},
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function createTranslator(
  language: AppLanguage,
  locales: Record<string, LocaleDictionary>
): (key: string, vars?: Record<string, string | number>) => string {
  const dict = locales[language] ?? locales.en ?? locales.de ?? {};
  const fallback = locales.en ?? locales.de ?? {};
  return (key, vars) => formatMessage(dict, fallback, key, vars);
}
