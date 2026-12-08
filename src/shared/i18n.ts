import type { AppLanguage } from './types';

export type LocaleDictionary = Record<string, string>;

/**
 * Formats a localized string by interpolating `{key}` placeholders.
 */
export function formatMessage(
  dict: LocaleDictionary,
  fallbackDict: LocaleDictionary,
  key: string,
  vars?: Record<string, string | number>
): string {
  const template = dict[key] ?? fallbackDict[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : `{${name}}`
  );
}

export function detectSystemLanguage(): AppLanguage {
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('de')) return 'de';
    return 'en';
  }
  const envLang = (process.env.LANG || process.env.LC_ALL || '').toLowerCase();
  if (envLang.startsWith('de')) return 'de';
  return 'en';
}
