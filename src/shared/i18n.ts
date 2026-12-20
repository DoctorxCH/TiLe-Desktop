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
  const raw =
    typeof navigator !== 'undefined'
      ? (navigator.language || '').toLowerCase()
      : (process.env.LANG || process.env.LC_ALL || '').toLowerCase();
  if (raw.startsWith('de')) return 'de';
  if (raw.startsWith('sk')) return 'sk';
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('fr')) return 'fr';
  return 'en';
}

export function normalizeAppLanguage(raw: string | null | undefined): AppLanguage {
  const code = (raw || '').trim().toLowerCase();
  if (code.startsWith('de')) return 'de';
  if (code.startsWith('sk')) return 'sk';
  if (code.startsWith('es')) return 'es';
  if (code.startsWith('fr')) return 'fr';
  return 'en';
}
