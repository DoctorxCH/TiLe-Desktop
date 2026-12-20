import crypto from 'node:crypto';
import { normalizeAppLanguage } from '../shared/i18n';
import type {
  AiProviderType,
  CalendarSourceType,
  MailFolder,
  SecurityType,
  UserSettings,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { TileDatabase } from './database';
import { diagnostics } from './diagnostics';
import type { FirebaseAuthService } from './firebaseAuthService';

const SYNC_KEY_SALT = 'tile-cloud-sync-v1-salt';
const SYNC_PBKDF2_ITERATIONS = 100_000;
const KV_CLOUD_SYNC_LAST_MS = 'cloud_sync_last_ms';

export interface SyncedImapAccount {
  id: string;
  email: string;
  displayName: string;
  providerName: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: SecurityType;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SecurityType;
  username: string;
  encryptedPasswordSync: string;
  customSignature: string;
  accentColorIndex: number;
  isEnabled: boolean;
}

export interface SyncedFilterRule {
  name: string;
  keywordOrDomain: string;
  targetFolder: MailFolder;
  isEnabled: boolean;
  markAsRead: boolean;
  starEmail: boolean;
  mutePush: boolean;
  isBlacklist: boolean;
}

export interface SyncedCalendarSource {
  name: string;
  type: CalendarSourceType;
  url: string;
  username: string;
  encryptedPasswordSync: string;
  accountEmail: string;
  colorIndex: number;
  isEnabled: boolean;
}

export interface SyncedContact {
  name: string;
  email: string;
  phone: string;
  company: string;
  notes: string;
  isVip: boolean;
  avatarColorIndex: number;
  createdAt: number;
  lastContactedAt: number;
}

export interface SyncedOutlookSession {
  isConnected: boolean;
  email: string;
  displayName: string;
  encryptedRefreshTokenSync: string;
}

export interface CloudSyncPayload {
  settings: Partial<UserSettings>;
  byokApiKeySync?: string;
  outlookSessionSync?: SyncedOutlookSession | null;
  accounts: SyncedImapAccount[];
  filterRules: SyncedFilterRule[];
  calendarSources: SyncedCalendarSource[];
  contacts?: SyncedContact[];
}

export interface CloudSyncStatus {
  lastSyncedAt: number;
  restoredAccounts: number;
  restoredRules: number;
  restoredCalendars: number;
  restoredContacts?: number;
  direction: 'pushed' | 'pulled' | 'merged' | 'noop';
}

/**
 * Portable AES-256-GCM encryption compatible with Android javax.crypto ("AES/GCM/NoPadding")
 * and Node.js crypto. Format: `v1:<ivBase64>:<ciphertextPlus16ByteTagBase64>`.
 */
export function deriveCrossPlatformSyncKey(uid: string): Buffer {
  return crypto.pbkdf2Sync(uid, SYNC_KEY_SALT, SYNC_PBKDF2_ITERATIONS, 32, 'sha256');
}

export function encryptSyncSecret(plain: string, uid: string): string {
  if (!plain) return '';
  const key = deriveCrossPlatformSyncKey(uid);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([enc, tag]);
  return `v1:${iv.toString('base64')}:${combined.toString('base64')}`;
}

export function decryptSyncSecret(encoded: string, uid: string): string {
  if (!encoded || !encoded.startsWith('v1:')) return '';
  const parts = encoded.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = deriveCrossPlatformSyncKey(uid);
    const iv = Buffer.from(parts[1], 'base64');
    const combined = Buffer.from(parts[2], 'base64');
    if (iv.length !== 12 || combined.length < 16) return '';
    const ciphertext = combined.subarray(0, combined.length - 16);
    const authTag = combined.subarray(combined.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Cross-platform Firestore cloud sync for TiLe user settings, signatures,
 * AI prompts, BYOK key, IMAP accounts, filter rules, and calendar sources.
 * Document path: `users/{uid}/sync/bundle`.
 */
export class CloudSyncService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;
  private readonly auth: FirebaseAuthService;

  constructor(db: TileDatabase, cryptoManager: CryptoManager, auth: FirebaseAuthService) {
    this.db = db;
    this.crypto = cryptoManager;
    this.auth = auth;
  }

  getLastSyncedAt(): number {
    const raw = this.db.getKv(KV_CLOUD_SYNC_LAST_MS);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  private setLastSyncedAt(ms: number): void {
    this.db.setKv(KV_CLOUD_SYNC_LAST_MS, String(ms));
  }

  private buildPortableSettings(s: UserSettings): Partial<UserSettings> {
    return {
      outlookSignature: s.outlookSignature,
      outlookAccentColorIndex: s.outlookAccentColorIndex,

      signatureEnabled: s.signatureEnabled,
      signatureText: s.signatureText,
      includeSignatureOnReplies: s.includeSignatureOnReplies,

      sendAsHtml: s.sendAsHtml,
      defaultFont: s.defaultFont,
      defaultFontSizePx: s.defaultFontSizePx,
      defaultTextColorHex: s.defaultTextColorHex,
      defaultHighlightColorHex: s.defaultHighlightColorHex,
      defaultLineHeight: s.defaultLineHeight,

      autoSortEnabled: s.autoSortEnabled,
      autoMoveSpam: s.autoMoveSpam,
      autoMoveOffers: s.autoMoveOffers,
      autoMoveNewsletter: s.autoMoveNewsletter,
      useAiClassification: s.useAiClassification,

      encryptByDefault: s.encryptByDefault,
      autoDecryptIncoming: s.autoDecryptIncoming,
      blockRemoteImages: s.blockRemoteImages,

      mailPushEnabled: s.mailPushEnabled,
      imapIdleEnabled: s.imapIdleEnabled,
      notificationSoundEnabled: s.notificationSoundEnabled,
      notificationPreviewMode: s.notificationPreviewMode,
      notificationInboxOnly: s.notificationInboxOnly,
      quietHoursEnabled: s.quietHoursEnabled,
      quietHoursStartHour: s.quietHoursStartHour,
      quietHoursEndHour: s.quietHoursEndHour,
      vipSendersCsv: s.vipSendersCsv,
      vipBypassQuietHours: s.vipBypassQuietHours,

      syncMaxMessages: s.syncMaxMessages,
      syncAllFolders: s.syncAllFolders,

      dailyReportEnabled: s.dailyReportEnabled,
      dailyReportHour: s.dailyReportHour,
      dailyReportMinute: s.dailyReportMinute,
      dailyReportPushNotification: s.dailyReportPushNotification,

      defaultAiTone: s.defaultAiTone,
      aiAutoProofreadHint: s.aiAutoProofreadHint,
      aiProvider: s.aiProvider,
      byokBaseUrl: s.byokBaseUrl,
      byokModelName: s.byokModelName,
      aiTemperature: s.aiTemperature,
      aiOutputLength: s.aiOutputLength,
      aiGlobalSystemPrompt: s.aiGlobalSystemPrompt,
      aiSummaryPrompt: s.aiSummaryPrompt,
      aiReplyPrompt: s.aiReplyPrompt,
      aiTaskPrompt: s.aiTaskPrompt,
      aiDigestPrompt: s.aiDigestPrompt,
      aiAutoExtractTasks: s.aiAutoExtractTasks,
      aiLanguageMode: s.aiLanguageMode,

      appLanguage: s.appLanguage,
      themeMode: s.themeMode,
      syncIntervalMinutes: s.syncIntervalMinutes,
      readerTextScale: s.readerTextScale,
      compactListDensity: s.compactListDensity,
      showSenderAvatars: s.showSenderAvatars,
      conversationThreadsEnabled: s.conversationThreadsEnabled,
      undoSendDelaySeconds: s.undoSendDelaySeconds,
      markAsReadOnOpen: s.markAsReadOnOpen,
      confirmBeforeDelete: s.confirmBeforeDelete,
      confirmBeforeSend: s.confirmBeforeSend,
      swipeLeftAction: s.swipeLeftAction,
      swipeRightAction: s.swipeRightAction,
    };
  }

  private buildLocalPayload(uid: string): CloudSyncPayload {
    const settings = this.db.getSettings();
    const encByokLocal = this.db.getKv('byok_enc_api_key');
    const plainByok = encByokLocal ? this.crypto.unprotectLocalSecret(encByokLocal) : '';

    // Include Outlook OAuth refresh token (encrypted) matching Android `UserCloudSyncRepository.kt`
    let outlookSessionSync: SyncedOutlookSession | null = null;
    if (settings.isOutlookConnected && settings.outlookEmail) {
      const oauth = this.db.getOAuthTokens();
      const plainRefresh = oauth.encryptedRefreshToken
        ? this.crypto.unprotectLocalSecret(oauth.encryptedRefreshToken)
        : '';
      outlookSessionSync = {
        isConnected: true,
        email: settings.outlookEmail,
        displayName: settings.outlookDisplayName || settings.outlookEmail,
        encryptedRefreshTokenSync: plainRefresh ? encryptSyncSecret(plainRefresh, uid) : '',
      };
    }

    const accounts: SyncedImapAccount[] = this.db.listMailAccounts().map((acc) => {
      const plainPwd = acc.encryptedPassword
        ? this.crypto.unprotectLocalSecret(acc.encryptedPassword)
        : '';
      return {
        id: acc.id,
        email: acc.email,
        displayName: acc.displayName,
        providerName: acc.providerName,
        imapHost: acc.imapHost,
        imapPort: acc.imapPort,
        imapSecurity: acc.imapSecurity,
        smtpHost: acc.smtpHost,
        smtpPort: acc.smtpPort,
        smtpSecurity: acc.smtpSecurity,
        username: acc.username,
        encryptedPasswordSync: encryptSyncSecret(plainPwd, uid),
        customSignature: acc.customSignature,
        accentColorIndex: acc.accentColorIndex,
        isEnabled: acc.isEnabled,
      };
    });

    const filterRules: SyncedFilterRule[] = this.db.listFilterRules().map((r) => ({
      name: r.name,
      keywordOrDomain: r.keywordOrDomain,
      targetFolder: r.targetFolder,
      isEnabled: r.isEnabled,
      markAsRead: r.markAsRead,
      starEmail: r.starEmail,
      mutePush: r.mutePush,
      isBlacklist: r.isBlacklist,
    }));

    const calendarSources: SyncedCalendarSource[] = this.db.listCalendarSources().map((c) => {
      const plainPwd = c.encryptedPassword
        ? this.crypto.unprotectLocalSecret(c.encryptedPassword)
        : '';
      return {
        name: c.name,
        type: c.type,
        url: c.url,
        username: c.username,
        encryptedPasswordSync: encryptSyncSecret(plainPwd, uid),
        accountEmail: c.accountEmail,
        colorIndex: c.colorIndex,
        isEnabled: c.isEnabled,
      };
    });

    const contacts: SyncedContact[] = this.db.listContacts().map((c) => ({
      name: c.name,
      email: c.email,
      phone: c.phone,
      company: c.company,
      notes: c.notes,
      isVip: c.isVip,
      avatarColorIndex: c.avatarColorIndex,
      createdAt: c.createdAt,
      lastContactedAt: c.lastContactedAt,
    }));

    return {
      settings: this.buildPortableSettings(settings),
      byokApiKeySync: plainByok ? encryptSyncSecret(plainByok, uid) : '',
      outlookSessionSync,
      accounts,
      filterRules,
      calendarSources,
      contacts,
    };
  }

  private bundleUrl(projectId: string, databaseId: string, uid: string): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(
      uid
    )}/sync/bundle`;
  }

  async pushToCloud(): Promise<CloudSyncStatus> {
    const { idToken, uid, projectId, databaseId } = await this.auth.getAuthContext();
    const payload = this.buildLocalPayload(uid);
    const payloadJson = JSON.stringify(payload);
    if (payloadJson.length > 440_000) {
      throw new Error('Cloud-Sync Daten überschreiten das maximale Limit.');
    }

    const nowMs = Date.now();
    const url = this.bundleUrl(projectId, databaseId, uid);
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          schemaVersion: { integerValue: '1' },
          payloadJson: { stringValue: payloadJson },
          updatedAtMs: { integerValue: String(nowMs) },
          updatedBy: { stringValue: 'desktop' },
        },
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Cloud-Sync Upload fehlgeschlagen (HTTP ${resp.status}): ${errText.slice(0, 140)}`);
    }

    this.setLastSyncedAt(nowMs);
    diagnostics.record(
      'SYNC',
      'CloudSync',
      `Pushed settings, ${payload.accounts.length} account(s), ${payload.filterRules.length} rule(s) to cloud`
    );
    return {
      lastSyncedAt: nowMs,
      restoredAccounts: 0,
      restoredRules: 0,
      restoredCalendars: 0,
      direction: 'pushed',
    };
  }

  async pullAndMergeFromCloud(forceApply = false): Promise<CloudSyncStatus> {
    const { idToken, uid, projectId, databaseId } = await this.auth.getAuthContext();
    const url = this.bundleUrl(projectId, databaseId, uid);
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });

    if (resp.status === 404) {
      // No cloud backup yet -> upload local state as initial cloud backup
      return this.pushToCloud();
    }

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Cloud-Sync Download fehlgeschlagen (HTTP ${resp.status}): ${errText.slice(0, 140)}`);
    }

    const doc = (await resp.json()) as {
      fields?: {
        payloadJson?: { stringValue?: string };
        updatedAtMs?: { integerValue?: string };
      };
    };
    const rawJson = doc.fields?.payloadJson?.stringValue;
    const remoteUpdatedAt = Number(doc.fields?.updatedAtMs?.integerValue || 0);
    if (!rawJson) {
      return this.pushToCloud();
    }

    const localLastSync = this.getLastSyncedAt();
    if (!forceApply && remoteUpdatedAt > 0 && remoteUpdatedAt <= localLastSync) {
      return {
        lastSyncedAt: localLastSync,
        restoredAccounts: 0,
        restoredRules: 0,
        restoredCalendars: 0,
        direction: 'noop',
      };
    }

    const payload = JSON.parse(rawJson) as Partial<CloudSyncPayload>;

    // 1. Restore portable settings (normalizing Android/Desktop enum differences)
    if (payload.settings) {
      const current = this.db.getSettings();
      const remoteSettings = payload.settings as Partial<UserSettings> & {
        aiProvider?: string;
        appLanguage?: string;
      };
      const rawProvider = String(remoteSettings.aiProvider || '');
      const normalizedProvider: AiProviderType =
        rawProvider === 'TILE_STANDARD' || rawProvider === 'TILE_PRO_AI'
          ? 'TILE_PRO_AI'
          : rawProvider === 'BYOK_OPENROUTER' ||
              rawProvider === 'BYOK_GEMINI' ||
              rawProvider === 'BYOK_OPENAI'
            ? (rawProvider as AiProviderType)
            : current.aiProvider;

      const merged: UserSettings = {
        ...current,
        ...payload.settings,
        aiProvider: normalizedProvider,
        appLanguage: remoteSettings.appLanguage
          ? normalizeAppLanguage(remoteSettings.appLanguage)
          : current.appLanguage,
        isOutlookConnected: current.isOutlookConnected,
        outlookEmail: current.outlookEmail,
        outlookDisplayName: current.outlookDisplayName,
        lastSyncTimestamp: current.lastSyncTimestamp,
        onboardingCompleted: true,
      };
      this.db.saveSettings(merged);
    }

    // 1b. Restore Outlook OAuth session if synced from Android/another device
    let restoredOutlook = false;
    if (payload.outlookSessionSync?.isConnected && payload.outlookSessionSync.email) {
      const current = this.db.getSettings();
      const plainRefresh = decryptSyncSecret(
        payload.outlookSessionSync.encryptedRefreshTokenSync || '',
        uid
      );
      if (plainRefresh && !current.isOutlookConnected) {
        this.db.saveOAuthTokens({
          encryptedAccessToken: '',
          encryptedRefreshToken: this.crypto.protectLocalSecret(plainRefresh),
          expiresAtMillis: 0,
        });
        this.db.saveSettings({
          ...current,
          isOutlookConnected: true,
          outlookEmail: payload.outlookSessionSync.email,
          outlookDisplayName:
            payload.outlookSessionSync.displayName || payload.outlookSessionSync.email,
        });
        restoredOutlook = true;
      }
    }

    // 2. Restore BYOK API key
    if (payload.byokApiKeySync) {
      const plainKey = decryptSyncSecret(payload.byokApiKeySync, uid);
      if (plainKey) {
        this.db.setKv('byok_enc_api_key', this.crypto.protectLocalSecret(plainKey));
      }
    }

    // 3. Restore IMAP accounts (deduplicated by email)
    let restoredAccounts = 0;
    const existingAccounts = this.db.listMailAccounts();
    const existingByEmail = new Map(existingAccounts.map((a) => [a.email.toLowerCase(), a]));

    for (const remoteAcc of payload.accounts ?? []) {
      if (!remoteAcc.email || !remoteAcc.imapHost) continue;
      const plainPwd = decryptSyncSecret(remoteAcc.encryptedPasswordSync || '', uid);
      const existing = existingByEmail.get(remoteAcc.email.toLowerCase());
      const encryptedLocal = plainPwd
        ? this.crypto.protectLocalSecret(plainPwd)
        : existing?.encryptedPassword || '';

      this.db.upsertMailAccount({
        id: existing?.id || remoteAcc.id || `acc_${crypto.randomBytes(6).toString('hex')}`,
        email: remoteAcc.email,
        displayName: remoteAcc.displayName || remoteAcc.email,
        providerName: remoteAcc.providerName || 'IMAP',
        imapHost: remoteAcc.imapHost,
        imapPort: remoteAcc.imapPort || 993,
        imapSecurity: remoteAcc.imapSecurity || 'SSL_TLS',
        smtpHost: remoteAcc.smtpHost || remoteAcc.imapHost.replace(/^imap\./i, 'smtp.'),
        smtpPort: remoteAcc.smtpPort || 465,
        smtpSecurity: remoteAcc.smtpSecurity || 'SSL_TLS',
        username: remoteAcc.username || remoteAcc.email,
        hasPassword: Boolean(encryptedLocal),
        encryptedPassword: encryptedLocal,
        customSignature: remoteAcc.customSignature || '',
        accentColorIndex: remoteAcc.accentColorIndex ?? 0,
        isEnabled: remoteAcc.isEnabled ?? true,
        lastSyncTimestamp: existing?.lastSyncTimestamp ?? 0,
        lastSyncError: existing?.lastSyncError ?? null,
      });
      if (!existing) restoredAccounts++;
    }

    // 4. Restore filter rules (deduplicated by name + keyword)
    let restoredRules = 0;
    const existingRules = this.db.listFilterRules();
    const ruleKeys = new Set(
      existingRules.map((r) => `${r.name.toLowerCase()}|${r.keywordOrDomain.toLowerCase()}`)
    );
    for (const rule of payload.filterRules ?? []) {
      const key = `${(rule.name || '').toLowerCase()}|${(rule.keywordOrDomain || '').toLowerCase()}`;
      if (!rule.keywordOrDomain || ruleKeys.has(key)) continue;
      this.db.insertFilterRule({
        name: rule.name || rule.keywordOrDomain,
        keywordOrDomain: rule.keywordOrDomain,
        targetFolder: rule.targetFolder || 'ARCHIVE',
        isEnabled: rule.isEnabled ?? true,
        markAsRead: rule.markAsRead ?? false,
        starEmail: rule.starEmail ?? false,
        mutePush: rule.mutePush ?? false,
        isBlacklist: rule.isBlacklist ?? false,
      });
      ruleKeys.add(key);
      restoredRules++;
    }

    // 5. Restore calendar sources (deduplicated by URL)
    let restoredCalendars = 0;
    const existingCals = this.db.listCalendarSources();
    const calUrls = new Set(existingCals.map((c) => c.url.trim().toLowerCase()));
    for (const cal of payload.calendarSources ?? []) {
      if (!cal.url || calUrls.has(cal.url.trim().toLowerCase())) continue;
      const plainPwd = decryptSyncSecret(cal.encryptedPasswordSync || '', uid);
      this.db.insertCalendarSource({
        name: cal.name || 'Calendar',
        type: cal.type || 'CALDAV',
        url: cal.url,
        username: cal.username || '',
        encryptedPassword: plainPwd ? this.crypto.protectLocalSecret(plainPwd) : '',
        accountEmail: cal.accountEmail || '',
        colorIndex: cal.colorIndex ?? 0,
        isEnabled: cal.isEnabled ?? true,
        lastSyncTimestamp: 0,
        lastSyncCount: 0,
        lastSyncError: null,
      });
      calUrls.add(cal.url.trim().toLowerCase());
      restoredCalendars++;
    }

    // 6. Restore & merge contacts (deduplicated by lowercase email)
    let restoredContacts = 0;
    const existingContacts = this.db.listContacts();
    const existingContactByEmail = new Map(
      existingContacts.map((c) => [c.email.trim().toLowerCase(), c])
    );
    for (const rc of payload.contacts ?? []) {
      const cleanEmail = (rc.email || '').trim();
      if (!cleanEmail.includes('@')) continue;
      const key = cleanEmail.toLowerCase();
      const prev = existingContactByEmail.get(key);
      if (!prev) {
        this.db.upsertContact({
          name: (rc.name || '').trim() || cleanEmail.split('@')[0],
          email: cleanEmail,
          phone: rc.phone || '',
          company: rc.company || '',
          notes: rc.notes || '',
          isVip: Boolean(rc.isVip),
          avatarColorIndex: rc.avatarColorIndex ?? Math.abs(cleanEmail.length) % 6,
          createdAt: rc.createdAt || Date.now(),
          lastContactedAt: rc.lastContactedAt || 0,
        });
        restoredContacts++;
      } else {
        // Merge richer fields / VIP status if remote has newer info
        const mergedLastContacted = Math.max(prev.lastContactedAt, rc.lastContactedAt || 0);
        if (
          (!prev.phone && rc.phone) ||
          (!prev.company && rc.company) ||
          (!prev.notes && rc.notes) ||
          (rc.isVip && !prev.isVip) ||
          mergedLastContacted > prev.lastContactedAt
        ) {
          this.db.upsertContact({
            ...prev,
            name: prev.name || rc.name || cleanEmail.split('@')[0],
            phone: prev.phone || rc.phone || '',
            company: prev.company || rc.company || '',
            notes: prev.notes || rc.notes || '',
            isVip: prev.isVip || Boolean(rc.isVip),
            lastContactedAt: mergedLastContacted,
          });
        }
      }
    }

    const effectiveTs = remoteUpdatedAt || Date.now();
    this.setLastSyncedAt(effectiveTs);

    // If local device had accounts or contacts not in cloud yet, push merged bundle back!
    const remoteEmails = new Set((payload.accounts ?? []).map((a) => a.email.toLowerCase()));
    const hasLocalOnlyAccounts = existingAccounts.some(
      (a) => !remoteEmails.has(a.email.toLowerCase())
    );
    const remoteContactEmails = new Set(
      (payload.contacts ?? []).map((c) => (c.email || '').trim().toLowerCase())
    );
    const hasLocalOnlyContacts = existingContacts.some(
      (c) => !remoteContactEmails.has(c.email.trim().toLowerCase())
    );
    if (hasLocalOnlyAccounts || hasLocalOnlyContacts) {
      await this.pushToCloud();
      return {
        lastSyncedAt: Date.now(),
        restoredAccounts: restoredAccounts + (restoredOutlook ? 1 : 0),
        restoredRules,
        restoredCalendars,
        restoredContacts,
        direction: 'merged',
      };
    }

    diagnostics.record(
      'SYNC',
      'CloudSync',
      `Pulled cloud bundle: +${restoredAccounts} account(s), +${restoredRules} rule(s), +${restoredCalendars} calendar(s), +${restoredContacts} contact(s)`
    );
    return {
      lastSyncedAt: effectiveTs,
      restoredAccounts: restoredAccounts + (restoredOutlook ? 1 : 0),
      restoredRules,
      restoredCalendars,
      restoredContacts,
      direction: 'pulled',
    };
  }
}
