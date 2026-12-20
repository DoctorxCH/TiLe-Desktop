import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_SETTINGS } from '../src/shared/defaults';
import {
  classifyEmail,
  encodeStructuredRule,
  formatRuleSummary,
} from '../src/shared/mailCategorizer';
import type { EmailMessage, FilterRule } from '../src/shared/types';

function makeMail(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: 'm1',
    remoteId: null,
    accountId: 'acc1',
    accountEmail: 'user@example.com',
    imapUid: 1,
    folder: 'INBOX',
    senderName: 'Example Contact',
    senderEmail: 'contact@example.com',
    recipients: 'user@example.com',
    cc: '',
    subject: 'Project status update',
    bodyPreview: 'Here is our weekly summary.',
    bodyText: 'Here is our weekly summary.',
    bodyHtml: null,
    attachments: [],
    aiReplySuggestions: null,
    timestamp: 1_700_000_000_000,
    isRead: false,
    isStarred: false,
    isEncrypted: false,
    hasAttachments: false,
    importance: 'normal',
    aiSummary: null,
    classificationReason: null,
    outlookFolderId: null,
    messageId: '<m1@example.com>',
    inReplyTo: null,
    referencesHeader: null,
    threadId: 'subj:project status update',
    listUnsubscribe: null,
    ...overrides,
  };
}

describe('classifyEmail', () => {
  it('moves phishing / spam signals to SPAM', () => {
    const res = classifyEmail(
      makeMail({ subject: 'Dringende Kontosperrung - sofort verifizieren' }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('SPAM');
  });

  it('moves deals / discounts to OFFERS', () => {
    const res = classifyEmail(
      makeMail({ subject: 'Black Friday: 30% Rabatt auf alles!' }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('OFFERS');
  });

  it('moves newsletter emails to NEWSLETTER', () => {
    const res = classifyEmail(
      makeMail({
        senderEmail: 'newsletter@tech.example.org',
        subject: 'Weekly digest',
      }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('NEWSLETTER');
  });

  it('applies user custom filter rules before heuristics', () => {
    const rule: FilterRule = {
      id: 1,
      name: 'Receipts',
      keywordOrDomain: 'billing@example.org',
      targetFolder: 'ARCHIVE',
      isEnabled: true,
      matchCount: 0,
      markAsRead: true,
      starEmail: true,
      mutePush: true,
      isBlacklist: false,
    };
    const res = classifyEmail(
      makeMail({
        senderEmail: 'billing@example.org',
        subject: 'Black Friday Receipt Discount',
      }),
      DEFAULT_USER_SETTINGS,
      [rule]
    );
    expect(res.targetFolder).toBe('ARCHIVE');
    expect(res.markAsRead).toBe(true);
    expect(res.starEmail).toBe(true);
    expect(res.mutePush).toBe(true);
  });

  it('never moves overdue payment or invoice notices to OFFERS', () => {
    const res = classifyEmail(
      makeMail({
        subject: 'Zahlung im Rückstand – bitte sofortige Aktion erforderlich',
        bodyPreview: 'Ihre offene Rechnung ist fällig. Rabatt verfällt bei Verzug.',
        bodyText: 'Ihre offene Rechnung ist fällig. Bitte überweisen Sie den Betrag.',
      }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('INBOX');
  });

  it('evaluates Pro AND/OR multi-condition rules accurately', () => {
    const andRule: FilterRule = {
      id: 10,
      name: 'Post Pakete mit Anhang',
      keywordOrDomain: encodeStructuredRule({
        logic: 'AND',
        conditions: [
          { field: 'SENDER', op: 'ENDS_WITH', value: '@post.ch' },
          { field: 'SUBJECT', op: 'CONTAINS', value: 'Paket' },
          { field: 'HAS_ATTACHMENT', op: 'EQUALS', value: 'true' },
        ],
      }),
      targetFolder: 'ARCHIVE',
      isEnabled: true,
      matchCount: 0,
      markAsRead: true,
      starEmail: false,
      mutePush: false,
      isBlacklist: false,
    };

    const matching = classifyEmail(
      makeMail({
        senderEmail: 'info@post.ch',
        subject: 'Ihr Paket wurde zugestellt',
        hasAttachments: true,
      }),
      DEFAULT_USER_SETTINGS,
      [andRule]
    );
    expect(matching.targetFolder).toBe('ARCHIVE');
    expect(matching.markAsRead).toBe(true);

    const nonMatching = classifyEmail(
      makeMail({
        senderEmail: 'info@post.ch',
        subject: 'Ihr Paket wurde zugestellt',
        hasAttachments: false,
      }),
      DEFAULT_USER_SETTINGS,
      [andRule]
    );
    expect(nonMatching.targetFolder).toBe('INBOX');

    const orRule: FilterRule = {
      id: 11,
      name: 'VIP oder Rechnung',
      keywordOrDomain: encodeStructuredRule({
        logic: 'OR',
        conditions: [
          { field: 'SENDER', op: 'CONTAINS', value: 'chef@firma.ch' },
          { field: 'BODY', op: 'CONTAINS', value: 'dringend' },
        ],
      }),
      targetFolder: 'INBOX',
      isEnabled: true,
      matchCount: 0,
      markAsRead: false,
      starEmail: true,
      mutePush: false,
      isBlacklist: false,
    };

    const orHit = classifyEmail(
      makeMail({ bodyText: 'Bitte dringend prüfen.' }),
      DEFAULT_USER_SETTINGS,
      [orRule]
    );
    expect(orHit.starEmail).toBe(true);
    expect(formatRuleSummary(andRule.keywordOrDomain, true)).toContain('UND');
  });

  it('preserves protected folders (SENT, DRAFTS, TRASH, ARCHIVE)', () => {
    const res = classifyEmail(
      makeMail({ folder: 'SENT', subject: 'Black Friday Rabatt' }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('SENT');
  });
});
