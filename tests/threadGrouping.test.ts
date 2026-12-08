import { describe, expect, it } from 'vitest';
import {
  computeThreadId,
  groupEmailsIntoThreads,
  normalizeSubject,
} from '../src/shared/threadGrouping';
import type { EmailMessage } from '../src/shared/types';

function makeMsg(partial: Partial<EmailMessage> & { id: string }): EmailMessage {
  return {
    remoteId: null,
    accountId: 'acc1',
    accountEmail: 'me@example.com',
    imapUid: 1,
    folder: 'INBOX',
    senderName: 'Sender',
    senderEmail: 'sender@example.com',
    recipients: 'me@example.com',
    cc: '',
    subject: 'Budget Review',
    bodyPreview: 'Preview',
    bodyText: 'Body',
    bodyHtml: null,
    attachments: [],
    aiReplySuggestions: null,
    timestamp: 1000,
    isRead: true,
    isStarred: false,
    isEncrypted: false,
    hasAttachments: false,
    importance: 'normal',
    aiSummary: null,
    classificationReason: null,
    outlookFolderId: null,
    messageId: null,
    inReplyTo: null,
    referencesHeader: null,
    threadId: '',
    listUnsubscribe: null,
    ...partial,
  };
}

describe('threadGrouping', () => {
  it('strips multi-language Re/Aw/Fwd/Wg prefixes cleanly', () => {
    expect(normalizeSubject('Re: AW: Fwd[2]: Budget Review')).toBe('budget review');
    expect(normalizeSubject('Wg: Reisekosten 2026')).toBe('reisekosten 2026');
  });

  it('prefers RFC References / In-Reply-To headers for thread identity', () => {
    expect(
      computeThreadId('<msg-2@example.com>', '<msg-1@example.com>', '<root@example.com>', 'Re: X')
    ).toBe('ref:root@example.com');
    expect(computeThreadId('<msg-2@example.com>', '<msg-1@example.com>', null, 'Re: X')).toBe(
      'ref:msg-1@example.com'
    );
  });

  it('groups reply chain into one thread and counts unread messages', () => {
    const m1 = makeMsg({
      id: 'm1',
      messageId: '<a1@example.com>',
      subject: 'Roadmap',
      timestamp: 1000,
      isRead: true,
    });
    const m2 = makeMsg({
      id: 'm2',
      messageId: '<a2@example.com>',
      inReplyTo: '<a1@example.com>',
      subject: 'Re: Roadmap',
      timestamp: 2000,
      isRead: false,
    });
    const standalone = makeMsg({
      id: 'm3',
      messageId: '<b1@example.com>',
      subject: 'Invoice #9',
      timestamp: 1500,
      isRead: false,
    });

    const groups = groupEmailsIntoThreads([m1, m2, standalone]);
    expect(groups).toHaveLength(2);
    expect(groups[0].latestEmail.id).toBe('m2');
    expect(groups[0].messages).toHaveLength(2);
    expect(groups[0].unreadCount).toBe(1);
    expect(groups[1].latestEmail.id).toBe('m3');
  });
});
