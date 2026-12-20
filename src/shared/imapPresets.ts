import type { SecurityType } from './types';

export interface ImapProviderPreset {
  providerName: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: SecurityType;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SecurityType;
  hintKey?: string;
}

export function detectPresetForEmail(email: string): ImapProviderPreset | null {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (!domain || !domain.includes('.')) return null;

  switch (domain) {
    case 'gmx.de':
    case 'gmx.net':
    case 'gmx.at':
    case 'gmx.ch':
    case 'gmx.org':
    case 'gmx.com':
      return {
        providerName: 'GMX',
        imapHost: 'imap.gmx.net',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'mail.gmx.net',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
        hintKey: 'preset.hint.gmx',
      };
    case 'web.de':
      return {
        providerName: 'WEB.DE',
        imapHost: 'imap.web.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.web.de',
        smtpPort: 587,
        smtpSecurity: 'STARTTLS',
        hintKey: 'preset.hint.webde',
      };
    case 't-online.de':
    case 'magenta.de':
      return {
        providerName: 'Telekom',
        imapHost: 'secureimap.t-online.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'securesmtp.t-online.de',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
        hintKey: 'preset.hint.telekom',
      };
    case 'gmail.com':
    case 'googlemail.com':
      return {
        providerName: 'Gmail (IMAP)',
        imapHost: 'imap.gmail.com',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.gmail.com',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
        hintKey: 'preset.hint.gmail',
      };
    case 'icloud.com':
    case 'me.com':
    case 'mac.com':
      return {
        providerName: 'iCloud Mail',
        imapHost: 'imap.mail.me.com',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.mail.me.com',
        smtpPort: 587,
        smtpSecurity: 'STARTTLS',
        hintKey: 'preset.hint.icloud',
      };
    case 'posteo.de':
    case 'posteo.net':
    case 'posteo.org':
    case 'posteo.at':
    case 'posteo.ch':
      return {
        providerName: 'Posteo',
        imapHost: 'posteo.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'posteo.de',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'mailbox.org':
      return {
        providerName: 'mailbox.org',
        imapHost: 'imap.mailbox.org',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.mailbox.org',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'ionos.de':
    case '1und1.de':
    case 'online.de':
      return {
        providerName: 'IONOS / 1&1',
        imapHost: 'imap.ionos.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.ionos.de',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'strato.de':
      return {
        providerName: 'STRATO',
        imapHost: 'imap.strato.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.strato.de',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'yahoo.com':
    case 'yahoo.de':
      return {
        providerName: 'Yahoo Mail',
        imapHost: 'imap.mail.yahoo.com',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.mail.yahoo.com',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
        hintKey: 'preset.hint.yahoo',
      };
    case 'outlook.com':
    case 'outlook.de':
    case 'hotmail.com':
    case 'hotmail.de':
    case 'live.de':
    case 'live.com':
      return {
        providerName: 'Outlook (IMAP)',
        imapHost: 'outlook.office365.com',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.office365.com',
        smtpPort: 587,
        smtpSecurity: 'STARTTLS',
        hintKey: 'preset.hint.outlook',
      };
    case 'freenet.de':
      return {
        providerName: 'freenet',
        imapHost: 'mx.freenet.de',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'mx.freenet.de',
        smtpPort: 587,
        smtpSecurity: 'STARTTLS',
      };
    case 'bluewin.ch':
      return {
        providerName: 'Bluewin (Swisscom)',
        imapHost: 'imaps.bluewin.ch',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtpauths.bluewin.ch',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'ik.me':
    case 'ikmail.com':
    case 'etik.com':
    case 'infomaniak.com':
      return {
        providerName: 'Infomaniak',
        imapHost: 'mail.infomaniak.com',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'mail.infomaniak.com',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'sunrise.ch':
    case 'hispeed.ch':
      return {
        providerName: 'Sunrise',
        imapHost: 'imap.sunrise.ch',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.sunrise.ch',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    case 'a1.net':
      return {
        providerName: 'A1 Mail',
        imapHost: 'securemail.a1.net',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'securemail.a1.net',
        smtpPort: 587,
        smtpSecurity: 'STARTTLS',
      };
    case 'orange.fr':
    case 'wanadoo.fr':
      return {
        providerName: 'Orange',
        imapHost: 'imap.orange.fr',
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: 'smtp.orange.fr',
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
      };
    default: {
      const label = domain.split('.')[0] ?? domain;
      return {
        providerName: label.charAt(0).toUpperCase() + label.slice(1),
        imapHost: `imap.${domain}`,
        imapPort: 993,
        imapSecurity: 'SSL_TLS',
        smtpHost: `smtp.${domain}`,
        smtpPort: 465,
        smtpSecurity: 'SSL_TLS',
        hintKey: 'preset.hint.generic',
      };
    }
  }
}

export function isValidServerHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (!h || h.length > 253 || h.includes(' ') || h.includes('\r') || h.includes('\n')) {
    return false;
  }
  const forbidden = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '169.254.169.254']);
  if (forbidden.has(h)) return false;
  return /^[a-z0-9.-]+$/.test(h) && h.includes('.');
}
