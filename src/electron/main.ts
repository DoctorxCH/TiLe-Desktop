import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  Tray,
} from 'electron';
import {
  APP_ID,
  APP_NAME,
  getSubscriptionTierFromProfile,
} from '../shared/defaults';
import { stripFormattingToPlain } from '../shared/htmlCompose';
import { classifyEmail } from '../shared/mailCategorizer';
import {
  ACCOUNT_ID_OUTLOOK,
  type AppBootstrapData,
  type AppContact,
  type CalendarEvent,
  type CalendarSourceInput,
  type EmailAttachment,
  type EmailMessage,
  type MailAccountInput,
  type MailFolder,
  type OutgoingAttachment,
  type SyncOutcome,
  type TaskItem,
  type TileSubscriptionPlanCode,
  type UserSettings,
} from '../shared/types';
import { AiService } from './aiService';
import { CalDavService } from './caldavService';
import { CloudSyncService } from './cloudSyncService';
import { CryptoManager } from './cryptoManager';
import { TileDatabase } from './database';
import { diagnostics } from './diagnostics';
import { FirebaseAuthService } from './firebaseAuthService';
import { ImapService } from './imapService';
import { notifyNewEmails, sendTestDesktopNotification } from './notifications';
import { OutlookService } from './outlookService';

function loadDotEnv(): void {
  const candidates = [
    path.resolve(__dirname, '..', '..', '.env'),
    path.join(process.cwd(), '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let val = line.slice(eq + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
      break;
    } catch {
      // ignore unreadable .env
    }
  }
}

loadDotEnv();

const isSmokeTest = process.argv.includes('--smoke-test');

function resolveAppRoot(): string {
  // Compiled file lives in dist-electron/electron/main.js -> go up 2 levels
  return path.resolve(__dirname, '..', '..');
}

function resolveResourcePath(...segments: string[]): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, ...segments);
  }
  return path.join(resolveAppRoot(), ...segments);
}

function mimeFromExtension(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.ics': 'text/calendar',
    '.vcf': 'text/vcard',
    '.zip': 'application/zip',
    '.json': 'application/json',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return map[ext] ?? 'application/octet-stream';
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let pendingDeepLinkUrl: string | null = null;
let db: TileDatabase;
let cryptoMgr: CryptoManager;
let imapSvc: ImapService;
let outlookSvc: OutlookService;
let caldavSvc: CalDavService;
let aiSvc: AiService;
let firebaseAuthSvc: FirebaseAuthService;
let cloudSyncSvc: CloudSyncService;
let cloudSyncPushTimer: NodeJS.Timeout | null = null;
let bgSyncTimer: NodeJS.Timeout | null = null;

function scheduleCloudSyncPush(): void {
  if (!firebaseAuthSvc?.getCachedProfile()) return;
  if (cloudSyncPushTimer) clearTimeout(cloudSyncPushTimer);
  cloudSyncPushTimer = setTimeout(() => {
    cloudSyncPushTimer = null;
    void cloudSyncSvc
      .pushToCloud()
      .then(() => broadcastDataUpdate())
      .catch((err) => {
        diagnostics.record(
          'ERROR',
          'CloudSync',
          `Auto-push failed: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  }, 2500);
}

function requirePlusTier(featureName: string): void {
  const tier = getSubscriptionTierFromProfile(firebaseAuthSvc.getCachedProfile());
  if (tier === 'STANDARD') {
    throw new Error(`${featureName} erfordert TiLe Plus oder TiLe Pro.`);
  }
}

function requireProTier(featureName: string): void {
  const tier = getSubscriptionTierFromProfile(firebaseAuthSvc.getCachedProfile());
  if (tier !== 'PRO') {
    throw new Error(`${featureName} erfordert TiLe Pro.`);
  }
}
let digestTimer: NodeJS.Timeout | null = null;
let lastDigestTriggeredDate = '';

function buildBootstrapData(): AppBootstrapData {
  const settings = db.getSettings();
  const accounts = db.listPublicMailAccounts();
  const emails = db.listEmails(1500);
  const tasks = db.listTasks();
  const calendarEvents = db.listCalendarEvents();
  const calendarSources = db.listPublicCalendarSources();
  const contacts = db.listContacts();
  const trustedKeys = db.listEncryptionKeys();
  const ownKeyInfo = cryptoMgr.ensureRsaKeyPair();
  const dailyReports = db.listDailyReports();
  const filterRules = db.listFilterRules();
  const debugEvents = diagnostics.getEvents();
  const systemInfo = diagnostics.collectSystemInfo({
    safeStorageAvailable: cryptoMgr.isOsKeychainAvailable(),
    accountCount: accounts.length + (settings.isOutlookConnected ? 1 : 0),
    emailCount: db.getEmailCount(),
    calendarEventCount: calendarEvents.length,
    taskCount: tasks.length,
  });

  const userProfile = firebaseAuthSvc.getCachedProfile();
  const subscriptionTier = getSubscriptionTierFromProfile(userProfile);
  const hasPlusAccess = subscriptionTier === 'PLUS' || subscriptionTier === 'PRO';
  const hasProAccess = subscriptionTier === 'PRO';

  return {
    settings,
    accounts,
    emails,
    tasks,
    calendarEvents,
    calendarSources,
    contacts,
    trustedKeys,
    ownKeyInfo,
    dailyReports,
    filterRules,
    debugEvents,
    systemInfo,
    systemDarkMode: nativeTheme.shouldUseDarkColors,
    userProfile,
    subscriptionTier,
    hasPlusAccess,
    hasProAccess,
    firebaseConfigured: firebaseAuthSvc.isFirebaseConfigured(),
    googleAuthConfigured: firebaseAuthSvc.isGoogleAuthConfigured(),
    weeklyTokenUsage: aiSvc.getWeeklyTokenUsage(),
    cloudSyncLastAt: cloudSyncSvc.getLastSyncedAt(),
    pricingConfig: firebaseAuthSvc.getCachedPricingConfig(),
  };
}

function broadcastDataUpdate(): void {
  const snapshot = buildBootstrapData();
  const unreadInbox = snapshot.emails.filter((m) => m.folder === 'INBOX' && !m.isRead).length;
  try {
    if (process.platform === 'darwin' || process.platform === 'linux') {
      app.setBadgeCount(unreadInbox);
    }
  } catch {
    // ignore unsupported desktop environments
  }
  if (tray) {
    tray.setToolTip(
      unreadInbox > 0 ? `${APP_NAME} · ${unreadInbox} ungelesen` : APP_NAME
    );
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('tile:data-updated', buildBootstrapData());
    mainWindow.webContents.send('tile:data-updated', snapshot);
  }
}

function handleExternalDeepLink(rawUrl: string): void {
  if (!rawUrl) return;
  if (rawUrl.toLowerCase().startsWith('mailto:')) {
    try {
      const parsed = new URL(rawUrl);
      const to = decodeURIComponent(parsed.pathname || '');
      const cc = parsed.searchParams.get('cc') || '';
      const subject = parsed.searchParams.get('subject') || '';
      const body = parsed.searchParams.get('body') || '';
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('tile:compose-mailto', { to, cc, subject, body });
      } else {
        pendingDeepLinkUrl = rawUrl;
      }
    } catch {
      // ignore malformed mailto
    }
  }
}

function setupTray(): void {
  if (isSmokeTest || tray) return;
  const iconPng = resolveResourcePath('build', 'icon.png');
  if (!fs.existsSync(iconPng)) return;
  try {
    const img = nativeImage.createFromPath(iconPng).resize({ width: 22, height: 22 });
    tray = new Tray(img);
    tray.setToolTip(APP_NAME);
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'TiLe öffnen',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          } else {
            void createMainWindow();
          }
        },
      },
      {
        label: 'Neue E-Mail',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
            mainWindow.webContents.send('tile:quick-action', 'compose');
          }
        },
      },
      {
        label: 'Jetzt synchronisieren',
        click: () => {
          void runSyncAll(0, false).then(() => broadcastDataUpdate());
        },
      },
      { type: 'separator' },
      {
        label: 'Beenden',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        void createMainWindow();
        return;
      }
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {
    // Some headless/minimal Linux setups have no tray daemon
  }
}

function setupNativeAppMenu(): void {
  if (process.platform === 'darwin') {
    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: APP_NAME,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          {
            label: 'Einstellungen…',
            accelerator: 'Cmd+,',
            click: () => mainWindow?.webContents.send('tile:quick-action', 'settings'),
          },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          {
            label: 'TiLe Desktop beenden',
            accelerator: 'Cmd+Q',
            click: () => {
              isQuitting = true;
              app.quit();
            },
          },
        ],
      },
      {
        label: 'Datei',
        submenu: [
          {
            label: 'Neue E-Mail',
            accelerator: 'Cmd+N',
            click: () => mainWindow?.webContents.send('tile:quick-action', 'compose'),
          },
          {
            label: 'Befehlspalette',
            accelerator: 'Cmd+K',
            click: () => mainWindow?.webContents.send('tile:quick-action', 'command_palette'),
          },
          {
            label: 'Jetzt synchronisieren',
            accelerator: 'Cmd+R',
            click: () => mainWindow?.webContents.send('tile:quick-action', 'sync'),
          },
          { type: 'separator' },
          { role: 'close' },
        ],
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  } else {
    Menu.setApplicationMenu(null);
  }
}

function applyThemeSource(settings: UserSettings): void {
  nativeTheme.themeSource =
    settings.themeMode === 'DARK'
      ? 'dark'
      : settings.themeMode === 'LIGHT'
        ? 'light'
        : 'system';
}

function scheduleBackgroundTimers(): void {
  if (bgSyncTimer) clearInterval(bgSyncTimer);
  if (digestTimer) clearInterval(digestTimer);

  const s = db.getSettings();
  const intervalMs = Math.max(1, s.syncIntervalMinutes || 5) * 60_000;
  if (s.mailPushEnabled) {
    bgSyncTimer = setInterval(() => {
      void runSyncAll(0, true);
    }, intervalMs);
  }

  digestTimer = setInterval(() => {
    const cur = db.getSettings();
    const tier = getSubscriptionTierFromProfile(firebaseAuthSvc.getCachedProfile());
    if (tier === 'STANDARD' || !cur.dailyReportEnabled) return;
    if (cur.aiProvider !== 'TILE_PRO_AI' && !cur.hasByokApiKey) return;
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    if (
      now.getHours() === cur.dailyReportHour &&
      now.getMinutes() === cur.dailyReportMinute &&
      lastDigestTriggeredDate !== todayKey
    ) {
      lastDigestTriggeredDate = todayKey;
      void aiSvc
        .generateDailyBriefing()
        .then(() => {
          broadcastDataUpdate();
        })
        .catch(() => { });
    }
  }, 45_000);
}

async function runSyncAll(olderOffset = 0, silent = false): Promise<SyncOutcome> {
  const settings = db.getSettings();
  const enabledImaps = db.listMailAccounts().filter((a) => a.isEnabled);

  let syncedAccounts = 0;
  let failedAccounts = 0;
  let fetchedMessages = 0;
  let autoSortedCount = 0;
  const newlyArrived: EmailMessage[] = [];
  const errors: string[] = [];

  if (settings.isOutlookConnected) {
    try {
      const res = await outlookSvc.syncMailbox(olderOffset);
      syncedAccounts++;
      fetchedMessages += res.fetchedCount;
      autoSortedCount += res.sortedCount;
      newlyArrived.push(...res.newlyArrivedUnread);
    } catch (err) {
      failedAccounts++;
      errors.push(`Outlook: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  for (const acc of enabledImaps) {
    try {
      const res = await imapSvc.syncAccount(acc, olderOffset);
      syncedAccounts++;
      fetchedMessages += res.fetched;
      autoSortedCount += res.sorted;
      newlyArrived.push(...res.newlyArrivedUnread);
    } catch (err) {
      failedAccounts++;
      errors.push(`${acc.email}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (newlyArrived.length > 0) {
    notifyNewEmails(newlyArrived, settings, (emailId) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('tile:open-email', emailId);
      }
    });
  }

  if (!silent || newlyArrived.length > 0) {
    broadcastDataUpdate();
  }

  return {
    syncedAccounts,
    failedAccounts,
    fetchedMessages,
    autoSortedCount,
    newlyArrivedUnreadCount: newlyArrived.length,
    errors,
  };
}

function registerIpcHandlers(): void {
  ipcMain.handle('tile:bootstrap', () => buildBootstrapData());

  ipcMain.handle('tile:getAssetUrl', (_e, relPath: string) => {
    const cleanRel = relPath.replace(/^\/+/, '');
    const fullPath = resolveResourcePath('assets', cleanRel);
    return pathToFileURL(fullPath).toString();
  });

  ipcMain.handle('tile:getLocales', () => {
    const localesDir = resolveResourcePath('locales');
    const result: Record<string, Record<string, string>> = {};
    if (fs.existsSync(localesDir)) {
      for (const file of fs.readdirSync(localesDir)) {
        if (!file.endsWith('.json')) continue;
        const code = path.basename(file, '.json');
        const content = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8')) as Record<
          string,
          string
        >;
        result[code] = content;
      }
    }
    return result;
  });

  ipcMain.handle('tile:updateSettings', (_e, partial: Partial<UserSettings>) => {
    const cur = db.getSettings();
    const next = db.saveSettings({ ...cur, ...partial });
    diagnostics.setVerbose(next.debugModeEnabled);
    applyThemeSource(next);
    scheduleBackgroundTimers();
    if (partial.imapIdleEnabled !== undefined) {
      if (next.imapIdleEnabled) void imapSvc.startIdleWatchers();
      else void imapSvc.stopIdleWatchers();
    }
    scheduleCloudSyncPush();
    broadcastDataUpdate();
    return next;
  });

  ipcMain.handle('tile:openExternal', (_e, rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
        return shell.openExternal(rawUrl);
      }
    } catch {
      // Ignore invalid URL
    }
    return Promise.resolve();
  });

  ipcMain.handle('tile:copyText', (_e, text: string) => {
    clipboard.writeText(text);
  });

  // --- Accounts & Sync ---
  ipcMain.handle('tile:testImapConnection', (_e, params) => imapSvc.testConnection(params));

  ipcMain.handle('tile:saveImapAccount', (_e, input: MailAccountInput) => {
    imapSvc.saveAccount(input);
    void imapSvc.startIdleWatchers();
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:toggleImapAccount', (_e, accountId: string, enabled: boolean) => {
    db.setMailAccountEnabled(accountId, enabled);
    void imapSvc.startIdleWatchers();
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:updateAccountColor', (_e, accountId: string, colorIndex: number) => {
    if (accountId === ACCOUNT_ID_OUTLOOK) {
      const s = db.getSettings();
      db.saveSettings({ ...s, outlookAccentColorIndex: colorIndex });
    } else {
      db.updateMailAccountColor(accountId, colorIndex);
    }
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:updateAccountSignature', (_e, accountId: string, signature: string) => {
    if (accountId === ACCOUNT_ID_OUTLOOK) {
      const s = db.getSettings();
      db.saveSettings({ ...s, outlookSignature: signature });
    } else {
      db.updateMailAccountSignature(accountId, signature);
    }
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteImapAccount', (_e, accountId: string) => {
    db.deleteMailAccount(accountId);
    void imapSvc.startIdleWatchers();
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:connectOutlook', async (_e, clientIdOverride?: string) => {
    await outlookSvc.connectWithOAuthPkce(clientIdOverride);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:disconnectOutlook', () => {
    outlookSvc.disconnect();
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:syncAllAccounts', async (_e, olderOffset = 0) => {
    const outcome = await runSyncAll(olderOffset, false);
    return { outcome, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:syncSingleAccount', async (_e, accountId: string) => {
    const acc = db.getMailAccount(accountId);
    if (!acc) throw new Error('Account not found.');
    const res = await imapSvc.syncAccount(acc, 0);
    return {
      outcome: {
        syncedAccounts: 1,
        failedAccounts: 0,
        fetchedMessages: res.fetched,
        autoSortedCount: res.sorted,
        newlyArrivedUnreadCount: res.newlyArrivedUnread.length,
        errors: [],
      } satisfies SyncOutcome,
      data: buildBootstrapData(),
    };
  });

  ipcMain.handle('tile:runAutoSort', async () => {
    requirePlusTier('Auto-Sortieren');
    const settings = db.getSettings();
    const rules = db.listFilterRules().filter((r) => r.isEnabled);
    const inboxEmails = db.listEmails(500).filter((e) => e.folder === 'INBOX');
    let movedCount = 0;

    for (const mail of inboxEmails) {
      let result = classifyEmail(mail, settings, rules);
      if (result.targetFolder === 'INBOX' && settings.useAiClassification && settings.hasByokApiKey) {
        try {
          const aiRes = await aiSvc.classifyEmailWithAi(mail);
          if (aiRes.folder !== 'INBOX') {
            const allowed =
              (aiRes.folder === 'SPAM' && settings.autoMoveSpam) ||
              (aiRes.folder === 'OFFERS' && settings.autoMoveOffers) ||
              (aiRes.folder === 'NEWSLETTER' && settings.autoMoveNewsletter);
            if (allowed) {
              result = {
                targetFolder: aiRes.folder,
                reason: aiRes.reason,
                markAsRead: false,
                starEmail: false,
                mutePush: false,
              };
            }
          }
        } catch {
          // Fallback to deterministic rules
        }
      }

      if (result.targetFolder !== 'INBOX') {
        db.moveEmailToFolder(mail.id, result.targetFolder, result.reason);
        if (result.matchedRuleId) db.incrementRuleMatchCount(result.matchedRuleId);
        if (mail.accountId === ACCOUNT_ID_OUTLOOK) {
          await outlookSvc.syncMoveFolderRemote(mail.remoteId, result.targetFolder);
        } else {
          await imapSvc.syncMoveFolderRemote(mail, result.targetFolder);
        }
        movedCount++;
      }
    }

    return { movedCount, data: buildBootstrapData() };
  });

  // --- Emails & Compose ---
  ipcMain.handle('tile:markEmailRead', async (_e, ids: string[], isRead: boolean) => {
    for (const id of ids) {
      const mail = db.getEmailById(id);
      if (!mail) continue;
      db.setEmailReadStatus(id, isRead);
      if (mail.accountId === ACCOUNT_ID_OUTLOOK) {
        await outlookSvc.syncReadStatusRemote(mail.remoteId, isRead);
      } else {
        await imapSvc.syncReadStatusRemote(mail, isRead);
      }
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:toggleEmailStar', async (_e, id: string) => {
    const mail = db.getEmailById(id);
    if (mail) {
      const next = !mail.isStarred;
      db.setEmailStarred(id, next);
      if (mail.accountId !== ACCOUNT_ID_OUTLOOK) {
        await imapSvc.syncStarredRemote(mail, next);
      }
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:moveEmailsToFolder', async (_e, ids: string[], folder: MailFolder) => {
    for (const id of ids) {
      const mail = db.getEmailById(id);
      if (!mail) continue;
      db.moveEmailToFolder(id, folder, null);
      if (mail.accountId === ACCOUNT_ID_OUTLOOK) {
        await outlookSvc.syncMoveFolderRemote(mail.remoteId, folder);
      } else {
        await imapSvc.syncMoveFolderRemote(mail, folder);
      }
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteEmails', async (_e, ids: string[]) => {
    for (const id of ids) {
      const mail = db.getEmailById(id);
      if (!mail) continue;
      if (mail.folder === 'TRASH') {
        db.deleteEmailById(id);
        if (mail.accountId === ACCOUNT_ID_OUTLOOK) {
          await outlookSvc.syncDeleteRemote(mail.remoteId);
        } else {
          await imapSvc.syncDeleteRemote(mail);
        }
      } else {
        db.moveEmailToFolder(id, 'TRASH', null);
        if (mail.accountId === ACCOUNT_ID_OUTLOOK) {
          await outlookSvc.syncMoveFolderRemote(mail.remoteId, 'TRASH');
        } else {
          await imapSvc.syncMoveFolderRemote(mail, 'TRASH');
        }
      }
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:blockSender', async (_e, email: EmailMessage) => {
    const addr = email.senderEmail.trim().toLowerCase();
    if (addr) {
      db.insertFilterRule({
        name: `Blocked: ${addr}`,
        keywordOrDomain: addr,
        targetFolder: 'SPAM',
        isEnabled: true,
        markAsRead: true,
        starEmail: false,
        mutePush: true,
        isBlacklist: true,
      });
      db.moveEmailToFolder(email.id, 'SPAM', 'Sender blocked');
      if (email.accountId === ACCOUNT_ID_OUTLOOK) {
        await outlookSvc.syncMoveFolderRemote(email.remoteId, 'SPAM');
      } else {
        await imapSvc.syncMoveFolderRemote(email, 'SPAM');
      }
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:fetchOutlookAttachments', (_e, emailId: string) => {
    const mail = db.getEmailById(emailId);
    if (!mail) return [];
    return outlookSvc.fetchAttachments(mail);
  });

  ipcMain.handle('tile:saveAttachmentDialog', async (_e, att: EmailAttachment) => {
    if (!att.contentBase64 || !mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: att.fileName,
    });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, Buffer.from(att.contentBase64, 'base64'));
    return true;
  });

  ipcMain.handle('tile:pickAttachmentsDialog', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const out: OutgoingAttachment[] = [];
    for (const filePath of res.filePaths) {
      const buf = fs.readFileSync(filePath);
      out.push({
        fileName: path.basename(filePath),
        mimeType: mimeFromExtension(filePath),
        contentBase64: buf.toString('base64'),
        sizeBytes: buf.length,
      });
    }
    return out;
  });

  ipcMain.handle('tile:saveDraft', (_e, draft) => {
    const settings = db.getSettings();
    const acc = db.getMailAccount(draft.accountId);
    const id = draft.existingDraftId || `draft_${crypto.randomUUID()}`;
    db.upsertEmails([
      {
        id,
        remoteId: null,
        accountId: acc?.id ?? ACCOUNT_ID_OUTLOOK,
        accountEmail: acc?.email ?? settings.outlookEmail,
        imapUid: null,
        folder: 'DRAFTS',
        senderName: acc?.displayName ?? (settings.outlookDisplayName || 'Me'),
        senderEmail: acc?.email ?? (settings.outlookEmail || 'local@tile.desktop'),
        recipients: draft.to.trim(),
        cc: draft.cc.trim(),
        subject: draft.subject.trim() || '(Draft)',
        bodyPreview: stripFormattingToPlain(draft.body).slice(0, 140),
        bodyText: draft.body,
        bodyHtml: null,
        attachments: [],
        aiReplySuggestions: null,
        timestamp: Date.now(),
        isRead: true,
        isStarred: false,
        isEncrypted: Boolean(draft.isEncrypted),
        hasAttachments: false,
        importance: 'normal',
        aiSummary: null,
        classificationReason: null,
        outlookFolderId: null,
        messageId: null,
        inReplyTo: null,
        referencesHeader: null,
        threadId: `draft:${id}`,
        listUnsubscribe: null,
      },
    ]);
    return buildBootstrapData();
  });

  ipcMain.handle(
    'tile:sendEmail',
    async (
      _e,
      params: {
        existingDraftId: string | null;
        accountId: string;
        toList: string[];
        ccList: string[];
        subject: string;
        plainBody: string;
        htmlBody: string | null;
        encryptEnabled: boolean;
        attachments: OutgoingAttachment[];
      }
    ) => {
      const settings = db.getSettings();
      const acc = db.getMailAccount(params.accountId);
      let finalPlain = params.plainBody;
      let finalHtml = params.htmlBody;
      let isEncryptedOut = false;

      if (params.encryptEnabled) {
        const primaryTo = params.toList[0];
        const key = primaryTo ? db.getEncryptionKeyByEmail(primaryTo) : null;
        if (!key) {
          throw new Error(
            `No public key saved for ${primaryTo}. Add it in Settings → Security & E2EE.`
          );
        }
        finalPlain = cryptoMgr.encryptMessage(params.plainBody, key.publicKeyBase64);
        finalHtml = null;
        isEncryptedOut = true;
      }

      let sentVia = 'Local Outbox';
      let usedAccountId = ACCOUNT_ID_OUTLOOK;
      let usedSenderName = settings.outlookDisplayName || 'Me';
      let usedSenderEmail = settings.outlookEmail || 'local@tile.desktop';

      if (acc) {
        try {
          await imapSvc.sendEmail({
            account: acc,
            toList: params.toList,
            ccList: params.ccList,
            subject: params.subject,
            plainBody: finalPlain,
            htmlBody: finalHtml,
            attachments: params.attachments,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          diagnostics.record('ERROR', 'SmtpSend', `Failed via ${acc.email}: ${msg}`);
          throw new Error(`Senden über ${acc.email} fehlgeschlagen: ${msg}`);
        }
        sentVia = acc.email;
        usedAccountId = acc.id;
        usedSenderName = acc.displayName;
        usedSenderEmail = acc.email;
      } else if (settings.isOutlookConnected) {
        try {
          await outlookSvc.sendEmail({
            toList: params.toList,
            ccList: params.ccList,
            subject: params.subject,
            body: finalHtml || finalPlain,
            isHtml: Boolean(finalHtml),
            attachments: params.attachments,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          diagnostics.record('ERROR', 'OutlookSend', `Failed via Outlook: ${msg}`);
          throw new Error(`Senden über Outlook fehlgeschlagen: ${msg}`);
        }
        sentVia = settings.outlookEmail || 'Microsoft Outlook';
      } else {
        throw new Error('Kein gültiges Absenderkonto verbunden. Bitte wähle ein aktives E-Mail-Konto.');
      }

      const sentId = `sent_${crypto.randomUUID()}`;
      db.upsertEmails([
        {
          id: sentId,
          remoteId: null,
          accountId: usedAccountId,
          accountEmail: usedSenderEmail,
          imapUid: null,
          folder: 'SENT',
          senderName: usedSenderName,
          senderEmail: usedSenderEmail,
          recipients: params.toList.join(', '),
          cc: params.ccList.join(', '),
          subject: params.subject,
          bodyPreview: isEncryptedOut ? '🔒 End-to-end encrypted message' : finalPlain.slice(0, 140),
          bodyText: finalPlain,
          bodyHtml: finalHtml,
          attachments: params.attachments.map((a, idx) => ({
            id: `${sentId}_att_${idx}`,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            contentBase64: a.contentBase64,
          })),
          aiReplySuggestions: null,
          timestamp: Date.now(),
          isRead: true,
          isStarred: false,
          isEncrypted: isEncryptedOut,
          hasAttachments: params.attachments.length > 0,
          importance: 'normal',
          aiSummary: null,
          classificationReason: null,
          outlookFolderId: null,
          messageId: null,
          inReplyTo: null,
          referencesHeader: null,
          threadId: `sent:${sentId}`,
          listUnsubscribe: null,
        },
      ]);

      // Auto-record sent recipients into contacts (so they autocomplete & sync across devices!)
      const existingContacts = db.listContacts();
      const byEmail = new Map(existingContacts.map((c) => [c.email.trim().toLowerCase(), c]));
      let contactsTouched = false;
      for (const rawAddr of [...params.toList, ...params.ccList]) {
        const clean = rawAddr.replace(/^.*<([^>]+)>.*$/, '$1').trim();
        if (!clean.includes('@')) continue;
        const existing = byEmail.get(clean.toLowerCase());
        if (existing) {
          db.upsertContact({ ...existing, lastContactedAt: Date.now() });
        } else {
          const nameGuess = clean.split('@')[0].replace(/[._-]+/g, ' ');
          db.upsertContact({
            name: nameGuess.charAt(0).toUpperCase() + nameGuess.slice(1),
            email: clean,
            phone: '',
            company: '',
            notes: '',
            isVip: false,
            avatarColorIndex: Math.abs(clean.length) % 6,
            createdAt: Date.now(),
            lastContactedAt: Date.now(),
          });
        }
        contactsTouched = true;
      }
      if (contactsTouched) scheduleCloudSyncPush();

      if (params.existingDraftId) {
        db.deleteEmailById(params.existingDraftId);
      }
      db.flushSync();
      return { sentVia, data: buildBootstrapData() };
    });

  // --- Tasks ---
  ipcMain.handle('tile:upsertTask', (_e, task: Omit<TaskItem, 'id'> & { id?: number }) => {
    requireProTier('Aufgaben');
    db.upsertTask(task);
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteTask', (_e, id: number) => {
    db.deleteTask(id);
    return buildBootstrapData();
  });

  // --- Calendar ---
  ipcMain.handle(
    'tile:upsertCalendarEvent',
    async (_e, event: Omit<CalendarEvent, 'id'> & { id?: number }, pushToOutlook: boolean) => {
      requirePlusTier('Kalender');
      let toSave = { ...event };
      if (pushToOutlook && db.getSettings().isOutlookConnected && !event.remoteId) {
        try {
          const remoteId = await outlookSvc.createCalendarEvent(event as CalendarEvent);
          toSave = {
            ...toSave,
            remoteId,
            accountId: ACCOUNT_ID_OUTLOOK,
            accountEmail: db.getSettings().outlookEmail,
            source: 'OUTLOOK',
          };
        } catch (err) {
          diagnostics.record('ERROR', 'Calendar', 'Outlook event push failed', err);
        }
      }
      db.upsertCalendarEvent(toSave);
      return buildBootstrapData();
    }
  );

  ipcMain.handle('tile:deleteCalendarEvent', async (_e, id: number) => {
    const ev = db.listCalendarEvents().find((e) => e.id === id);
    if (ev?.source === 'OUTLOOK' && ev.remoteId && db.getSettings().isOutlookConnected) {
      await outlookSvc.deleteCalendarEvent(ev.remoteId);
    }
    db.deleteCalendarEvent(id);
    return buildBootstrapData();
  });

  ipcMain.handle('tile:testCalendarSource', (_e, params) => caldavSvc.testConnection(params));

  ipcMain.handle('tile:addCalendarSource', async (_e, input: CalendarSourceInput) => {
    requirePlusTier('Kalender');
    const saved = caldavSvc.addSource(input);
    await caldavSvc.syncSource(saved).catch(() => { });
    return buildBootstrapData();
  });

  ipcMain.handle('tile:toggleCalendarSource', async (_e, id: number, enabled: boolean) => {
    db.setCalendarSourceEnabled(id, enabled);
    if (!enabled) {
      db.deleteCalendarEventsByAccount(`cal_src_${id}`);
    } else {
      const src = db.listCalendarSources().find((s) => s.id === id);
      if (src) await caldavSvc.syncSource(src).catch(() => { });
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:syncCalendarAll', async () => {
    requirePlusTier('Kalender');
    const settings = db.getSettings();
    let importedCount = 0;
    const errors: string[] = [];

    if (settings.isOutlookConnected) {
      try {
        importedCount += await outlookSvc.syncCalendarEvents();
      } catch (err) {
        errors.push(`Outlook: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    for (const src of db.listCalendarSources().filter((s) => s.isEnabled)) {
      try {
        importedCount += await caldavSvc.syncSource(src);
      } catch (err) {
        errors.push(`${src.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { importedCount, errors, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:deleteCalendarSource', (_e, id: number) => {
    db.deleteCalendarSource(id);
    return buildBootstrapData();
  });

  // --- Contacts ---
  ipcMain.handle('tile:upsertContact', (_e, c: Omit<AppContact, 'id'> & { id?: number }) => {
    db.upsertContact(c);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:toggleContactVip', (_e, id: number) => {
    const existing = db.listContacts().find((c) => c.id === id);
    if (existing) {
      db.setContactVip(id, !existing.isVip);
      scheduleCloudSyncPush();
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteContact', (_e, id: number) => {
    db.deleteContact(id);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:importVCardDialog', async () => {
    if (!mainWindow) return { imported: 0, data: buildBootstrapData() };
    const res = await dialog.showOpenDialog(mainWindow, {
      filters: [{ name: 'vCard', extensions: ['vcf'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) {
      return { imported: 0, data: buildBootstrapData() };
    }
    const raw = fs.readFileSync(res.filePaths[0], 'utf8');
    const cards = raw.split(/BEGIN:VCARD/i).slice(1);
    let imported = 0;
    for (const block of cards) {
      const fn = block.match(/^FN(?:;[^:]*)?:(.+)$/im)?.[1]?.trim() ?? '';
      const email = block.match(/^EMAIL(?:;[^:]*)?:(.+)$/im)?.[1]?.trim() ?? '';
      const tel = block.match(/^TEL(?:;[^:]*)?:(.+)$/im)?.[1]?.trim() ?? '';
      const org = block.match(/^ORG(?:;[^:]*)?:(.+)$/im)?.[1]?.replace(/;/g, ' ').trim() ?? '';
      if (!email.includes('@')) continue;
      db.upsertContact({
        name: fn || email.split('@')[0],
        email,
        phone: tel,
        company: org,
        notes: '',
        isVip: false,
        avatarColorIndex: Math.abs(email.length) % 6,
        createdAt: Date.now(),
        lastContactedAt: 0,
      });
      imported++;
    }
    return { imported, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:exportVCardDialog', async () => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: 'tile-contacts.vcf',
      filters: [{ name: 'vCard', extensions: ['vcf'] }],
    });
    if (res.canceled || !res.filePath) return false;
    const contacts = db.listContacts();
    const vcf = contacts
      .map((c) =>
        [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${c.name}`,
          `EMAIL;TYPE=INTERNET:${c.email}`,
          c.phone ? `TEL;TYPE=CELL:${c.phone}` : '',
          c.company ? `ORG:${c.company}` : '',
          c.notes ? `NOTE:${c.notes.replace(/\n/g, '\\n')}` : '',
          'END:VCARD',
        ]
          .filter(Boolean)
          .join('\r\n')
      )
      .join('\r\n');
    fs.writeFileSync(res.filePath, vcf, 'utf8');
    return true;
  });

  // --- Encryption & Filter Rules ---
  ipcMain.handle('tile:decryptEmail', (_e, emailId: string) => {
    const mail = db.getEmailById(emailId);
    if (!mail) throw new Error('Email not found.');
    return cryptoMgr.decryptMessage(mail.bodyText);
  });

  ipcMain.handle('tile:addTrustedKey', (_e, p) => {
    const cleanEmail = p.email.trim();
    if (!cleanEmail.includes('@')) throw new Error('Please enter a valid email address.');
    const fingerprint = cryptoMgr.validatePublicKey(p.publicKeyBase64);
    const normalized = cryptoMgr.normalizePublicKey(p.publicKeyBase64);
    db.upsertEncryptionKey({
      email: cleanEmail,
      displayName: p.displayName.trim() || cleanEmail.split('@')[0],
      publicKeyBase64: normalized,
      fingerprint,
      addedAt: Date.now(),
      isVerified: true,
    });
    return buildBootstrapData();
  });

  ipcMain.handle('tile:saveOwnKeyAsSelfRecipient', () => {
    const own = cryptoMgr.ensureRsaKeyPair();
    const settings = db.getSettings();
    const firstAcc = db.listPublicMailAccounts()[0];
    const targetEmail = firstAcc?.email || settings.outlookEmail || 'self@tile.local';
    const targetName = firstAcc?.displayName || settings.outlookDisplayName || 'My Mailbox';
    db.upsertEncryptionKey({
      email: targetEmail,
      displayName: `${targetName} (Self)`,
      publicKeyBase64: own.publicKeyBase64,
      fingerprint: own.fingerprint,
      addedAt: Date.now(),
      isVerified: true,
    });
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteTrustedKey', (_e, email: string) => {
    db.deleteEncryptionKey(email);
    return buildBootstrapData();
  });

  ipcMain.handle('tile:addFilterRule', (_e, p) => {
    requireProTier('Erweiterte Mail-Regeln');
    db.insertFilterRule({
      name: p.name.trim(),
      keywordOrDomain: p.keywordOrDomain.trim(),
      targetFolder: p.targetFolder,
      isEnabled: true,
      markAsRead: p.markAsRead,
      starEmail: p.starEmail,
      mutePush: p.mutePush,
      isBlacklist: false,
    });
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:toggleFilterRule', (_e, id: number, enabled: boolean) => {
    db.setFilterRuleEnabled(id, enabled);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteFilterRule', (_e, id: number) => {
    db.deleteFilterRule(id);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  // --- AI & Digest ---
  ipcMain.handle('tile:saveByokConfig', (_e, p) => {
    if (p.provider === 'TILE_PRO_AI') {
      requireProTier('TiLe Pro KI-API');
    } else {
      requirePlusTier('KI-Einstellungen');
    }
    aiSvc.saveByokConfig(p);
    scheduleCloudSyncPush();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:testByokConnection', (_e, p) => {
    if (p.provider === 'TILE_PRO_AI') {
      requireProTier('TiLe Pro KI-API');
    } else {
      requirePlusTier('KI-Einstellungen');
    }
    return aiSvc.testConnection(p);
  });

  ipcMain.handle('tile:fetchOpenRouterModels', (_e, url: string, key: string) => {
    requirePlusTier('OpenRouter-Modelle');
    return aiSvc.fetchOpenRouterModels(url, key);
  });

  ipcMain.handle('tile:aiSummarizeEmail', async (_e, emailId: string, bodyOverride?: string) => {
    requirePlusTier('KI-Zusammenfassung');
    const mail = db.getEmailById(emailId);
    if (!mail) throw new Error('Email not found.');
    const summary = await aiSvc.summarizeEmail(mail, bodyOverride);
    return { summary, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:aiSmartReplies', async (_e, emailId: string) => {
    requirePlusTier('KI-Antwortvorschläge');
    const mail = db.getEmailById(emailId);
    if (!mail) throw new Error('Email not found.');
    const bundle = await aiSvc.generateSmartReplies(mail);
    return { bundle, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:aiDraftEmail', (_e, p) => {
    requirePlusTier('KI-Entwurf');
    return aiSvc.draftEmail(p);
  });

  ipcMain.handle('tile:aiReviewEmail', (_e, subject: string, body: string) => {
    requirePlusTier('KI-Korrektur');
    return aiSvc.reviewEmail(subject, body);
  });

  ipcMain.handle('tile:aiExtractTasks', async (_e, emailId: string) => {
    requireProTier('KI-Aufgabenextraktion');
    const mail = db.getEmailById(emailId);
    if (!mail) throw new Error('Email not found.');
    const extracted = await aiSvc.extractTasksFromEmail(mail);
    for (const t of extracted) {
      db.upsertTask({
        title: t.title,
        description: t.description || `From ${mail.senderName}`,
        dueDate: t.dueDateMillis,
        priority: t.priority,
        isCompleted: false,
        linkedEmailId: mail.id,
        accountId: mail.accountId,
        createdAt: Date.now(),
        isAiExtracted: true,
        isMyDay: false,
        isImportant: t.priority === 'HIGH',
        listName: 'Tasks',
        subtasks: [],
        reminderAt: t.dueDateMillis,
        recurrence: 'NONE',
        linkedEventId: null,
      });
    }
    return { tasks: extracted, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:aiScanCredentialsImage', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const buf = fs.readFileSync(res.filePaths[0]);
    const mime = mimeFromExtension(res.filePaths[0]);
    return aiSvc.scanCredentialsFromImage(buf.toString('base64'), mime);
  });

  ipcMain.handle('tile:aiScanCredentialsFromDataUrl', (_e, dataUrl: string) => {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('Invalid image data.');
    return aiSvc.scanCredentialsFromImage(match[2], match[1]);
  });

  ipcMain.handle('tile:generateDailyReport', async () => {
    requirePlusTier('Tagesbericht');
    await aiSvc.generateDailyBriefing();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:deleteDailyReport', (_e, id: number) => {
    db.deleteDailyReport(id);
    return buildBootstrapData();
  });

  // --- Notifications & Diagnostics ---
  ipcMain.handle('tile:sendTestNotification', () =>
    sendTestDesktopNotification(db.getSettings())
  );

  ipcMain.handle('tile:buildDiagnosticsReport', () => {
    const snap = buildBootstrapData().systemInfo;
    return diagnostics.buildShareableReport(snap);
  });

  ipcMain.handle('tile:clearDiagnostics', () => {
    diagnostics.clear();
    return buildBootstrapData();
  });

  // --- TiLe Account, Auth, Subscriptions & Coupons ---
  ipcMain.handle('tile:authSignInEmail', async (_e, email: string, password: string) => {
    await firebaseAuthSvc.signInWithEmailPassword(email, password);
    try {
      const syncStatus = await cloudSyncSvc.pullAndMergeFromCloud(true);
      if (syncStatus.restoredAccounts > 0) {
        void imapSvc.startIdleWatchers();
        void runSyncAll(0, true).then(() => broadcastDataUpdate());
      }
    } catch (err) {
      diagnostics.record(
        'ERROR',
        'CloudSync',
        `Post-login cloud sync failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return buildBootstrapData();
  });

  ipcMain.handle(
    'tile:authSignUpEmail',
    async (_e, email: string, password: string, displayName: string) => {
      await firebaseAuthSvc.signUpWithEmailPassword(email, password, displayName);
      void cloudSyncSvc.pushToCloud().then(() => broadcastDataUpdate()).catch(() => {});
      return buildBootstrapData();
    }
  );

  ipcMain.handle('tile:authSignInGoogle', async () => {
    await firebaseAuthSvc.signInWithGoogle();
    try {
      const syncStatus = await cloudSyncSvc.pullAndMergeFromCloud(true);
      if (syncStatus.restoredAccounts > 0) {
        void imapSvc.startIdleWatchers();
        void runSyncAll(0, true).then(() => broadcastDataUpdate());
      }
    } catch (err) {
      diagnostics.record(
        'ERROR',
        'CloudSync',
        `Post-Google-login cloud sync failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return buildBootstrapData();
  });

  ipcMain.handle('tile:authSignOut', () => {
    firebaseAuthSvc.signOut();
    return buildBootstrapData();
  });

  ipcMain.handle('tile:authRefreshProfile', async () => {
    await Promise.all([
      firebaseAuthSvc.refreshProfile(),
      firebaseAuthSvc.fetchPricingConfig(),
    ]);
    return buildBootstrapData();
  });

  ipcMain.handle('tile:redeemCoupon', async (_e, code: string) => {
    const result = await firebaseAuthSvc.redeemCoupon(code);
    if (result.plan.startsWith('PRO')) {
      const s = db.getSettings();
      if (!s.hasByokApiKey && s.aiProvider !== 'TILE_PRO_AI') {
        db.saveSettings({ ...s, aiProvider: 'TILE_PRO_AI' });
      }
    }
    return { result, data: buildBootstrapData() };
  });

  ipcMain.handle('tile:requestPlanChange', async (_e, planCode: TileSubscriptionPlanCode) => {
    await firebaseAuthSvc.requestPlanChange(planCode);
    return buildBootstrapData();
  });

  ipcMain.handle('tile:cloudSyncNow', async () => {
    const status = await cloudSyncSvc.pullAndMergeFromCloud(false);
    const finalStatus = status.direction === 'noop' ? await cloudSyncSvc.pushToCloud() : status;
    if (finalStatus.restoredAccounts > 0) {
      void imapSvc.startIdleWatchers();
      void runSyncAll(0, true).then(() => broadcastDataUpdate());
    }
    return { status: finalStatus, data: buildBootstrapData() };
  });
}

async function createMainWindow(): Promise<void> {
  const iconPng = resolveResourcePath('build', 'icon.png');
  const devUrl = process.env.VITE_DEV_SERVER_URL;

  let savedBounds: { width?: number; height?: number; x?: number; y?: number; maximized?: boolean } = {};
  try {
    const raw = db.getKv('window_bounds');
    if (raw) savedBounds = JSON.parse(raw) as typeof savedBounds;
  } catch {
    // ignore corrupt bounds
  }

  mainWindow = new BrowserWindow({
    width: savedBounds.width && savedBounds.width >= 920 ? savedBounds.width : 1360,
    height: savedBounds.height && savedBounds.height >= 620 ? savedBounds.height : 860,
    x: typeof savedBounds.x === 'number' ? savedBounds.x : undefined,
    y: typeof savedBounds.y === 'number' ? savedBounds.y : undefined,
    minWidth: 920,
    minHeight: 620,
    show: !isSmokeTest,
    title: APP_NAME,
    icon: fs.existsSync(iconPng) ? iconPng : undefined,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (savedBounds.maximized && !isSmokeTest) {
    mainWindow.maximize();
  }

  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMax = mainWindow.isMaximized();
    const b = isMax ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    db.setKv(
      'window_bounds',
      JSON.stringify({ width: b.width, height: b.height, x: b.x, y: b.y, maximized: isMax })
    );
  };
  mainWindow.on('resize', persistBounds);
  mainWindow.on('move', persistBounds);
  mainWindow.on('close', (e) => {
    persistBounds();
    // Keep background IMAP IDLE alive in system tray when user closes the window
    if (!isQuitting && !isSmokeTest && tray && db.getSettings().mailPushEnabled) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  setupNativeAppMenu();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(path.join(resolveAppRoot(), 'dist', 'index.html'));
  }

  if (pendingDeepLinkUrl) {
    const url = pendingDeepLinkUrl;
    pendingDeepLinkUrl = null;
    setTimeout(() => handleExternalDeepLink(url), 400);
  }
}

async function bootstrapApp(): Promise<void> {
  app.setName(APP_NAME);

  if (!isSmokeTest) {
    const gotLock = app.requestSingleInstanceLock();
    if (!gotLock) {
      app.quit();
      return;
    }
    app.on('second-instance', (_event, argv) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
      const deepLink = argv.find((a) => /^(mailto:|tile:\/\/)/i.test(a));
      if (deepLink) handleExternalDeepLink(deepLink);
    });
  }

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleExternalDeepLink(url);
  });

  const initialDeepLink = process.argv.find((a) => /^(mailto:|tile:\/\/)/i.test(a));
  if (initialDeepLink) pendingDeepLinkUrl = initialDeepLink;
  if (process.platform === 'linux') {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
    app.commandLine.appendSwitch('class', APP_ID);
    if (typeof app.setDesktopName === 'function') {
      app.setDesktopName(`${APP_ID}.desktop`);
    }
  }
  if (process.platform === 'win32') {
    app.setAppUserModelId(APP_ID);
  }

  await app.whenReady();

  const userDataDir = app.getPath('userData');
  db = new TileDatabase(userDataDir);
  await db.init();
  cryptoMgr = new CryptoManager(userDataDir);
  imapSvc = new ImapService(db, cryptoMgr);
  outlookSvc = new OutlookService(db, cryptoMgr);
  caldavSvc = new CalDavService(db, cryptoMgr);
  aiSvc = new AiService(db, cryptoMgr);
  firebaseAuthSvc = new FirebaseAuthService(db, cryptoMgr);
  aiSvc.setAuthService(firebaseAuthSvc);
  cloudSyncSvc = new CloudSyncService(db, cryptoMgr, firebaseAuthSvc);
  const runCloudPull = async () => {
    if (!firebaseAuthSvc.getCachedProfile()) return;
    try {
      const res = await cloudSyncSvc.pullAndMergeFromCloud(false);
      if (res.direction === 'pulled' || res.direction === 'merged') {
        if (res.restoredAccounts > 0) {
          void imapSvc.startIdleWatchers();
          void runSyncAll(0, true).then(() => broadcastDataUpdate());
        } else {
          broadcastDataUpdate();
        }
      }
    } catch {
      // ignore transient network errors during background poll
    }
  };
  void Promise.all([
    firebaseAuthSvc.refreshProfile(),
    firebaseAuthSvc.fetchPricingConfig(),
  ]).then(async ([profile]) => {
    if (profile) {
      await runCloudPull();
    }
    broadcastDataUpdate();
  });
  // Periodically check for cross-platform changes from Android (every 60s)
  setInterval(() => {
    void runCloudPull();
  }, 60_000);

  const settings = db.getSettings();
  diagnostics.setVerbose(settings.debugModeEnabled);
  applyThemeSource(settings);

  imapSvc.setOnNewEmailsCallback((emails) => {
    notifyNewEmails(emails, db.getSettings(), (emailId) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('tile:open-email', emailId);
      }
    });
    broadcastDataUpdate();
  });

  registerIpcHandlers();
  setupTray();
  await createMainWindow();

  if (isSmokeTest) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const mountStatus = (await mainWindow?.webContents.executeJavaScript(
      "(() => { const root = document.getElementById('root'); return { children: root?.childElementCount ?? 0, hasHeader: Boolean(document.querySelector('header')), hasMain: Boolean(document.querySelector('main')) }; })()"
    )) as { children: number; hasHeader: boolean; hasMain: boolean } | undefined;
    if (!mountStatus || mountStatus.children <= 0 || !mountStatus.hasHeader || !mountStatus.hasMain) {
      throw new Error(`Smoke test failed: React layout did not render (${JSON.stringify(mountStatus)})`);
    }
    const data = buildBootstrapData();
    if (!data.ownKeyInfo.fingerprint) {
      throw new Error('Smoke test failed: RSA key pair missing.');
    }
    console.log(
      `[TiLe Desktop SmokeTest] OK: React shell mounted (header=${mountStatus.hasHeader}, main=${mountStatus.hasMain}), ${data.accounts.length} account(s), Keychain=${data.systemInfo.safeStorageAvailable}`
    );
    db.flushSync();
    app.exit(0);
    return;
  }

  scheduleBackgroundTimers();
  void imapSvc.startIdleWatchers();

  nativeTheme.on('updated', () => {
    broadcastDataUpdate();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  if (bgSyncTimer) clearInterval(bgSyncTimer);
  if (digestTimer) clearInterval(digestTimer);
  void imapSvc?.stopIdleWatchers();
  db?.flushSync();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!tray || isQuitting)) {
    app.quit();
  }
});

void bootstrapApp().catch((err) => {
  console.error('Fatal startup error:', err);
  app.exit(1);
});
