import type { EmailMessage } from './types';

export interface EmailThreadGroup {
  threadKey: string;
  latestEmail: EmailMessage;
  messages: EmailMessage[];
  unreadCount: number;
}

const SUBJECT_PREFIX_REGEX = /^(?:(?:re|aw|fw|fwd|wg|antw)\s*(?:\[\d+\])?\s*:\s*)+/i;
const WHITESPACE_REGEX = /\s+/g;

function trimBrackets(value: string): string {
  return value.trim().replace(/^<+|>+$/g, '').trim();
}

export function normalizeSubject(subject: string): string {
  const stripped = subject
    .trim()
    .replace(SUBJECT_PREFIX_REGEX, '')
    .replace(WHITESPACE_REGEX, ' ')
    .trim()
    .toLowerCase();
  return stripped || subject.trim().toLowerCase();
}

export function computeThreadId(
  messageId: string | null | undefined,
  inReplyTo: string | null | undefined,
  referencesHeader: string | null | undefined,
  subject: string
): string {
  const firstRef = referencesHeader
    ?.split(WHITESPACE_REGEX)
    .map(trimBrackets)
    .find((s) => s.length > 0);
  if (firstRef) return `ref:${firstRef}`;

  const replyId = inReplyTo ? trimBrackets(inReplyTo) : '';
  if (replyId) return `ref:${replyId}`;

  const normSubj = normalizeSubject(subject);
  if (normSubj && normSubj !== '(kein betreff)' && normSubj !== '(no subject)') {
    return `subj:${normSubj}`;
  }

  const selfId = messageId ? trimBrackets(messageId) : '';
  return selfId ? `ref:${selfId}` : `subj:${normSubj}`;
}

export function groupEmailsIntoThreads(emails: EmailMessage[]): EmailThreadGroup[] {
  if (emails.length === 0) return [];

  const msgIdToKey = new Map<string, string>();
  const buckets = new Map<string, EmailMessage[]>();

  const ordered = [...emails].sort((a, b) => a.timestamp - b.timestamp);

  for (const mail of ordered) {
    const cleanMsgId = mail.messageId ? trimBrackets(mail.messageId) : '';
    const cleanInReply = mail.inReplyTo ? trimBrackets(mail.inReplyTo) : '';
    const refs = mail.referencesHeader
      ? mail.referencesHeader
          .split(WHITESPACE_REGEX)
          .map(trimBrackets)
          .filter((s) => s.length > 0)
      : [];

    let existingKey: string | undefined;
    for (const r of refs) {
      const found = msgIdToKey.get(r);
      if (found) {
        existingKey = found;
        break;
      }
    }
    if (!existingKey && cleanInReply) {
      existingKey = msgIdToKey.get(cleanInReply);
    }
    if (!existingKey && cleanMsgId) {
      existingKey = msgIdToKey.get(cleanMsgId);
    }

    const key =
      existingKey ??
      (mail.threadId ||
        computeThreadId(mail.messageId, mail.inReplyTo, mail.referencesHeader, mail.subject));

    if (cleanMsgId) msgIdToKey.set(cleanMsgId, key);
    if (cleanInReply) msgIdToKey.set(cleanInReply, key);
    for (const r of refs) {
      msgIdToKey.set(r, key);
    }

    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(mail);
    } else {
      buckets.set(key, [mail]);
    }
  }

  const result: EmailThreadGroup[] = [];
  for (const [key, list] of buckets.entries()) {
    const sortedDesc = [...list].reverse();
    let unread = 0;
    for (const m of sortedDesc) {
      if (!m.isRead) unread++;
    }
    result.push({
      threadKey: key,
      latestEmail: sortedDesc[0],
      messages: sortedDesc,
      unreadCount: unread,
    });
  }

  result.sort((a, b) => b.latestEmail.timestamp - a.latestEmail.timestamp);
  return result;
}
