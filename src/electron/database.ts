import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { DEFAULT_USER_SETTINGS } from '../shared/defaults';
import { detectSystemLanguage } from '../shared/i18n';
import type {
  AppContact,
  CalendarEvent,
  CalendarSource,
  DailyReport,
  EmailAttachment,
  EmailMessage,
  EncryptionKey,
  FilterRule,
  MailAccount,
  MailFolder,
  SmartReplyBundle,
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskSubtask,
  UserSettings,
} from '../shared/types';

export interface StoredOAuthTokens {
  encryptedAccessToken: string;
  encryptedRefreshToken: string;
  expiresAtMillis: number;
}

export interface StoredMailAccountRow extends MailAccount {
  encryptedPassword: string;
}

export interface StoredCalendarSourceRow extends CalendarSource {
  encryptedPassword: string;
}

/**
 * Persistent SQLite storage powered by sql.js (WASM) with atomic disk snapshots.
 */
export class TileDatabase {
  private readonly dbPath: string;
  private db!: Database;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, 'tile_desktop.sqlite');
  }

  async init(): Promise<void> {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const SQL = await initSqlJs({
      locateFile: () => wasmPath,
    });
    if (fs.existsSync(this.dbPath)) {
      const buf = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(buf);
    } else {
      this.db = new SQL.Database();
    }
    this.createSchema();
    this.flushSync();
  }

  private createSchema(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mail_accounts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        displayName TEXT NOT NULL,
        providerName TEXT NOT NULL,
        imapHost TEXT NOT NULL,
        imapPort INTEGER NOT NULL DEFAULT 993,
        imapSecurity TEXT NOT NULL DEFAULT 'SSL_TLS',
        smtpHost TEXT NOT NULL,
        smtpPort INTEGER NOT NULL DEFAULT 465,
        smtpSecurity TEXT NOT NULL DEFAULT 'SSL_TLS',
        username TEXT NOT NULL,
        encryptedPassword TEXT NOT NULL,
        customSignature TEXT NOT NULL DEFAULT '',
        accentColorIndex INTEGER NOT NULL DEFAULT 0,
        isEnabled INTEGER NOT NULL DEFAULT 1,
        lastSyncTimestamp INTEGER NOT NULL DEFAULT 0,
        lastSyncError TEXT
      );

      CREATE TABLE IF NOT EXISTS emails (
        id TEXT PRIMARY KEY,
        remoteId TEXT,
        accountId TEXT NOT NULL,
        accountEmail TEXT NOT NULL DEFAULT '',
        imapUid INTEGER,
        folder TEXT NOT NULL DEFAULT 'INBOX',
        senderName TEXT NOT NULL,
        senderEmail TEXT NOT NULL,
        recipients TEXT NOT NULL DEFAULT '',
        cc TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        bodyPreview TEXT NOT NULL DEFAULT '',
        bodyText TEXT NOT NULL DEFAULT '',
        bodyHtml TEXT,
        attachmentsJson TEXT NOT NULL DEFAULT '',
        aiReplySuggestionsJson TEXT,
        timestamp INTEGER NOT NULL,
        isRead INTEGER NOT NULL DEFAULT 0,
        isStarred INTEGER NOT NULL DEFAULT 0,
        isEncrypted INTEGER NOT NULL DEFAULT 0,
        hasAttachments INTEGER NOT NULL DEFAULT 0,
        importance TEXT NOT NULL DEFAULT 'normal',
        aiSummary TEXT,
        classificationReason TEXT,
        outlookFolderId TEXT,
        messageId TEXT,
        inReplyTo TEXT,
        referencesHeader TEXT,
        threadId TEXT NOT NULL DEFAULT '',
        listUnsubscribe TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_emails_folder_ts ON emails(folder, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_emails_acc_folder_ts ON emails(accountId, folder, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_emails_thread ON emails(threadId);

      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        dueDate INTEGER,
        priority TEXT NOT NULL DEFAULT 'MEDIUM',
        isCompleted INTEGER NOT NULL DEFAULT 0,
        linkedEmailId TEXT,
        accountId TEXT,
        createdAt INTEGER NOT NULL,
        isAiExtracted INTEGER NOT NULL DEFAULT 0,
        isMyDay INTEGER NOT NULL DEFAULT 0,
        isImportant INTEGER NOT NULL DEFAULT 0,
        listName TEXT NOT NULL DEFAULT 'Tasks',
        subtasksJson TEXT NOT NULL DEFAULT '',
        reminderAt INTEGER,
        recurrence TEXT NOT NULL DEFAULT 'NONE',
        linkedEventId INTEGER
      );

      CREATE TABLE IF NOT EXISTS calendar_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        remoteId TEXT,
        accountId TEXT NOT NULL DEFAULT 'local',
        accountEmail TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        startMillis INTEGER NOT NULL,
        endMillis INTEGER NOT NULL,
        isAllDay INTEGER NOT NULL DEFAULT 0,
        organizer TEXT NOT NULL DEFAULT '',
        attendeesCsv TEXT NOT NULL DEFAULT '',
        rsvpStatus TEXT NOT NULL DEFAULT 'ACCEPTED',
        recurrence TEXT NOT NULL DEFAULT 'NONE',
        reminderMinutes INTEGER NOT NULL DEFAULT 15,
        colorIndex INTEGER NOT NULL DEFAULT 0,
        linkedEmailId TEXT,
        linkedTaskId INTEGER,
        source TEXT NOT NULL DEFAULT 'LOCAL'
      );

      CREATE INDEX IF NOT EXISTS idx_events_start ON calendar_events(startMillis);

      CREATE TABLE IF NOT EXISTS calendar_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'CALDAV',
        url TEXT NOT NULL,
        username TEXT NOT NULL DEFAULT '',
        encryptedPassword TEXT NOT NULL DEFAULT '',
        accountEmail TEXT NOT NULL DEFAULT '',
        colorIndex INTEGER NOT NULL DEFAULT 1,
        isEnabled INTEGER NOT NULL DEFAULT 1,
        lastSyncTimestamp INTEGER NOT NULL DEFAULT 0,
        lastSyncCount INTEGER NOT NULL DEFAULT 0,
        lastSyncError TEXT
      );

      CREATE TABLE IF NOT EXISTS app_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL DEFAULT '',
        company TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        isVip INTEGER NOT NULL DEFAULT 0,
        avatarColorIndex INTEGER NOT NULL DEFAULT 0,
        createdAt INTEGER NOT NULL,
        lastContactedAt INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS encryption_keys (
        email TEXT PRIMARY KEY,
        displayName TEXT NOT NULL,
        publicKeyBase64 TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        addedAt INTEGER NOT NULL,
        isVerified INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS daily_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dateLabel TEXT NOT NULL,
        generatedAt INTEGER NOT NULL,
        totalEmailsCount INTEGER NOT NULL,
        unreadCount INTEGER NOT NULL,
        spamMovedCount INTEGER NOT NULL,
        offersMovedCount INTEGER NOT NULL,
        newsletterMovedCount INTEGER NOT NULL,
        executiveSummary TEXT NOT NULL,
        actionItemsJoined TEXT NOT NULL,
        highlightsJoined TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS filter_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        keywordOrDomain TEXT NOT NULL,
        targetFolder TEXT NOT NULL,
        isEnabled INTEGER NOT NULL DEFAULT 1,
        matchCount INTEGER NOT NULL DEFAULT 0,
        markAsRead INTEGER NOT NULL DEFAULT 0,
        starEmail INTEGER NOT NULL DEFAULT 0,
        mutePush INTEGER NOT NULL DEFAULT 0,
        isBlacklist INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  private schedulePersist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.flushSync();
    }, 180);
  }

  flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.db) return;
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  private queryAll<T extends Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    stmt.free();
    return rows;
  }

  private queryOne<T extends Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = []
  ): T | null {
    const rows = this.queryAll<T>(sql, params);
    return rows[0] ?? null;
  }

  private run(sql: string, params: SqlValue[] = []): void {
    this.db.run(sql, params);
    this.schedulePersist();
  }

  // --- Settings & Secrets ---
  getKv(key: string): string | null {
    const row = this.queryOne<{ value: string }>('SELECT value FROM kv_store WHERE key = ?', [key]);
    return row ? row.value : null;
  }

  setKv(key: string, value: string): void {
    this.run('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', [key, value]);
  }

  deleteKv(key: string): void {
    this.run('DELETE FROM kv_store WHERE key = ?', [key]);
  }

  getSettings(): UserSettings {
    const raw = this.getKv('user_settings');
    const byokKey = this.getKv('byok_enc_api_key');
    if (!raw) {
      return {
        ...DEFAULT_USER_SETTINGS,
        appLanguage: detectSystemLanguage(),
        hasByokApiKey: Boolean(byokKey),
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      return {
        ...DEFAULT_USER_SETTINGS,
        ...parsed,
        hasByokApiKey: Boolean(byokKey),
      };
    } catch {
      return { ...DEFAULT_USER_SETTINGS, hasByokApiKey: Boolean(byokKey) };
    }
  }

  saveSettings(settings: UserSettings): UserSettings {
    const clean = { ...settings };
    this.setKv('user_settings', JSON.stringify(clean));
    return this.getSettings();
  }

  getOAuthTokens(): StoredOAuthTokens {
    return {
      encryptedAccessToken: this.getKv('oauth_access_token') ?? '',
      encryptedRefreshToken: this.getKv('oauth_refresh_token') ?? '',
      expiresAtMillis: Number(this.getKv('oauth_expires_at') ?? '0'),
    };
  }

  saveOAuthTokens(tokens: StoredOAuthTokens): void {
    this.setKv('oauth_access_token', tokens.encryptedAccessToken);
    if (tokens.encryptedRefreshToken) {
      this.setKv('oauth_refresh_token', tokens.encryptedRefreshToken);
    }
    this.setKv('oauth_expires_at', String(tokens.expiresAtMillis));
  }

  clearOAuthTokens(): void {
    this.deleteKv('oauth_access_token');
    this.deleteKv('oauth_refresh_token');
    this.deleteKv('oauth_expires_at');
  }

  // --- Mail Accounts ---
  private mapAccount(row: Record<string, SqlValue>): StoredMailAccountRow {
    const pw = String(row.encryptedPassword ?? '');
    return {
      id: String(row.id),
      email: String(row.email),
      displayName: String(row.displayName),
      providerName: String(row.providerName),
      imapHost: String(row.imapHost),
      imapPort: Number(row.imapPort ?? 993),
      imapSecurity: String(row.imapSecurity ?? 'SSL_TLS') as MailAccount['imapSecurity'],
      smtpHost: String(row.smtpHost),
      smtpPort: Number(row.smtpPort ?? 465),
      smtpSecurity: String(row.smtpSecurity ?? 'SSL_TLS') as MailAccount['smtpSecurity'],
      username: String(row.username),
      encryptedPassword: pw,
      hasPassword: pw.length > 0,
      customSignature: String(row.customSignature ?? ''),
      accentColorIndex: Number(row.accentColorIndex ?? 0),
      isEnabled: Number(row.isEnabled ?? 1) === 1,
      lastSyncTimestamp: Number(row.lastSyncTimestamp ?? 0),
      lastSyncError: row.lastSyncError ? String(row.lastSyncError) : null,
    };
  }

  listMailAccounts(): StoredMailAccountRow[] {
    return this.queryAll('SELECT * FROM mail_accounts ORDER BY email ASC').map((r) =>
      this.mapAccount(r)
    );
  }

  listPublicMailAccounts(): MailAccount[] {
    return this.listMailAccounts().map(({ encryptedPassword: _pw, ...pub }) => pub);
  }

  getMailAccount(id: string): StoredMailAccountRow | null {
    const row = this.queryOne('SELECT * FROM mail_accounts WHERE id = ?', [id]);
    return row ? this.mapAccount(row) : null;
  }

  upsertMailAccount(acc: StoredMailAccountRow): void {
    this.run(
      `INSERT OR REPLACE INTO mail_accounts (
        id, email, displayName, providerName, imapHost, imapPort, imapSecurity,
        smtpHost, smtpPort, smtpSecurity, username, encryptedPassword,
        customSignature, accentColorIndex, isEnabled, lastSyncTimestamp, lastSyncError
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        acc.id,
        acc.email,
        acc.displayName,
        acc.providerName,
        acc.imapHost,
        acc.imapPort,
        acc.imapSecurity,
        acc.smtpHost,
        acc.smtpPort,
        acc.smtpSecurity,
        acc.username,
        acc.encryptedPassword,
        acc.customSignature,
        acc.accentColorIndex,
        acc.isEnabled ? 1 : 0,
        acc.lastSyncTimestamp,
        acc.lastSyncError,
      ]
    );
  }

  updateMailAccountSyncStatus(id: string, ts: number, errorMsg: string | null): void {
    this.run('UPDATE mail_accounts SET lastSyncTimestamp = ?, lastSyncError = ? WHERE id = ?', [
      ts,
      errorMsg,
      id,
    ]);
  }

  setMailAccountEnabled(id: string, enabled: boolean): void {
    this.run('UPDATE mail_accounts SET isEnabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
  }

  updateMailAccountColor(id: string, colorIndex: number): void {
    this.run('UPDATE mail_accounts SET accentColorIndex = ? WHERE id = ?', [colorIndex, id]);
  }

  updateMailAccountSignature(id: string, signature: string): void {
    this.run('UPDATE mail_accounts SET customSignature = ? WHERE id = ?', [signature, id]);
  }

  deleteMailAccount(id: string): void {
    this.run('DELETE FROM emails WHERE accountId = ?', [id]);
    this.run('DELETE FROM mail_accounts WHERE id = ?', [id]);
  }

  // --- Emails ---
  private mapEmail(row: Record<string, SqlValue>): EmailMessage {
    let attachments: EmailAttachment[] = [];
    const rawAtt = String(row.attachmentsJson ?? '');
    if (rawAtt) {
      try {
        attachments = JSON.parse(rawAtt) as EmailAttachment[];
      } catch {
        attachments = [];
      }
    }
    let aiReplySuggestions: SmartReplyBundle | null = null;
    const rawReplies = row.aiReplySuggestionsJson ? String(row.aiReplySuggestionsJson) : '';
    if (rawReplies) {
      try {
        aiReplySuggestions = JSON.parse(rawReplies) as SmartReplyBundle;
      } catch {
        aiReplySuggestions = null;
      }
    }
    return {
      id: String(row.id),
      remoteId: row.remoteId ? String(row.remoteId) : null,
      accountId: String(row.accountId),
      accountEmail: String(row.accountEmail ?? ''),
      imapUid: row.imapUid !== null && row.imapUid !== undefined ? Number(row.imapUid) : null,
      folder: String(row.folder ?? 'INBOX') as MailFolder,
      senderName: String(row.senderName ?? ''),
      senderEmail: String(row.senderEmail ?? ''),
      recipients: String(row.recipients ?? ''),
      cc: String(row.cc ?? ''),
      subject: String(row.subject ?? ''),
      bodyPreview: String(row.bodyPreview ?? ''),
      bodyText: String(row.bodyText ?? ''),
      bodyHtml: row.bodyHtml ? String(row.bodyHtml) : null,
      attachments,
      aiReplySuggestions,
      timestamp: Number(row.timestamp ?? 0),
      isRead: Number(row.isRead ?? 0) === 1,
      isStarred: Number(row.isStarred ?? 0) === 1,
      isEncrypted: Number(row.isEncrypted ?? 0) === 1,
      hasAttachments: Number(row.hasAttachments ?? 0) === 1,
      importance: String(row.importance ?? 'normal'),
      aiSummary: row.aiSummary ? String(row.aiSummary) : null,
      classificationReason: row.classificationReason ? String(row.classificationReason) : null,
      outlookFolderId: row.outlookFolderId ? String(row.outlookFolderId) : null,
      messageId: row.messageId ? String(row.messageId) : null,
      inReplyTo: row.inReplyTo ? String(row.inReplyTo) : null,
      referencesHeader: row.referencesHeader ? String(row.referencesHeader) : null,
      threadId: String(row.threadId ?? ''),
      listUnsubscribe: row.listUnsubscribe ? String(row.listUnsubscribe) : null,
    };
  }

  listEmails(limit = 1500): EmailMessage[] {
    return this.queryAll('SELECT * FROM emails ORDER BY timestamp DESC LIMIT ?', [limit]).map((r) =>
      this.mapEmail(r)
    );
  }

  getEmailById(id: string): EmailMessage | null {
    const row = this.queryOne('SELECT * FROM emails WHERE id = ?', [id]);
    return row ? this.mapEmail(row) : null;
  }

  getEmailSyncMetaByAccount(accountId: string): Array<{
    id: string;
    imapUid: number | null;
    folder: MailFolder;
    isRead: boolean;
    isStarred: boolean;
    hasAttachments: boolean;
    aiSummary: string | null;
    aiReplySuggestions: SmartReplyBundle | null;
    threadId: string;
    listUnsubscribe: string | null;
    attachments: EmailAttachment[];
  }> {
    return this.queryAll('SELECT * FROM emails WHERE accountId = ?', [accountId]).map((r) => {
      const m = this.mapEmail(r);
      return {
        id: m.id,
        imapUid: m.imapUid,
        folder: m.folder,
        isRead: m.isRead,
        isStarred: m.isStarred,
        hasAttachments: m.hasAttachments,
        aiSummary: m.aiSummary,
        aiReplySuggestions: m.aiReplySuggestions,
        threadId: m.threadId,
        listUnsubscribe: m.listUnsubscribe,
        attachments: m.attachments,
      };
    });
  }

  upsertEmails(emails: EmailMessage[]): void {
    if (emails.length === 0) return;
    this.db.run('BEGIN TRANSACTION');
    try {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO emails (
          id, remoteId, accountId, accountEmail, imapUid, folder,
          senderName, senderEmail, recipients, cc, subject,
          bodyPreview, bodyText, bodyHtml, attachmentsJson, aiReplySuggestionsJson,
          timestamp, isRead, isStarred, isEncrypted, hasAttachments,
          importance, aiSummary, classificationReason, outlookFolderId,
          messageId, inReplyTo, referencesHeader, threadId, listUnsubscribe
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const e of emails) {
        stmt.run([
          e.id,
          e.remoteId,
          e.accountId,
          e.accountEmail,
          e.imapUid,
          e.folder,
          e.senderName,
          e.senderEmail,
          e.recipients,
          e.cc,
          e.subject,
          e.bodyPreview,
          e.bodyText,
          e.bodyHtml,
          e.attachments.length > 0 ? JSON.stringify(e.attachments) : '',
          e.aiReplySuggestions ? JSON.stringify(e.aiReplySuggestions) : null,
          e.timestamp,
          e.isRead ? 1 : 0,
          e.isStarred ? 1 : 0,
          e.isEncrypted ? 1 : 0,
          e.hasAttachments ? 1 : 0,
          e.importance,
          e.aiSummary,
          e.classificationReason,
          e.outlookFolderId,
          e.messageId,
          e.inReplyTo,
          e.referencesHeader,
          e.threadId,
          e.listUnsubscribe,
        ]);
      }
      stmt.free();
      this.db.run('COMMIT');
      this.schedulePersist();
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }
  }

  setEmailReadStatus(id: string, isRead: boolean): void {
    this.run('UPDATE emails SET isRead = ? WHERE id = ?', [isRead ? 1 : 0, id]);
  }

  setEmailStarred(id: string, isStarred: boolean): void {
    this.run('UPDATE emails SET isStarred = ? WHERE id = ?', [isStarred ? 1 : 0, id]);
  }

  moveEmailToFolder(id: string, folder: MailFolder, reason: string | null): void {
    this.run('UPDATE emails SET folder = ?, classificationReason = ? WHERE id = ?', [
      folder,
      reason,
      id,
    ]);
  }

  updateEmailSummary(id: string, summary: string): void {
    this.run('UPDATE emails SET aiSummary = ? WHERE id = ?', [summary, id]);
  }

  updateEmailSmartReplies(id: string, bundle: SmartReplyBundle): void {
    this.run('UPDATE emails SET aiReplySuggestionsJson = ? WHERE id = ?', [
      JSON.stringify(bundle),
      id,
    ]);
  }

  updateEmailAttachments(id: string, attachments: EmailAttachment[]): void {
    this.run('UPDATE emails SET attachmentsJson = ?, hasAttachments = ? WHERE id = ?', [
      JSON.stringify(attachments),
      attachments.length > 0 ? 1 : 0,
      id,
    ]);
  }

  deleteEmailById(id: string): void {
    this.run('DELETE FROM emails WHERE id = ?', [id]);
  }

  getEmailCount(): number {
    const row = this.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM emails');
    return Number(row?.cnt ?? 0);
  }

  // --- Tasks ---
  private mapTask(row: Record<string, SqlValue>): TaskItem {
    let subtasks: TaskSubtask[] = [];
    const rawSub = String(row.subtasksJson ?? '');
    if (rawSub) {
      try {
        subtasks = JSON.parse(rawSub) as TaskSubtask[];
      } catch {
        subtasks = [];
      }
    }
    return {
      id: Number(row.id),
      title: String(row.title),
      description: String(row.description ?? ''),
      dueDate: row.dueDate !== null && row.dueDate !== undefined ? Number(row.dueDate) : null,
      priority: String(row.priority ?? 'MEDIUM') as TaskPriority,
      isCompleted: Number(row.isCompleted ?? 0) === 1,
      linkedEmailId: row.linkedEmailId ? String(row.linkedEmailId) : null,
      accountId: row.accountId ? String(row.accountId) : null,
      createdAt: Number(row.createdAt ?? 0),
      isAiExtracted: Number(row.isAiExtracted ?? 0) === 1,
      isMyDay: Number(row.isMyDay ?? 0) === 1,
      isImportant: Number(row.isImportant ?? 0) === 1,
      listName: String(row.listName ?? 'Tasks'),
      subtasks,
      reminderAt:
        row.reminderAt !== null && row.reminderAt !== undefined ? Number(row.reminderAt) : null,
      recurrence: String(row.recurrence ?? 'NONE') as TaskRecurrence,
      linkedEventId:
        row.linkedEventId !== null && row.linkedEventId !== undefined
          ? Number(row.linkedEventId)
          : null,
    };
  }

  listTasks(): TaskItem[] {
    return this.queryAll(
      'SELECT * FROM tasks ORDER BY isCompleted ASC, isImportant DESC, createdAt DESC'
    ).map((r) => this.mapTask(r));
  }

  upsertTask(task: Omit<TaskItem, 'id'> & { id?: number }): number {
    if (task.id && task.id > 0) {
      this.run(
        `UPDATE tasks SET title=?, description=?, dueDate=?, priority=?, isCompleted=?,
         linkedEmailId=?, accountId=?, isAiExtracted=?, isMyDay=?, isImportant=?,
         listName=?, subtasksJson=?, reminderAt=?, recurrence=?, linkedEventId=? WHERE id=?`,
        [
          task.title,
          task.description,
          task.dueDate,
          task.priority,
          task.isCompleted ? 1 : 0,
          task.linkedEmailId,
          task.accountId,
          task.isAiExtracted ? 1 : 0,
          task.isMyDay ? 1 : 0,
          task.isImportant ? 1 : 0,
          task.listName,
          JSON.stringify(task.subtasks),
          task.reminderAt,
          task.recurrence,
          task.linkedEventId,
          task.id,
        ]
      );
      return task.id;
    }
    this.run(
      `INSERT INTO tasks (
        title, description, dueDate, priority, isCompleted, linkedEmailId, accountId,
        createdAt, isAiExtracted, isMyDay, isImportant, listName, subtasksJson,
        reminderAt, recurrence, linkedEventId
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.title,
        task.description,
        task.dueDate,
        task.priority,
        task.isCompleted ? 1 : 0,
        task.linkedEmailId,
        task.accountId,
        task.createdAt || Date.now(),
        task.isAiExtracted ? 1 : 0,
        task.isMyDay ? 1 : 0,
        task.isImportant ? 1 : 0,
        task.listName,
        JSON.stringify(task.subtasks),
        task.reminderAt,
        task.recurrence,
        task.linkedEventId,
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  deleteTask(id: number): void {
    this.run('DELETE FROM tasks WHERE id = ?', [id]);
  }

  // --- Calendar Events & Sources ---
  private mapCalendarEvent(row: Record<string, SqlValue>): CalendarEvent {
    return {
      id: Number(row.id),
      remoteId: row.remoteId ? String(row.remoteId) : null,
      accountId: String(row.accountId ?? 'local'),
      accountEmail: String(row.accountEmail ?? ''),
      title: String(row.title),
      description: String(row.description ?? ''),
      location: String(row.location ?? ''),
      startMillis: Number(row.startMillis),
      endMillis: Number(row.endMillis),
      isAllDay: Number(row.isAllDay ?? 0) === 1,
      organizer: String(row.organizer ?? ''),
      attendeesCsv: String(row.attendeesCsv ?? ''),
      rsvpStatus: String(row.rsvpStatus ?? 'ACCEPTED'),
      recurrence: String(row.recurrence ?? 'NONE') as TaskRecurrence,
      reminderMinutes: Number(row.reminderMinutes ?? 15),
      colorIndex: Number(row.colorIndex ?? 0),
      linkedEmailId: row.linkedEmailId ? String(row.linkedEmailId) : null,
      linkedTaskId:
        row.linkedTaskId !== null && row.linkedTaskId !== undefined
          ? Number(row.linkedTaskId)
          : null,
      source: String(row.source ?? 'LOCAL') as CalendarEvent['source'],
    };
  }

  listCalendarEvents(): CalendarEvent[] {
    return this.queryAll('SELECT * FROM calendar_events ORDER BY startMillis ASC').map((r) =>
      this.mapCalendarEvent(r)
    );
  }

  getCalendarEventByRemoteId(remoteId: string): CalendarEvent | null {
    const row = this.queryOne('SELECT * FROM calendar_events WHERE remoteId = ?', [remoteId]);
    return row ? this.mapCalendarEvent(row) : null;
  }

  getCalendarEventByEmailId(emailId: string): CalendarEvent | null {
    const row = this.queryOne('SELECT * FROM calendar_events WHERE linkedEmailId = ?', [emailId]);
    return row ? this.mapCalendarEvent(row) : null;
  }

  upsertCalendarEvent(ev: Omit<CalendarEvent, 'id'> & { id?: number }): number {
    if (ev.id && ev.id > 0) {
      this.run(
        `UPDATE calendar_events SET remoteId=?, accountId=?, accountEmail=?, title=?, description=?,
         location=?, startMillis=?, endMillis=?, isAllDay=?, organizer=?, attendeesCsv=?, rsvpStatus=?,
         recurrence=?, reminderMinutes=?, colorIndex=?, linkedEmailId=?, linkedTaskId=?, source=?
         WHERE id=?`,
        [
          ev.remoteId,
          ev.accountId,
          ev.accountEmail,
          ev.title,
          ev.description,
          ev.location,
          ev.startMillis,
          ev.endMillis,
          ev.isAllDay ? 1 : 0,
          ev.organizer,
          ev.attendeesCsv,
          ev.rsvpStatus,
          ev.recurrence,
          ev.reminderMinutes,
          ev.colorIndex,
          ev.linkedEmailId,
          ev.linkedTaskId,
          ev.source,
          ev.id,
        ]
      );
      return ev.id;
    }
    this.run(
      `INSERT INTO calendar_events (
        remoteId, accountId, accountEmail, title, description, location,
        startMillis, endMillis, isAllDay, organizer, attendeesCsv, rsvpStatus,
        recurrence, reminderMinutes, colorIndex, linkedEmailId, linkedTaskId, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ev.remoteId,
        ev.accountId,
        ev.accountEmail,
        ev.title,
        ev.description,
        ev.location,
        ev.startMillis,
        ev.endMillis,
        ev.isAllDay ? 1 : 0,
        ev.organizer,
        ev.attendeesCsv,
        ev.rsvpStatus,
        ev.recurrence,
        ev.reminderMinutes,
        ev.colorIndex,
        ev.linkedEmailId,
        ev.linkedTaskId,
        ev.source,
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  deleteCalendarEvent(id: number): void {
    this.run('DELETE FROM calendar_events WHERE id = ?', [id]);
  }

  deleteCalendarEventsByAccount(accountId: string): void {
    this.run('DELETE FROM calendar_events WHERE accountId = ?', [accountId]);
  }

  private mapCalendarSource(row: Record<string, SqlValue>): StoredCalendarSourceRow {
    const pw = String(row.encryptedPassword ?? '');
    return {
      id: Number(row.id),
      name: String(row.name),
      type: String(row.type ?? 'CALDAV') as CalendarSource['type'],
      url: String(row.url),
      username: String(row.username ?? ''),
      encryptedPassword: pw,
      hasPassword: pw.length > 0,
      accountEmail: String(row.accountEmail ?? ''),
      colorIndex: Number(row.colorIndex ?? 1),
      isEnabled: Number(row.isEnabled ?? 1) === 1,
      lastSyncTimestamp: Number(row.lastSyncTimestamp ?? 0),
      lastSyncCount: Number(row.lastSyncCount ?? 0),
      lastSyncError: row.lastSyncError ? String(row.lastSyncError) : null,
    };
  }

  listCalendarSources(): StoredCalendarSourceRow[] {
    return this.queryAll('SELECT * FROM calendar_sources ORDER BY name ASC').map((r) =>
      this.mapCalendarSource(r)
    );
  }

  listPublicCalendarSources(): CalendarSource[] {
    return this.listCalendarSources().map(({ encryptedPassword: _pw, ...pub }) => pub);
  }

  insertCalendarSource(src: Omit<StoredCalendarSourceRow, 'id' | 'hasPassword'>): number {
    this.run(
      `INSERT INTO calendar_sources (
        name, type, url, username, encryptedPassword, accountEmail,
        colorIndex, isEnabled, lastSyncTimestamp, lastSyncCount, lastSyncError
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        src.name,
        src.type,
        src.url,
        src.username,
        src.encryptedPassword,
        src.accountEmail,
        src.colorIndex,
        src.isEnabled ? 1 : 0,
        src.lastSyncTimestamp,
        src.lastSyncCount,
        src.lastSyncError,
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  setCalendarSourceEnabled(id: number, enabled: boolean): void {
    this.run('UPDATE calendar_sources SET isEnabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
  }

  updateCalendarSourceSyncStatus(
    id: number,
    ts: number,
    count: number,
    errorMsg: string | null
  ): void {
    this.run(
      'UPDATE calendar_sources SET lastSyncTimestamp = ?, lastSyncCount = ?, lastSyncError = ? WHERE id = ?',
      [ts, count, errorMsg, id]
    );
  }

  deleteCalendarSource(id: number): void {
    this.deleteCalendarEventsByAccount(`cal_src_${id}`);
    this.run('DELETE FROM calendar_sources WHERE id = ?', [id]);
  }

  // --- Contacts ---
  private mapContact(row: Record<string, SqlValue>): AppContact {
    return {
      id: Number(row.id),
      name: String(row.name),
      email: String(row.email),
      phone: String(row.phone ?? ''),
      company: String(row.company ?? ''),
      notes: String(row.notes ?? ''),
      isVip: Number(row.isVip ?? 0) === 1,
      avatarColorIndex: Number(row.avatarColorIndex ?? 0),
      createdAt: Number(row.createdAt ?? 0),
      lastContactedAt: Number(row.lastContactedAt ?? 0),
    };
  }

  listContacts(): AppContact[] {
    return this.queryAll('SELECT * FROM app_contacts ORDER BY isVip DESC, name ASC').map((r) =>
      this.mapContact(r)
    );
  }

  getContactByEmail(email: string): AppContact | null {
    const row = this.queryOne('SELECT * FROM app_contacts WHERE LOWER(email) = LOWER(?)', [
      email.trim(),
    ]);
    return row ? this.mapContact(row) : null;
  }

  upsertContact(c: Omit<AppContact, 'id'> & { id?: number }): number {
    if (c.id && c.id > 0) {
      this.run(
        `UPDATE app_contacts SET name=?, email=?, phone=?, company=?, notes=?, isVip=?, avatarColorIndex=?, lastContactedAt=? WHERE id=?`,
        [
          c.name,
          c.email,
          c.phone,
          c.company,
          c.notes,
          c.isVip ? 1 : 0,
          c.avatarColorIndex,
          c.lastContactedAt,
          c.id,
        ]
      );
      return c.id;
    }
    this.run(
      `INSERT OR REPLACE INTO app_contacts (
        name, email, phone, company, notes, isVip, avatarColorIndex, createdAt, lastContactedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        c.name,
        c.email,
        c.phone,
        c.company,
        c.notes,
        c.isVip ? 1 : 0,
        c.avatarColorIndex,
        c.createdAt || Date.now(),
        c.lastContactedAt || 0,
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  setContactVip(id: number, isVip: boolean): void {
    this.run('UPDATE app_contacts SET isVip = ? WHERE id = ?', [isVip ? 1 : 0, id]);
  }

  deleteContact(id: number): void {
    this.run('DELETE FROM app_contacts WHERE id = ?', [id]);
  }

  // --- Encryption Keys ---
  listEncryptionKeys(): EncryptionKey[] {
    return this.queryAll('SELECT * FROM encryption_keys ORDER BY addedAt DESC').map((row) => ({
      email: String(row.email),
      displayName: String(row.displayName),
      publicKeyBase64: String(row.publicKeyBase64),
      fingerprint: String(row.fingerprint),
      addedAt: Number(row.addedAt),
      isVerified: Number(row.isVerified ?? 1) === 1,
    }));
  }

  getEncryptionKeyByEmail(email: string): EncryptionKey | null {
    const row = this.queryOne('SELECT * FROM encryption_keys WHERE LOWER(email) = LOWER(?)', [
      email.trim(),
    ]);
    if (!row) return null;
    return {
      email: String(row.email),
      displayName: String(row.displayName),
      publicKeyBase64: String(row.publicKeyBase64),
      fingerprint: String(row.fingerprint),
      addedAt: Number(row.addedAt),
      isVerified: Number(row.isVerified ?? 1) === 1,
    };
  }

  upsertEncryptionKey(k: EncryptionKey): void {
    this.run(
      `INSERT OR REPLACE INTO encryption_keys (email, displayName, publicKeyBase64, fingerprint, addedAt, isVerified)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [k.email, k.displayName, k.publicKeyBase64, k.fingerprint, k.addedAt, k.isVerified ? 1 : 0]
    );
  }

  deleteEncryptionKey(email: string): void {
    this.run('DELETE FROM encryption_keys WHERE LOWER(email) = LOWER(?)', [email.trim()]);
  }

  // --- Daily Reports ---
  listDailyReports(): DailyReport[] {
    return this.queryAll('SELECT * FROM daily_reports ORDER BY generatedAt DESC').map((row) => ({
      id: Number(row.id),
      dateLabel: String(row.dateLabel),
      generatedAt: Number(row.generatedAt),
      totalEmailsCount: Number(row.totalEmailsCount),
      unreadCount: Number(row.unreadCount),
      spamMovedCount: Number(row.spamMovedCount),
      offersMovedCount: Number(row.offersMovedCount),
      newsletterMovedCount: Number(row.newsletterMovedCount),
      executiveSummary: String(row.executiveSummary),
      actionItems: String(row.actionItemsJoined ?? '')
        .split('\n')
        .filter((s) => s.trim().length > 0),
      highlights: String(row.highlightsJoined ?? '')
        .split('\n')
        .filter((s) => s.trim().length > 0),
    }));
  }

  insertDailyReport(report: Omit<DailyReport, 'id'>): number {
    this.run(
      `INSERT INTO daily_reports (
        dateLabel, generatedAt, totalEmailsCount, unreadCount, spamMovedCount,
        offersMovedCount, newsletterMovedCount, executiveSummary, actionItemsJoined, highlightsJoined
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        report.dateLabel,
        report.generatedAt,
        report.totalEmailsCount,
        report.unreadCount,
        report.spamMovedCount,
        report.offersMovedCount,
        report.newsletterMovedCount,
        report.executiveSummary,
        report.actionItems.join('\n'),
        report.highlights.join('\n'),
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  deleteDailyReport(id: number): void {
    this.run('DELETE FROM daily_reports WHERE id = ?', [id]);
  }

  // --- Filter Rules ---
  listFilterRules(): FilterRule[] {
    return this.queryAll('SELECT * FROM filter_rules ORDER BY id DESC').map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      keywordOrDomain: String(row.keywordOrDomain),
      targetFolder: String(row.targetFolder) as MailFolder,
      isEnabled: Number(row.isEnabled ?? 1) === 1,
      matchCount: Number(row.matchCount ?? 0),
      markAsRead: Number(row.markAsRead ?? 0) === 1,
      starEmail: Number(row.starEmail ?? 0) === 1,
      mutePush: Number(row.mutePush ?? 0) === 1,
      isBlacklist: Number(row.isBlacklist ?? 0) === 1,
    }));
  }

  insertFilterRule(rule: Omit<FilterRule, 'id' | 'matchCount'>): number {
    this.run(
      `INSERT INTO filter_rules (name, keywordOrDomain, targetFolder, isEnabled, matchCount, markAsRead, starEmail, mutePush, isBlacklist)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        rule.name,
        rule.keywordOrDomain,
        rule.targetFolder,
        rule.isEnabled ? 1 : 0,
        rule.markAsRead ? 1 : 0,
        rule.starEmail ? 1 : 0,
        rule.mutePush ? 1 : 0,
        rule.isBlacklist ? 1 : 0,
      ]
    );
    const row = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    return Number(row?.id ?? 0);
  }

  setFilterRuleEnabled(id: number, enabled: boolean): void {
    this.run('UPDATE filter_rules SET isEnabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
  }

  incrementRuleMatchCount(id: number): void {
    this.run('UPDATE filter_rules SET matchCount = matchCount + 1 WHERE id = ?', [id]);
  }

  deleteFilterRule(id: number): void {
    this.run('DELETE FROM filter_rules WHERE id = ?', [id]);
  }
}
