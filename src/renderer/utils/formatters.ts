import { ACCOUNT_ACCENT_COLORS } from '../../shared/defaults';
import type { AppLanguage, MailAccount, UserSettings } from '../../shared/types';
import { ACCOUNT_ID_OUTLOOK } from '../../shared/types';

/**
 * Formats a timestamp as a concise relative date for lists (time today, short date otherwise).
 */
export function formatRelativeDate(ms: number, lang: AppLanguage): string {
  if (!ms) return '';
  const locale = lang === 'de' ? 'de-DE' : 'en-US';
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

/**
 * Formats a timestamp with full date and time for detail views and tooltips.
 */
export function formatDateTime(ms: number, lang: AppLanguage): string {
  if (!ms) return '';
  const locale = lang === 'de' ? 'de-DE' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

/**
 * Formats only the time portion (HH:mm).
 */
export function formatTimeOnly(ms: number, lang: AppLanguage): string {
  if (!ms) return '';
  const locale = lang === 'de' ? 'de-DE' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

/**
 * Formats byte sizes in human-readable units.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Computes up to 2 uppercase initials from a display name or email address.
 */
export function getInitials(name: string, email?: string): string {
  const clean = name.trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  const handle = (email ?? '?').split('@')[0];
  return (handle.slice(0, 2) || '?').toUpperCase();
}

/**
 * Resolves the accent color hex for a given mail account ID.
 */
export function getAccountAccentColor(
  accountId: string,
  accounts: MailAccount[],
  settings: UserSettings
): string {
  if (accountId === ACCOUNT_ID_OUTLOOK) {
    return ACCOUNT_ACCENT_COLORS[
      Math.abs(settings.outlookAccentColorIndex) % ACCOUNT_ACCENT_COLORS.length
    ];
  }
  const acc = accounts.find((a) => a.id === accountId);
  if (acc) {
    return ACCOUNT_ACCENT_COLORS[Math.abs(acc.accentColorIndex) % ACCOUNT_ACCENT_COLORS.length];
  }
  return ACCOUNT_ACCENT_COLORS[0];
}

/**
 * Converts a UTC millisecond timestamp to local YYYY-MM-DD for `<input type="date">`.
 */
export function toDateInputValue(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Converts a UTC millisecond timestamp to local YYYY-MM-DDTHH:mm for `<input type="datetime-local">`.
 */
export function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

/**
 * Parses an HTML input date/datetime string back to local epoch milliseconds.
 */
export function fromDateTimeLocalValue(raw: string): number {
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : Date.now();
}
