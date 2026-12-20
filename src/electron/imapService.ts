import { ImapFlow, type MailboxLockObject } from 'imapflow';
import { simpleParser, type ParsedMail } from 'mailparser';
import nodemailer from 'nodemailer';
import { extractInviteFromAttachments, parseIcsText } from '../shared/icsParser';
import { isValidServerHost } from '../shared/imapPresets';
import { classifyEmail } from '../shared/mailCategorizer';
import { computeThreadId } from '../shared/threadGrouping';
import type {
  EmailAttachment,
  EmailMessage,
  ImapTestResult,
  MailAccountInput,
  MailFolder,
  OutgoingAttachment,
  SecurityType,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { StoredMailAccountRow, TileDatabase } from './database';
import { diagnostics } from './diagnostics';

interface SyncAccountResult {
  fetched: number;
  sorted: number;
  newlyArrivedUnread: EmailMessage[];
}

export class ImapService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;
  private readonly idleClients = new Map<string, ImapFlow>();
  private onNewEmailsCallback?: (emails: EmailMessage[]) => void;

  constructor(db: TileDatabase, crypto: CryptoManager) {
    this.db = db;
    this.crypto = crypto;
  }

  setOnNewEmailsCallback(cb: (emails: EmailMessage[]) => void): void {
    this.onNewEmailsCallback = cb;
  }

  private createImapClient(
    host: string,
    port: number,
    security: SecurityType,
    username: string,
    password: string
  ): ImapFlow {
    return new ImapFlow({
      host: host.trim(),
      port,
      secure: security === 'SSL_TLS',
      auth: {
        user: username.trim(),
        pass: password,
      },
      logger: false,
      tls: {
        minVersion: 'TLSv1.2',
      },
    });
  }

  async testConnection(params: {
    existingAccountId?: string;
    host: string;
    port: number;
    security: SecurityType;
    username: string;
    password: string;
  }): Promise<ImapTestResult> {
    if (!isValidServerHost(params.host)) {
      throw new Error('Please enter a valid IMAP server hostname.');
    }
    let effectivePassword = params.password;
    if (!effectivePassword && params.existingAccountId) {
      const existing = this.db.getMailAccount(params.existingAccountId);
      if (existing) {
        effectivePassword = this.crypto.unprotectLocalSecret(existing.encryptedPassword);
      }
    }
    if (!effectivePassword) {
      throw new Error('Please enter a password or app password to test the connection.');
    }

    const client = this.createImapClient(
      params.host,
      params.port,
      params.security,
      params.username,
      effectivePassword
    );

    try {
      await client.connect();
      const mailboxes = await client.list();
      const status = await client.status('INBOX', { messages: true, unseen: true });
      const inboxCount = status && typeof status === 'object' ? Number(status.messages ?? 0) : 0;
      return {
        success: true,
        folderCount: mailboxes.length,
        inboxCount,
        summary: `Connected · ${mailboxes.length} folders · ${inboxCount} messages in Inbox`,
      };
    } finally {
      await client.logout().catch(() => {});
    }
  }

  saveAccount(input: MailAccountInput): StoredMailAccountRow {
    const cleanEmail = input.email.trim();
    if (!cleanEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }
    if (!isValidServerHost(input.imapHost)) {
      throw new Error('Please enter a valid IMAP server host.');
    }
    if (!isValidServerHost(input.smtpHost)) {
      throw new Error('Please enter a valid SMTP server host.');
    }

    const existing = input.existingId ? this.db.getMailAccount(input.existingId) : null;
    let encryptedPw = '';
    if (input.plainPassword.trim().length > 0) {
      encryptedPw = this.crypto.protectLocalSecret(input.plainPassword);
      if (!encryptedPw) {
        throw new Error('Failed to encrypt password with local keystore.');
      }
    } else if (existing?.encryptedPassword) {
      encryptedPw = existing.encryptedPassword;
    } else {
      throw new Error('Please enter a password or app password.');
    }

    const existingCount = this.db.listMailAccounts().length;
    const entity: StoredMailAccountRow = {
      id: existing?.id ?? `imap_${crypto.randomUUID()}`,
      email: cleanEmail,
      displayName: input.displayName.trim() || cleanEmail.split('@')[0] || cleanEmail,
      providerName: input.providerName.trim() || 'Email',
      imapHost: input.imapHost.trim(),
      imapPort: input.imapPort,
      imapSecurity: input.imapSecurity,
      smtpHost: input.smtpHost.trim(),
      smtpPort: input.smtpPort,
      smtpSecurity: input.smtpSecurity,
      username: input.username.trim() || cleanEmail,
      encryptedPassword: encryptedPw,
      hasPassword: true,
      customSignature: input.customSignature.trim(),
      accentColorIndex: existing?.accentColorIndex ?? existingCount % 6,
      isEnabled: existing?.isEnabled ?? true,
      lastSyncTimestamp: existing?.lastSyncTimestamp ?? 0,
      lastSyncError: null,
    };
    this.db.upsertMailAccount(entity);
    diagnostics.record('MAIL', 'SaveAccount', `Saved IMAP account ${entity.email}`);
    return entity;
  }

  private mapRemoteMailboxToFolder(
    mailboxName: string,
    specialUse?: string
  ): MailFolder | null {
    const su = (specialUse ?? '').toLowerCase();
    if (su === '\\sent') return 'SENT';
    if (su === '\\drafts') return 'DRAFTS';
    if (su === '\\junk') return 'SPAM';
    if (su === '\\trash') return 'TRASH';
    if (su === '\\archive') return 'ARCHIVE';

    const n = mailboxName.trim().toLowerCase();
    if (n === 'inbox' || n === 'posteingang') return 'INBOX';
    if (n === 'sent' || n === 'sent items' || n === 'gesendet' || n === 'gesendete elemente')
      return 'SENT';
    if (n === 'drafts' || n === 'entwürfe' || n === 'entwuerfe') return 'DRAFTS';
    if (n === 'spam' || n === 'junk' || n === 'junk-e-mail' || n === 'junk email') return 'SPAM';
    if (n === 'trash' || n === 'deleted' || n === 'deleted items' || n === 'papierkorb')
      return 'TRASH';
    if (n === 'archive' || n === 'archiv') return 'ARCHIVE';
    if (n === 'offers' || n === 'angebote') return 'OFFERS';
    if (n === 'newsletter') return 'NEWSLETTER';
    return null;
  }

  private async resolveRemoteFolderPath(
    client: ImapFlow,
    target: MailFolder
  ): Promise<string | null> {
    if (target === 'INBOX') return 'INBOX';
    const mailboxes = await client.list();
    for (const mb of mailboxes) {
      const mapped = this.mapRemoteMailboxToFolder(mb.name, mb.specialUse);
      if (mapped === target) return mb.path;
    }
    const fallbackName: Record<MailFolder, string> = {
      INBOX: 'INBOX',
      SENT: 'Sent',
      DRAFTS: 'Drafts',
      ARCHIVE: 'Archive',
      SPAM: 'Spam',
      TRASH: 'Trash',
      OFFERS: 'Offers',
      NEWSLETTER: 'Newsletter',
    };
    try {
      await client.mailboxCreate(fallbackName[target]);
      return fallbackName[target];
    } catch {
      return null;
    }
  }

  private parsedToBodyText(parsed: ParsedMail): string {
    if (parsed.text && parsed.text.trim().length > 0) {
      return parsed.text.trim();
    }
    if (typeof parsed.html === 'string' && parsed.html.trim().length > 0) {
      return parsed.html
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return '';
  }

  private extractHeaderString(parsed: ParsedMail, name: string): string | null {
    const val = parsed.headers.get(name.toLowerCase());
    if (!val) return null;
    if (typeof val === 'string') return val;
    if (Array.isArray(val)) return val.map(String).join(' ');
    if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') return val.text;
    return String(val);
  }

  async syncAccount(account: StoredMailAccountRow, olderOffset = 0): Promise<SyncAccountResult> {
    const plainPassword = this.crypto.unprotectLocalSecret(account.encryptedPassword);
    if (!plainPassword) {
      throw new Error(`Stored password for ${account.email} could not be decrypted.`);
    }

    const settings = this.db.getSettings();
    const rules = this.db.listFilterRules().filter((r) => r.isEnabled);
    const existingMeta = this.db.getEmailSyncMetaByAccount(account.id);
    const existingById = new Map(existingMeta.map((m) => [m.id, m]));

    const client = this.createImapClient(
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.username,
      plainPassword
    );

    let totalFetched = 0;
    let totalSorted = 0;
    const newlyArrivedUnread: EmailMessage[] = [];

    try {
      await client.connect();
      const mailboxes = await client.list();

      const folderTargets: Array<{ folder: MailFolder; path: string }> = [
        { folder: 'INBOX', path: 'INBOX' },
      ];

      if (settings.syncAllFolders) {
        const secondarySeen = new Set<MailFolder>(['INBOX']);
        for (const mb of mailboxes) {
          const mapped = this.mapRemoteMailboxToFolder(mb.name, mb.specialUse);
          if (mapped && !secondarySeen.has(mapped)) {
            secondarySeen.add(mapped);
            folderTargets.push({ folder: mapped, path: mb.path });
          }
        }
      }

      for (const target of folderTargets) {
        let lock: MailboxLockObject | null = null;
        try {
          lock = await client.getMailboxLock(target.path);
          const totalMessages = client.mailbox ? Number(client.mailbox.exists ?? 0) : 0;
          if (totalMessages === 0) continue;

          const maxPerFolder =
            target.folder === 'INBOX'
              ? settings.syncMaxMessages > 0
                ? settings.syncMaxMessages
                : 150
              : Math.min(40, settings.syncMaxMessages > 0 ? settings.syncMaxMessages : 40);

          const endSeq = Math.max(1, totalMessages - olderOffset);
          const startSeq = Math.max(1, endSeq - maxPerFolder + 1);
          if (endSeq < 1 || startSeq > endSeq) continue;

          const seqRange = `${startSeq}:${endSeq}`;
          const knownUids = new Set(
            existingMeta
              .filter((m) => m.imapUid !== null && m.folder === target.folder)
              .map((m) => m.imapUid as number)
          );

          // Step 1: Sync flags on known UIDs
          const missingUids: number[] = [];
          for await (const msg of client.fetch(seqRange, { uid: true, flags: true })) {
            const entityId =
              target.folder === 'INBOX'
                ? `${account.id}_uid_${msg.uid}`
                : `${account.id}_${target.folder.toLowerCase()}_uid_${msg.uid}`;
            const prev = existingById.get(entityId);
            const isRead = msg.flags?.has('\\Seen') ?? false;
            const isStarred = msg.flags?.has('\\Flagged') ?? false;

            if (prev) {
              if (prev.isRead !== isRead) this.db.setEmailReadStatus(entityId, isRead);
              if (prev.isStarred !== isStarred) this.db.setEmailStarred(entityId, isStarred);
            } else if (!knownUids.has(msg.uid)) {
              missingUids.push(msg.uid);
            }
          }

          if (missingUids.length === 0) continue;

          // Step 2: Fetch full source for unseen UIDs
          const batchEntities: EmailMessage[] = [];
          for await (const msg of client.fetch(
            missingUids,
            { uid: true, flags: true, source: true },
            { uid: true }
          )) {
            if (!msg.source) continue;
            const parsed = await simpleParser(msg.source);
            const entityId =
              target.folder === 'INBOX'
                ? `${account.id}_uid_${msg.uid}`
                : `${account.id}_${target.folder.toLowerCase()}_uid_${msg.uid}`;

            const fromAddr = parsed.from?.value?.[0];
            const senderEmail = fromAddr?.address ?? '';
            const senderName = fromAddr?.name || senderEmail.split('@')[0] || 'Unknown';
            const recipients = parsed.to
              ? (Array.isArray(parsed.to) ? parsed.to : [parsed.to])
                  .flatMap((t) => t.value.map((v) => v.address ?? ''))
                  .filter(Boolean)
                  .join(', ')
              : account.email;
            const cc = parsed.cc
              ? (Array.isArray(parsed.cc) ? parsed.cc : [parsed.cc])
                  .flatMap((t) => t.value.map((v) => v.address ?? ''))
                  .filter(Boolean)
                  .join(', ')
              : '';

            const bodyText = this.parsedToBodyText(parsed);
            const bodyHtml = typeof parsed.html === 'string' ? parsed.html : null;
            const attachments: EmailAttachment[] = (parsed.attachments ?? [])
              .filter((a) => a.contentDisposition !== 'inline' || a.filename?.endsWith('.ics'))
              .map((a, idx) => ({
                id: `${entityId}_att_${idx}`,
                fileName: a.filename || `attachment-${idx + 1}`,
                mimeType: a.contentType || 'application/octet-stream',
                sizeBytes: a.size || a.content.length,
                contentBase64:
                  a.content.length <= 8 * 1024 * 1024 ? a.content.toString('base64') : undefined,
              }));

            const referencesRaw = Array.isArray(parsed.references)
              ? parsed.references.join(' ')
              : parsed.references ?? null;
            const subject = parsed.subject?.trim() || '(No Subject)';
            const threadId = computeThreadId(
              parsed.messageId ?? null,
              parsed.inReplyTo ?? null,
              referencesRaw,
              subject
            );
            const listUnsubscribe = this.extractHeaderString(parsed, 'list-unsubscribe');
            const isRead = msg.flags?.has('\\Seen') ?? false;
            const isStarred = msg.flags?.has('\\Flagged') ?? false;

            const initial: EmailMessage = {
              id: entityId,
              remoteId: String(msg.uid),
              accountId: account.id,
              accountEmail: account.email,
              imapUid: msg.uid,
              folder: target.folder,
              senderName,
              senderEmail,
              recipients,
              cc,
              subject,
              bodyPreview: bodyText.replace(/\s+/g, ' ').slice(0, 160),
              bodyText,
              bodyHtml,
              attachments,
              aiReplySuggestions: null,
              timestamp: parsed.date ? parsed.date.getTime() : Date.now(),
              isRead,
              isStarred,
              isEncrypted: this.crypto.isEncryptedEnvelope(bodyText),
              hasAttachments: attachments.length > 0,
              importance: 'normal',
              aiSummary: null,
              classificationReason: null,
              outlookFolderId: null,
              messageId: parsed.messageId ?? null,
              inReplyTo: parsed.inReplyTo ?? null,
              referencesHeader: referencesRaw,
              threadId,
              listUnsubscribe,
            };

            let mutePush = false;
            let finalEntity = initial;

            if (target.folder === 'INBOX') {
              const classification = classifyEmail(initial, settings, rules);
              mutePush = classification.mutePush;
              if (classification.matchedRuleId) {
                this.db.incrementRuleMatchCount(classification.matchedRuleId);
              }
              if (classification.targetFolder !== 'INBOX') {
                totalSorted++;
                const destPath = await this.resolveRemoteFolderPath(
                  client,
                  classification.targetFolder
                );
                if (destPath) {
                  await client.messageMove(String(msg.uid), destPath, { uid: true }).catch(() => {});
                }
              }
              if (classification.markAsRead && !initial.isRead) {
                await client.messageFlagsAdd(String(msg.uid), ['\\Seen'], { uid: true }).catch(() => {});
              }
              finalEntity = {
                ...initial,
                folder: classification.targetFolder,
                isRead: initial.isRead || classification.markAsRead,
                isStarred: initial.isStarred || classification.starEmail,
                classificationReason: classification.reason,
              };
            }

            if (
              !existingById.has(entityId) &&
              !finalEntity.isRead &&
              !mutePush &&
              olderOffset === 0 &&
              existingMeta.length > 0
            ) {
              newlyArrivedUnread.push(finalEntity);
            }
            batchEntities.push(finalEntity);
          }

          if (batchEntities.length > 0) {
            this.db.upsertEmails(batchEntities);
            for (const mail of batchEntities) {
              this.tryExtractIcsInvite(mail, account.accentColorIndex);
            }
            totalFetched += batchEntities.length;
          }
        } finally {
          lock?.release();
        }
      }

      this.db.updateMailAccountSyncStatus(account.id, Date.now(), null);
      diagnostics.record(
        'SYNC',
        'ImapSync',
        `Synced ${account.email}: ${totalFetched} new messages (${totalSorted} sorted)`
      );
      return { fetched: totalFetched, sorted: totalSorted, newlyArrivedUnread };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.updateMailAccountSyncStatus(account.id, account.lastSyncTimestamp, msg);
      diagnostics.record('ERROR', 'ImapSync', `Sync failed for ${account.email}`, err);
      throw err;
    } finally {
      await client.logout().catch(() => {});
    }
  }

  private tryExtractIcsInvite(email: EmailMessage, colorIndex: number): void {
    const invite =
      extractInviteFromAttachments(email.attachments) ??
      (/BEGIN:VEVENT/i.test(email.bodyText) ? parseIcsText(email.bodyText) : null);
    if (!invite || invite.startMillis === null) return;
    if (this.db.getCalendarEventByEmailId(email.id)) return;

    this.db.upsertCalendarEvent({
      remoteId: `ics_${email.id}`,
      accountId: email.accountId,
      accountEmail: email.accountEmail,
      title: invite.title,
      description: invite.description,
      location: invite.location,
      startMillis: invite.startMillis,
      endMillis: invite.endMillis ?? invite.startMillis + 3_600_000,
      isAllDay: invite.isAllDay,
      organizer: invite.organizerEmail || email.senderEmail,
      attendeesCsv: '',
      rsvpStatus: 'NONE',
      recurrence: 'NONE',
      reminderMinutes: 15,
      colorIndex,
      linkedEmailId: email.id,
      linkedTaskId: null,
      source: 'ICS_EMAIL',
    });
  }

  async sendEmail(params: {
    account: StoredMailAccountRow;
    toList: string[];
    ccList: string[];
    subject: string;
    plainBody: string;
    htmlBody?: string | null;
    attachments?: OutgoingAttachment[];
  }): Promise<void> {
    const plainPassword = this.crypto.unprotectLocalSecret(params.account.encryptedPassword);
    if (!plainPassword) {
      throw new Error(`Password for ${params.account.email} could not be decrypted.`);
    }

    const transporter = nodemailer.createTransport({
      host: params.account.smtpHost,
      port: params.account.smtpPort,
      secure: params.account.smtpSecurity === 'SSL_TLS',
      requireTLS: params.account.smtpSecurity === 'STARTTLS',
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
      auth: {
        user: params.account.username,
        pass: plainPassword,
      },
    });

    await transporter.sendMail({
      from: params.account.displayName
        ? `"${params.account.displayName.replace(/"/g, '')}" <${params.account.email}>`
        : params.account.email,
      to: params.toList.join(', '),
      cc: params.ccList.length > 0 ? params.ccList.join(', ') : undefined,
      subject: params.subject,
      text: params.plainBody,
      html: params.htmlBody || undefined,
      attachments: (params.attachments ?? []).map((att) => ({
        filename: att.fileName,
        content: Buffer.from(att.contentBase64, 'base64'),
        contentType: att.mimeType,
      })),
    });

    diagnostics.record('MAIL', 'SmtpSend', `Sent email via ${params.account.email}`);
  }

  async syncReadStatusRemote(email: EmailMessage, isRead: boolean): Promise<void> {
    if (!email.imapUid) return;
    const account = this.db.getMailAccount(email.accountId);
    if (!account) return;
    const plainPassword = this.crypto.unprotectLocalSecret(account.encryptedPassword);
    if (!plainPassword) return;

    const client = this.createImapClient(
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.username,
      plainPassword
    );
    try {
      await client.connect();
      const path = (await this.resolveRemoteFolderPath(client, email.folder)) ?? 'INBOX';
      const lock = await client.getMailboxLock(path);
      try {
        if (isRead) {
          await client.messageFlagsAdd(String(email.imapUid), ['\\Seen'], { uid: true });
        } else {
          await client.messageFlagsRemove(String(email.imapUid), ['\\Seen'], { uid: true });
        }
      } finally {
        lock.release();
      }
    } catch (err) {
      diagnostics.record('ERROR', 'ImapFlag', 'Remote read sync failed', err);
    } finally {
      await client.logout().catch(() => {});
    }
  }

  async syncStarredRemote(email: EmailMessage, isStarred: boolean): Promise<void> {
    if (!email.imapUid) return;
    const account = this.db.getMailAccount(email.accountId);
    if (!account) return;
    const plainPassword = this.crypto.unprotectLocalSecret(account.encryptedPassword);
    if (!plainPassword) return;

    const client = this.createImapClient(
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.username,
      plainPassword
    );
    try {
      await client.connect();
      const path = (await this.resolveRemoteFolderPath(client, email.folder)) ?? 'INBOX';
      const lock = await client.getMailboxLock(path);
      try {
        if (isStarred) {
          await client.messageFlagsAdd(String(email.imapUid), ['\\Flagged'], { uid: true });
        } else {
          await client.messageFlagsRemove(String(email.imapUid), ['\\Flagged'], { uid: true });
        }
      } finally {
        lock.release();
      }
    } catch {
      // Ignore remote flag failure silently
    } finally {
      await client.logout().catch(() => {});
    }
  }

  async syncMoveFolderRemote(email: EmailMessage, targetFolder: MailFolder): Promise<void> {
    if (!email.imapUid) return;
    const account = this.db.getMailAccount(email.accountId);
    if (!account) return;
    const plainPassword = this.crypto.unprotectLocalSecret(account.encryptedPassword);
    if (!plainPassword) return;

    const client = this.createImapClient(
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.username,
      plainPassword
    );
    try {
      await client.connect();
      const sourcePath = (await this.resolveRemoteFolderPath(client, email.folder)) ?? 'INBOX';
      const destPath = await this.resolveRemoteFolderPath(client, targetFolder);
      if (!destPath || sourcePath === destPath) return;
      const lock = await client.getMailboxLock(sourcePath);
      try {
        await client.messageMove(String(email.imapUid), destPath, { uid: true });
      } finally {
        lock.release();
      }
    } catch (err) {
      diagnostics.record('ERROR', 'ImapMove', 'Remote folder move failed', err);
    } finally {
      await client.logout().catch(() => {});
    }
  }

  async syncDeleteRemote(email: EmailMessage): Promise<void> {
    if (!email.imapUid) return;
    const account = this.db.getMailAccount(email.accountId);
    if (!account) return;
    const plainPassword = this.crypto.unprotectLocalSecret(account.encryptedPassword);
    if (!plainPassword) return;

    const client = this.createImapClient(
      account.imapHost,
      account.imapPort,
      account.imapSecurity,
      account.username,
      plainPassword
    );
    try {
      await client.connect();
      const sourcePath = (await this.resolveRemoteFolderPath(client, email.folder)) ?? 'INBOX';
      const lock = await client.getMailboxLock(sourcePath);
      try {
        await client.messageDelete(String(email.imapUid), { uid: true });
      } finally {
        lock.release();
      }
    } catch (err) {
      diagnostics.record('ERROR', 'ImapDelete', 'Remote delete failed', err);
    } finally {
      await client.logout().catch(() => {});
    }
  }

  async startIdleWatchers(): Promise<void> {
    await this.stopIdleWatchers();
    const settings = this.db.getSettings();
    if (!settings.imapIdleEnabled) return;

    const accounts = this.db.listMailAccounts().filter((a) => a.isEnabled);
    for (const acc of accounts) {
      const pw = this.crypto.unprotectLocalSecret(acc.encryptedPassword);
      if (!pw) continue;

      const client = this.createImapClient(
        acc.imapHost,
        acc.imapPort,
        acc.imapSecurity,
        acc.username,
        pw
      );
      client.on('exists', () => {
        void this.syncAccount(acc)
          .then((res) => {
            if (res.newlyArrivedUnread.length > 0 && this.onNewEmailsCallback) {
              this.onNewEmailsCallback(res.newlyArrivedUnread);
            }
          })
          .catch(() => {});
      });
      client.on('error', () => {
        this.idleClients.delete(acc.id);
      });
      void client
        .connect()
        .then(async () => {
          await client.mailboxOpen('INBOX');
          this.idleClients.set(acc.id, client);
          diagnostics.record('SYNC', 'ImapIdle', `IDLE active for ${acc.email}`);
        })
        .catch(() => {});
    }
  }

  async stopIdleWatchers(): Promise<void> {
    for (const client of this.idleClients.values()) {
      await client.logout().catch(() => {});
    }
    this.idleClients.clear();
  }
}
