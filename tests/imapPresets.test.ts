import { describe, expect, it } from 'vitest';
import { detectPresetForEmail, isValidServerHost } from '../src/shared/imapPresets';

describe('imapPresets', () => {
  it('detects German & international mail provider presets', () => {
    expect(detectPresetForEmail('demo@gmx.de')?.imapHost).toBe('imap.gmx.net');
    expect(detectPresetForEmail('demo@web.de')?.smtpPort).toBe(587);
    expect(detectPresetForEmail('demo@t-online.de')?.imapHost).toBe('secureimap.t-online.de');
    expect(detectPresetForEmail('demo@posteo.de')?.providerName).toBe('Posteo');
    expect(detectPresetForEmail('demo@example.com')?.imapHost).toBe('imap.example.com');
  });

  it('validates IMAP/SMTP hosts against unsafe or invalid targets', () => {
    expect(isValidServerHost('imap.example.com')).toBe(true);
    expect(isValidServerHost('localhost')).toBe(false);
    expect(isValidServerHost('127.0.0.1')).toBe(false);
    expect(isValidServerHost('invalid host')).toBe(false);
  });
});
