import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatMessage } from '../src/shared/i18n';

const LOCALES_DIR = path.resolve(__dirname, '../locales');

function loadLocale(name: string): Record<string, string> {
  const raw = fs.readFileSync(path.join(LOCALES_DIR, `${name}.json`), 'utf8');
  return JSON.parse(raw) as Record<string, string>;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n locale parity & formatting', () => {
  const de = loadLocale('de');
  const en = loadLocale('en');

  it('has identical key sets in locales/de.json and locales/en.json', () => {
    const deKeys = Object.keys(de).sort();
    const enKeys = Object.keys(en).sort();
    expect(deKeys).toEqual(enKeys);
    expect(deKeys.length).toBeGreaterThan(200);
  });

  it('has non-empty string values and metadata for every key', () => {
    expect(de._language_name).toBe('Deutsch');
    expect(en._language_name).toBe('English');
    expect(de._flag).toBe('🇩🇪');
    expect(en._flag).toBe('🇬🇧');

    for (const [key, val] of Object.entries(de)) {
      expect(typeof val).toBe('string');
      expect(val.trim().length, `Empty DE value for key: ${key}`).toBeGreaterThan(0);
    }
    for (const [key, val] of Object.entries(en)) {
      expect(typeof val).toBe('string');
      expect(val.trim().length, `Empty EN value for key: ${key}`).toBeGreaterThan(0);
    }
  });

  it('keeps placeholder variable names identical between DE and EN', () => {
    for (const key of Object.keys(en)) {
      const deVars = extractPlaceholders(de[key]);
      const enVars = extractPlaceholders(en[key]);
      expect(deVars, `Placeholder mismatch on key: ${key}`).toEqual(enVars);
    }
  });

  it('formats interpolated strings and falls back cleanly', () => {
    expect(formatMessage(de, en, 'tasks.summary', { open: 4, today: 2 })).toBe('4 offen · 2 heute');
    expect(formatMessage({}, en, 'tasks.summary', { open: 4, today: 2 })).toBe('4 open · 2 today');
    expect(formatMessage({}, {}, 'missing.key')).toBe('missing.key');
  });
});
