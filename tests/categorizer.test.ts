import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_SETTINGS } from '../src/shared/defaults';
import { classifyEmail } from '../src/shared/mailCategorizer';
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

  it('preserves protected folders (SENT, DRAFTS, TRASH, ARCHIVE)', () => {
    const res = classifyEmail(
      makeMail({ folder: 'SENT', subject: 'Black Friday Rabatt' }),
      DEFAULT_USER_SETTINGS,
      []
    );
    expect(res.targetFolder).toBe('SENT');
  });
});
