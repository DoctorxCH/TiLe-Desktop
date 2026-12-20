import crypto from 'node:crypto';
import http from 'node:http';
import { shell } from 'electron';
import { extractInviteFromAttachments } from '../shared/icsParser';
import { classifyEmail } from '../shared/mailCategorizer';
import { computeThreadId } from '../shared/threadGrouping';
import {
  ACCOUNT_ID_OUTLOOK,
  type CalendarEvent,
  type EmailAttachment,
  type EmailMessage,
  type MailFolder,
  type OutgoingAttachment,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { TileDatabase } from './database';
import { diagnostics } from './diagnostics';
import { PRODUCTION_CONFIG } from './appConfig';

const OAUTH_SCOPES =
  'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send Calendars.ReadWrite';

interface GraphTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

interface GraphMessage {
  id: string;
  conversationId?: string;
  internetMessageId?: string;
  internetMessageHeaders?: Array<{ name?: string; value?: string }>;
  subject?: string;
  bodyPreview?: string;
  receivedDateTime?: string;
  isRead?: boolean;
  hasAttachments?: boolean;
  importance?: string;
  parentFolderId?: string;
  from?: { emailAddress?: { name?: string; address?: string } };
  toRecipients?: Array<{ emailAddress?: { name?: string; address?: string } }>;
  ccRecipients?: Array<{ emailAddress?: { name?: string; address?: string } }>;
  body?: { contentType?: string; content?: string };
}

/**
 * Microsoft Graph & OAuth2 PKCE Desktop Loopback authentication service.
 */
export class OutlookService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;

  constructor(db: TileDatabase, cryptoManager: CryptoManager) {
    this.db = db;
    this.crypto = cryptoManager;
  }

  private static readonly GUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  private getClientId(overrideClientId?: string): string {
    const settings = this.db.getSettings();
    const override = overrideClientId?.trim() || '';
    if (override) return override;

    const saved = settings.outlookClientId.trim();
    if (saved && OutlookService.GUID_REGEX.test(saved)) {
      return saved;
    }
    if (saved) {
      // Clear stale/invalid saved value (e.g. an email address saved previously)
      this.db.saveSettings({ ...settings, outlookClientId: '' });
    }
    return process.env.OUTLOOK_CLIENT_ID?.trim() || PRODUCTION_CONFIG.outlookPublicClientId;
  }

  async connectWithOAuthPkce(clientIdOverride?: string): Promise<{ email: string; displayName: string }> {
    const clientId = this.getClientId(clientIdOverride);
    if (!clientId || !OutlookService.GUID_REGEX.test(clientId)) {
      throw new Error(
        'Microsoft-Anmeldung ist momentan nicht verfügbar. Bitte versuche es später erneut.'
      );
    }
    if (clientIdOverride?.trim() && OutlookService.GUID_REGEX.test(clientIdOverride.trim())) {
      const s = this.db.getSettings();
      this.db.saveSettings({ ...s, outlookClientId: clientIdOverride.trim() });
    }

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('base64url');

    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>(
      (resolve, reject) => {
        const server = http.createServer((req, res) => {
          const url = new URL(req.url || '/', 'http://localhost');
          if (url.pathname !== '/' && url.pathname !== '/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const errParam = url.searchParams.get('error');
          const returnedState = url.searchParams.get('state');
          const authCode = url.searchParams.get('code');

          if (errParam) {
            const desc = url.searchParams.get('error_description') || errParam;
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<html><body style="font-family:sans-serif;padding:2rem;"><h2>Sign-in cancelled</h2><p>You can close this window and return to TiLe Desktop.</p></body></html>'
            );
            server.close();
            reject(new Error(`Microsoft sign-in failed: ${desc}`));
            return;
          }
          if (!authCode || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<html><body style="font-family:sans-serif;padding:2rem;"><h2>Invalid OAuth state</h2></body></html>'
            );
            server.close();
            reject(new Error('Invalid OAuth state or missing authorization code.'));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:sans-serif;padding:2rem;background:#f6f8fc;color:#111827;"><h2>TiLe Desktop connected!</h2><p>You can close this browser tab and return to TiLe Desktop.</p></body></html>'
          );
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          server.close();
          resolve({ code: authCode, redirectUri: `http://localhost:${port}` });
        });

        const timeout = setTimeout(() => {
          server.close();
          reject(new Error('Microsoft sign-in timed out after 3 minutes.'));
        }, 180_000);

        server.on('close', () => clearTimeout(timeout));
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          const rUri = `http://localhost:${port}`;
          const authUrl = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
          authUrl.searchParams.set('client_id', clientId);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('redirect_uri', rUri);
          authUrl.searchParams.set('response_mode', 'query');
          authUrl.searchParams.set('scope', OAUTH_SCOPES);
          authUrl.searchParams.set('code_challenge', codeChallenge);
          authUrl.searchParams.set('code_challenge_method', 'S256');
          authUrl.searchParams.set('state', state);
          authUrl.searchParams.set('prompt', 'select_account');
          void shell.openExternal(authUrl.toString());
        });
      }
    );

    const tokenBody = new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      scope: OAUTH_SCOPES,
    });

    const tokenResp = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
    });
    if (!tokenResp.ok) {
      const errText = await tokenResp.text();
      throw new Error(`Token exchange failed (HTTP ${tokenResp.status}): ${errText.slice(0, 180)}`);
    }

    const tokens = (await tokenResp.json()) as GraphTokenResponse;
    const meResp = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = meResp.ok
      ? ((await meResp.json()) as {
          mail?: string;
          userPrincipalName?: string;
          displayName?: string;
        })
      : {};

    const email = profile.mail || profile.userPrincipalName || 'outlook@microsoft';
    const displayName = profile.displayName || email;
    const expiresAt = Date.now() + Number(tokens.expires_in ?? 3600) * 1000 - 60_000;

    this.db.saveOAuthTokens({
      encryptedAccessToken: this.crypto.protectLocalSecret(tokens.access_token),
      encryptedRefreshToken: this.crypto.protectLocalSecret(tokens.refresh_token || ''),
      expiresAtMillis: expiresAt,
    });

    const settings = this.db.getSettings();
    this.db.saveSettings({
      ...settings,
      isOutlookConnected: true,
      outlookEmail: email,
      outlookDisplayName: displayName,
      lastSyncTimestamp: Date.now(),
    });

    diagnostics.record('MAIL', 'OutlookOAuth', `Connected Microsoft account ${email}`);
    return { email, displayName };
  }

  disconnect(): void {
    this.db.clearOAuthTokens();
    const s = this.db.getSettings();
    this.db.saveSettings({
      ...s,
      isOutlookConnected: false,
      outlookEmail: '',
      outlookDisplayName: '',
    });
  }

  private async getValidBearerToken(): Promise<string> {
    const stored = this.db.getOAuthTokens();
    const access = this.crypto.unprotectLocalSecret(stored.encryptedAccessToken);
    if (access && Date.now() < stored.expiresAtMillis) {
      return `Bearer ${access}`;
    }

    const refreshToken = this.crypto.unprotectLocalSecret(stored.encryptedRefreshToken);
    const clientId = this.getClientId();
    if (!refreshToken || !clientId) {
      throw new Error('Outlook session expired. Please reconnect your Microsoft account.');
    }

    const body = new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      scope: OAUTH_SCOPES,
    });
    const resp = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!resp.ok) {
      throw new Error(`Outlook token refresh failed (HTTP ${resp.status}).`);
    }
    const tokens = (await resp.json()) as GraphTokenResponse;
    const expiresAt = Date.now() + Number(tokens.expires_in ?? 3600) * 1000 - 60_000;
    this.db.saveOAuthTokens({
      encryptedAccessToken: this.crypto.protectLocalSecret(tokens.access_token),
      encryptedRefreshToken: this.crypto.protectLocalSecret(tokens.refresh_token || refreshToken),
      expiresAtMillis: expiresAt,
    });
    return `Bearer ${tokens.access_token}`;
  }

  private mapGraphFolderName(displayName?: string): MailFolder {
    const n = (displayName || '').trim().toLowerCase();
    if (n === 'inbox' || n === 'posteingang') return 'INBOX';
    if (n === 'sent items' || n === 'sent' || n === 'gesendet' || n === 'gesendete elemente')
      return 'SENT';
    if (n === 'drafts' || n === 'entwürfe' || n === 'entwuerfe') return 'DRAFTS';
    if (n === 'junk email' || n === 'junk-e-mail' || n === 'spam' || n === 'junk') return 'SPAM';
    if (n === 'deleted items' || n === 'gelöschte elemente' || n === 'papierkorb' || n === 'trash')
      return 'TRASH';
    if (n === 'archive' || n === 'archiv') return 'ARCHIVE';
    if (n === 'angebote' || n === 'promotions' || n === 'offers') return 'OFFERS';
    if (n === 'newsletter') return 'NEWSLETTER';
    return 'INBOX';
  }

  async syncMailbox(skipOffset = 0): Promise<{
    fetchedCount: number;
    sortedCount: number;
    newlyArrivedUnread: EmailMessage[];
  }> {
    const bearer = await this.getValidBearerToken();
    const settings = this.db.getSettings();
    const rules = this.db.listFilterRules().filter((r) => r.isEnabled);
    const existingMeta = this.db.getEmailSyncMetaByAccount(ACCOUNT_ID_OUTLOOK);
    const existingById = new Map(existingMeta.map((m) => [m.id, m]));

    const foldersResp = await fetch('https://graph.microsoft.com/v1.0/me/mailFolders?$top=50', {
      headers: { Authorization: bearer },
    });
    const folderIdToMailFolder = new Map<string, MailFolder>();
    const folderNameToId = new Map<string, string>();
    if (foldersResp.ok) {
      const fJson = (await foldersResp.json()) as {
        value?: Array<{ id: string; displayName: string }>;
      };
      for (const f of fJson.value ?? []) {
        folderIdToMailFolder.set(f.id, this.mapGraphFolderName(f.displayName));
        folderNameToId.set(f.displayName.toLowerCase(), f.id);
      }
    }

    const limit = settings.syncMaxMessages > 0 ? settings.syncMaxMessages : 100;
    const select =
      'id,conversationId,internetMessageId,internetMessageHeaders,subject,bodyPreview,receivedDateTime,isRead,hasAttachments,importance,parentFolderId,from,toRecipients,ccRecipients,body';
    const url = `https://graph.microsoft.com/v1.0/me/messages?$top=${Math.min(50, limit)}&$skip=${skipOffset}&$orderby=receivedDateTime%20desc&$select=${encodeURIComponent(select)}`;

    const msgResp = await fetch(url, { headers: { Authorization: bearer } });
    if (!msgResp.ok) {
      throw new Error(`Outlook mail sync failed (HTTP ${msgResp.status}).`);
    }
    const payload = (await msgResp.json()) as { value?: GraphMessage[] };
    const items = payload.value ?? [];

    let sortedCount = 0;
    const newlyArrivedUnread: EmailMessage[] = [];
    const mapped: EmailMessage[] = [];

    for (const msg of items) {
      const entityId = `outlook_${msg.id}`;
      const prev = existingById.get(entityId);
      const rawContent = msg.body?.content ?? '';
      const isHtml = (msg.body?.contentType ?? '').toLowerCase() === 'html';
      const bodyText = isHtml
        ? rawContent
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        : rawContent;
      const bodyHtml = isHtml ? rawContent : null;
      const remoteFolder =
        (msg.parentFolderId ? folderIdToMailFolder.get(msg.parentFolderId) : undefined) ?? 'INBOX';

      const headers = msg.internetMessageHeaders ?? [];
      const inReplyTo =
        headers.find((h) => h.name?.toLowerCase() === 'in-reply-to')?.value ?? null;
      const referencesHeader =
        headers.find((h) => h.name?.toLowerCase() === 'references')?.value ?? null;
      const listUnsubscribe =
        headers.find((h) => h.name?.toLowerCase() === 'list-unsubscribe')?.value ?? null;
      const subject = msg.subject?.trim() || '(No Subject)';
      const threadId = msg.conversationId
        ? `graph:${msg.conversationId}`
        : computeThreadId(msg.internetMessageId ?? null, inReplyTo, referencesHeader, subject);

      const initial: EmailMessage = {
        id: entityId,
        remoteId: msg.id,
        accountId: ACCOUNT_ID_OUTLOOK,
        accountEmail: settings.outlookEmail,
        imapUid: null,
        folder: remoteFolder,
        senderName:
          msg.from?.emailAddress?.name ||
          msg.from?.emailAddress?.address?.split('@')[0] ||
          'Unknown',
        senderEmail: msg.from?.emailAddress?.address || '',
        recipients: (msg.toRecipients ?? [])
          .map((r) => r.emailAddress?.address)
          .filter(Boolean)
          .join(', '),
        cc: (msg.ccRecipients ?? [])
          .map((r) => r.emailAddress?.address)
          .filter(Boolean)
          .join(', '),
        subject,
        bodyPreview: (msg.bodyPreview || bodyText).replace(/\s+/g, ' ').slice(0, 160),
        bodyText: bodyText || msg.bodyPreview || '',
        bodyHtml,
        attachments: prev?.attachments ?? [],
        aiReplySuggestions: prev?.aiReplySuggestions ?? null,
        timestamp: msg.receivedDateTime ? Date.parse(msg.receivedDateTime) : Date.now(),
        isRead: Boolean(msg.isRead),
        isStarred: prev?.isStarred ?? false,
        isEncrypted: this.crypto.isEncryptedEnvelope(bodyText),
        hasAttachments: Boolean(msg.hasAttachments),
        importance: msg.importance ?? 'normal',
        aiSummary: prev?.aiSummary ?? null,
        classificationReason: null,
        outlookFolderId: msg.parentFolderId ?? null,
        messageId: msg.internetMessageId ?? null,
        inReplyTo,
        referencesHeader,
        threadId,
        listUnsubscribe,
      };

      let mutePush = false;
      let finalEntity = initial;
      if (remoteFolder === 'INBOX') {
        const classification = classifyEmail(initial, settings, rules);
        mutePush = classification.mutePush;
        if (classification.matchedRuleId) {
          this.db.incrementRuleMatchCount(classification.matchedRuleId);
        }
        if (classification.targetFolder !== 'INBOX') {
          sortedCount++;
          const destId = folderNameToId.get(classification.targetFolder.toLowerCase());
          if (destId) {
            await fetch(`https://graph.microsoft.com/v1.0/me/messages/${msg.id}/move`, {
              method: 'POST',
              headers: { Authorization: bearer, 'Content-Type': 'application/json' },
              body: JSON.stringify({ destinationId: destId }),
            }).catch(() => {});
          }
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
        !prev &&
        !finalEntity.isRead &&
        !mutePush &&
        skipOffset === 0 &&
        existingMeta.length > 0
      ) {
        newlyArrivedUnread.push(finalEntity);
      }
      mapped.push(finalEntity);
    }

    this.db.upsertEmails(mapped);
    this.db.saveSettings({ ...settings, lastSyncTimestamp: Date.now() });
    return { fetchedCount: mapped.length, sortedCount, newlyArrivedUnread };
  }

  async fetchAttachments(email: EmailMessage): Promise<EmailAttachment[]> {
    if (!email.remoteId) return [];
    const bearer = await this.getValidBearerToken();
    const resp = await fetch(
      `https://graph.microsoft.com/v1.0/me/messages/${email.remoteId}/attachments`,
      { headers: { Authorization: bearer } }
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      value?: Array<{
        id?: string;
        name?: string;
        contentType?: string;
        size?: number;
        isInline?: boolean;
        contentBytes?: string;
      }>;
    };
    const list: EmailAttachment[] = (data.value ?? [])
      .filter((a) => !a.isInline)
      .map((a, idx) => ({
        id: a.id || `${email.id}_att_${idx}`,
        fileName: a.name || 'attachment',
        mimeType: a.contentType || 'application/octet-stream',
        sizeBytes: Number(a.size ?? 0),
        contentBase64: a.contentBytes,
      }));
    if (list.length > 0) {
      this.db.updateEmailAttachments(email.id, list);
      const invite = extractInviteFromAttachments(list);
      if (invite && invite.startMillis !== null && !this.db.getCalendarEventByEmailId(email.id)) {
        this.db.upsertCalendarEvent({
          remoteId: `ics_${email.id}`,
          accountId: ACCOUNT_ID_OUTLOOK,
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
          colorIndex: 0,
          linkedEmailId: email.id,
          linkedTaskId: null,
          source: 'ICS_EMAIL',
        });
      }
    }
    return list;
  }

  async sendEmail(params: {
    toList: string[];
    ccList: string[];
    subject: string;
    body: string;
    isHtml: boolean;
    attachments: OutgoingAttachment[];
  }): Promise<void> {
    const bearer = await this.getValidBearerToken();
    const resp = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: { Authorization: bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: params.subject,
          body: {
            contentType: params.isHtml ? 'HTML' : 'Text',
            content: params.body,
          },
          toRecipients: params.toList.map((address) => ({ emailAddress: { address } })),
          ...(params.ccList.length > 0
            ? { ccRecipients: params.ccList.map((address) => ({ emailAddress: { address } })) }
            : {}),
          attachments:
            params.attachments.length > 0
              ? params.attachments.map((att) => ({
                  '@odata.type': '#microsoft.graph.fileAttachment',
                  name: att.fileName,
                  contentType: att.mimeType,
                  contentBytes: att.contentBase64,
                }))
              : undefined,
        },
        saveToSentItems: true,
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status}${errBody ? `: ${errBody.slice(0, 180)}` : ''}`);
    }
  }

  async syncReadStatusRemote(remoteId: string | null, isRead: boolean): Promise<void> {
    if (!remoteId) return;
    try {
      const bearer = await this.getValidBearerToken();
      await fetch(`https://graph.microsoft.com/v1.0/me/messages/${remoteId}`, {
        method: 'PATCH',
        headers: { Authorization: bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead }),
      });
    } catch {
      // Ignore transient network failures
    }
  }

  async syncMoveFolderRemote(remoteId: string | null, target: MailFolder): Promise<void> {
    if (!remoteId) return;
    const wellKnown: Partial<Record<MailFolder, string>> = {
      INBOX: 'inbox',
      SENT: 'sentitems',
      DRAFTS: 'drafts',
      SPAM: 'junkemail',
      TRASH: 'deleteditems',
      ARCHIVE: 'archive',
    };
    const dest = wellKnown[target];
    if (!dest) return;
    try {
      const bearer = await this.getValidBearerToken();
      await fetch(`https://graph.microsoft.com/v1.0/me/messages/${remoteId}/move`, {
        method: 'POST',
        headers: { Authorization: bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinationId: dest }),
      });
    } catch {
      // Ignore transient errors
    }
  }

  async syncDeleteRemote(remoteId: string | null): Promise<void> {
    if (!remoteId) return;
    try {
      const bearer = await this.getValidBearerToken();
      await fetch(`https://graph.microsoft.com/v1.0/me/messages/${remoteId}`, {
        method: 'DELETE',
        headers: { Authorization: bearer },
      });
    } catch {
      // Ignore transient errors
    }
  }

  async syncCalendarEvents(): Promise<number> {
    const bearer = await this.getValidBearerToken();
    const settings = this.db.getSettings();
    const now = Date.now();
    const startIso = new Date(now - 30 * 86_400_000).toISOString();
    const endIso = new Date(now + 180 * 86_400_000).toISOString();

    const url = `https://graph.microsoft.com/v1.0/me/calendarView?startDateTime=${encodeURIComponent(startIso)}&endDateTime=${encodeURIComponent(endIso)}&$top=250&$orderby=start/dateTime%20asc`;
    const resp = await fetch(url, {
      headers: {
        Authorization: bearer,
        Prefer: 'outlook.timezone="UTC"',
      },
    });
    if (!resp.ok) {
      throw new Error(`Outlook calendar sync failed (HTTP ${resp.status}).`);
    }
    const data = (await resp.json()) as {
      value?: Array<{
        id: string;
        subject?: string;
        bodyPreview?: string;
        start?: { dateTime?: string };
        end?: { dateTime?: string };
        isAllDay?: boolean;
        location?: { displayName?: string };
        organizer?: { emailAddress?: { address?: string } };
        attendees?: Array<{ emailAddress?: { address?: string } }>;
        responseStatus?: { response?: string };
      }>;
    };

    let count = 0;
    for (const ev of data.value ?? []) {
      const startMs = ev.start?.dateTime ? Date.parse(`${ev.start.dateTime.replace(/Z$/, '')}Z`) : NaN;
      if (!Number.isFinite(startMs)) continue;
      const endMsRaw = ev.end?.dateTime ? Date.parse(`${ev.end.dateTime.replace(/Z$/, '')}Z`) : NaN;
      const endMs = Number.isFinite(endMsRaw) ? Math.max(endMsRaw, startMs + 900_000) : startMs + 3_600_000;
      const existing = this.db.getCalendarEventByRemoteId(ev.id);

      this.db.upsertCalendarEvent({
        id: existing?.id,
        remoteId: ev.id,
        accountId: ACCOUNT_ID_OUTLOOK,
        accountEmail: settings.outlookEmail,
        title: ev.subject?.trim() || '(Untitled)',
        description: (ev.bodyPreview || '').trim(),
        location: (ev.location?.displayName || '').trim(),
        startMillis: startMs,
        endMillis: endMs,
        isAllDay: Boolean(ev.isAllDay),
        organizer: ev.organizer?.emailAddress?.address || '',
        attendeesCsv: (ev.attendees ?? [])
          .map((a) => a.emailAddress?.address)
          .filter(Boolean)
          .join(', '),
        rsvpStatus: (ev.responseStatus?.response || 'NONE').toUpperCase(),
        recurrence: 'NONE',
        reminderMinutes: 15,
        colorIndex: 0,
        linkedEmailId: null,
        linkedTaskId: null,
        source: 'OUTLOOK',
      });
      count++;
    }
    return count;
  }

  async createCalendarEvent(ev: CalendarEvent): Promise<string> {
    const bearer = await this.getValidBearerToken();
    const attendees = ev.attendeesCsv
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'))
      .map((address) => ({ emailAddress: { address } }));

    const resp = await fetch('https://graph.microsoft.com/v1.0/me/events', {
      method: 'POST',
      headers: { Authorization: bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: ev.title,
        body: { contentType: 'Text', content: ev.description },
        start: { dateTime: new Date(ev.startMillis).toISOString(), timeZone: 'UTC' },
        end: { dateTime: new Date(ev.endMillis).toISOString(), timeZone: 'UTC' },
        isAllDay: ev.isAllDay,
        location: ev.location ? { displayName: ev.location } : undefined,
        attendees,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Failed to create Outlook event (HTTP ${resp.status}).`);
    }
    const created = (await resp.json()) as { id?: string };
    return created.id ?? '';
  }

  async deleteCalendarEvent(remoteId: string): Promise<void> {
    const bearer = await this.getValidBearerToken();
    await fetch(`https://graph.microsoft.com/v1.0/me/events/${remoteId}`, {
      method: 'DELETE',
      headers: { Authorization: bearer },
    }).catch(() => {});
  }
}
