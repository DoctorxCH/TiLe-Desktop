import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACCOUNT_ID_ALL, ACCOUNT_ID_OUTLOOK, MAIL_FOLDERS, type AppBootstrapData, type AppContact, type AppLanguage, type ComposeDraftState, type EmailMessage, type MailAccount, type MailFolder, type OutgoingAttachment, type ThemeMode, type TileTab, type UserSettings } from '../shared/types';
import { formatMessage, type LocaleDictionary } from '../shared/i18n';
import { AboutDialog } from './components/AboutDialog';
import { AccountSubscriptionDialog } from './components/AccountSubscriptionDialog';
import { AddAccountDialog } from './components/AddAccountDialog';
import { BugReportDialog } from './components/BugReportDialog';
import { CalendarView } from './components/CalendarView';
import { CommandPalette } from './components/CommandPalette';
import { ComposeModal } from './components/ComposeModal';
import { ContactsView } from './components/ContactsView';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { HeaderBar } from './components/HeaderBar';
import { InboxView } from './components/InboxView';
import { OnboardingView } from './components/OnboardingView';
import { SettingsView } from './components/SettingsView';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { SidebarNav } from './components/SidebarNav';
import { SupportDialog } from './components/SupportDialog';
import { TasksView } from './components/TasksView';
import { I18nContext, createTranslator } from './state/i18nContext';
import { formatIpcError } from './utils/formatError';

interface PendingSendState {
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
  };
  draftSnapshot: ComposeDraftState;
  recipientLabel: string;
  secondsLeft: number;
}

const TAB_ORDER: readonly TileTab[] = [
  'INBOX',
  'DASHBOARD',
  'CALENDAR',
  'TASKS',
  'DIGEST',
  'CONTACTS',
  'SETTINGS',
];

export function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null);
  const [locales, setLocales] = useState<Record<string, LocaleDictionary>>({});
  const [assets, setAssets] = useState({
    logo: '',
    qr: '',
    digest: '',
    outlook: '',
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedTab, setSelectedTab] = useState<TileTab>('INBOX');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(ACCOUNT_ID_ALL);
  const [selectedFolder, setSelectedFolder] = useState<MailFolder>('INBOX');
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDraft, setComposeDraft] = useState<ComposeDraftState | null>(null);
  const [pendingSend, setPendingSend] = useState<PendingSendState | null>(null);

  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<MailAccount | null>(null);
  const [subscriptionDialogOpen, setSubscriptionDialogOpen] = useState(false);
  const [subscriptionReason, setSubscriptionReason] = useState<string | null>(null);

  const [supportOpen, setSupportOpen] = useState(false);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [forceOnboarding, setForceOnboarding] = useState(false);

  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg: isError ? formatIpcError(msg) : msg, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Load initial app state, locales, assets, and push listeners
  useEffect(() => {
    let mounted = true;
    Promise.all([
      window.tileApi.bootstrap(),
      window.tileApi.getLocales(),
      window.tileApi.getAssetUrl('tile_logo.jpg'),
      window.tileApi.getAssetUrl('buymeacoffee_qr.png'),
      window.tileApi.getAssetUrl('digest_evening.jpg'),
      window.tileApi.getAssetUrl('outlook_connect.jpg'),
    ])
      .then(([boot, loc, logo, qr, digest, outlook]) => {
        if (!mounted) return;
        setData(boot);
        setLocales(loc);
        setAssets({ logo, qr, digest, outlook });
      })
      .catch((err) => {
        console.error('Bootstrap failed:', err);
      });

    const unsubData = window.tileApi.onDataUpdated((next) => {
      setData(next);
    });
    const unsubOpenMail = window.tileApi.onOpenEmailRequested((emailId) => {
      setSelectedTab('INBOX');
      setSelectedFolder('INBOX');
      setSelectedEmailId(emailId);
    });

    return () => {
      mounted = false;
      unsubData();
      unsubOpenMail();
    };
  }, []);

  // Sync HTML root theme class with settings.themeMode
  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    root.classList.remove('theme-light', 'theme-dark');
    if (data.settings.themeMode === 'LIGHT') {
      root.classList.add('theme-light');
    } else if (data.settings.themeMode === 'DARK') {
      root.classList.add('theme-dark');
    } else if (data.systemDarkMode) {
      root.classList.add('theme-dark');
    }
    root.lang = data.settings.appLanguage;
  }, [data?.settings.themeMode, data?.systemDarkMode, data?.settings.appLanguage]);

  const language: AppLanguage = data?.settings.appLanguage ?? 'de';
  const t = useMemo(() => createTranslator(language, locales), [language, locales]);

  const openAccountSubscription = useCallback((reason?: string) => {
    setSubscriptionReason(reason ?? null);
    setSubscriptionDialogOpen(true);
  }, []);

  const handleSelectTab = useCallback(
    (tab: TileTab) => {
      if (!data) return;
      const isDe = data.settings.appLanguage === 'de';
      if ((tab === 'CALENDAR' || tab === 'DIGEST') && !data.hasPlusAccess) {
        openAccountSubscription(
          tab === 'CALENDAR'
            ? isDe
              ? 'Der Kalender ist ab TiLe Plus verfügbar.'
              : 'Calendar is available starting with TiLe Plus.'
            : isDe
              ? 'Der Tagesbericht ist ab TiLe Plus verfügbar.'
              : 'Daily Digest is available starting with TiLe Plus.'
        );
        return;
      }
      if (tab === 'TASKS' && !data.hasProAccess) {
        openAccountSubscription(
          isDe
            ? 'Aufgaben & KI-Aufgabenextraktion sind ab TiLe Pro verfügbar.'
            : 'Tasks & AI task extraction are available starting with TiLe Pro.'
        );
        return;
      }
      setSelectedTab(tab);
    },
    [data, openAccountSubscription]
  );

  const handleSetLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const updated = await window.tileApi.updateSettings({ appLanguage: nextLang });
      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
    },
    []
  );

  const handleUpdateSettings = useCallback(async (partial: Partial<UserSettings>) => {
    const updated = await window.tileApi.updateSettings(partial);
    setData((prev) => (prev ? { ...prev, settings: updated } : prev));
  }, []);

  const handleCycleTheme = useCallback(() => {
    if (!data) return;
    const order: ThemeMode[] = ['SYSTEM', 'LIGHT', 'DARK'];
    const idx = order.indexOf(data.settings.themeMode);
    const nextMode = order[(idx + 1) % order.length];
    void handleUpdateSettings({ themeMode: nextMode });
  }, [data, handleUpdateSettings]);

  const handleSyncAll = useCallback(
    async (olderOffset = 0) => {
      if (isSyncing) return;
      setIsSyncing(true);
      try {
        const res = await window.tileApi.syncAllAccounts(olderOffset);
        setData(res.data);
        if (res.outcome.errors.length > 0) {
          showToast(res.outcome.errors[0], true);
        } else if (res.outcome.fetchedMessages > 0) {
          showToast(`${res.outcome.fetchedMessages} synced`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      } finally {
        setIsSyncing(false);
      }
    },
    [isSyncing, showToast]
  );

  const makeBlankDraft = useCallback(
    (overrides: Partial<ComposeDraftState> = {}): ComposeDraftState => {
      const s = data?.settings;
      const defaultFrom =
        selectedAccountId !== ACCOUNT_ID_ALL
          ? selectedAccountId
          : s?.isOutlookConnected
            ? ACCOUNT_ID_OUTLOOK
            : (data?.accounts.find((a) => a.isEnabled)?.id ?? '');

      return {
        fromAccountId: defaultFrom,
        to: '',
        cc: '',
        subject: '',
        body: '',
        encryptEnabled: s?.encryptByDefault ?? false,
        includeSignature: s?.signatureEnabled ?? true,
        activeSignatureText: s?.signatureText ?? '',
        selectedSignatureKey: 'global',
        isHtmlMode: s?.sendAsHtml ?? true,
        fontOption: s?.defaultFont ?? 'SANS',
        fontSizePx: s?.defaultFontSizePx ?? 15,
        textColorHex: s?.defaultTextColorHex ?? '#1E293B',
        highlightColorHex: s?.defaultHighlightColorHex ?? 'transparent',
        alignment: 'LEFT',
        lineHeight: s?.defaultLineHeight ?? '1.55',
        attachments: [],
        replyContext: null,
        existingDraftId: null,
        ...overrides,
      };
    },
    [data, selectedAccountId]
  );

  const openNewCompose = useCallback(
    (prefillTo = '') => {
      setComposeDraft(makeBlankDraft({ to: prefillTo }));
      setComposeOpen(true);
    },
    [makeBlankDraft]
  );

  const openReply = useCallback(
    (email: EmailMessage, replyAll = false, initialBody?: string) => {
      const cleanSubj = /^re:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`;
      const ccAddresses = replyAll
        ? [email.recipients, email.cc]
          .join(',')
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(
            (s) =>
              s.length > 0 &&
              s.toLowerCase() !== email.senderEmail.toLowerCase() &&
              s.toLowerCase() !== email.accountEmail.toLowerCase()
          )
          .join(', ')
        : '';
      const quoted = initialBody
        ? initialBody
        : `\n\n--- ${email.senderName || email.senderEmail} ---\n${email.bodyText
          .split('\n')
          .slice(0, 12)
          .map((line) => `> ${line}`)
          .join('\n')}`;

      setComposeDraft(
        makeBlankDraft({
          fromAccountId: email.accountId,
          to: email.senderEmail,
          cc: ccAddresses,
          subject: cleanSubj,
          body: quoted,
          includeSignature: data?.settings.includeSignatureOnReplies ?? true,
          replyContext: email.bodyText.slice(0, 1500),
        })
      );
      setComposeOpen(true);
    },
    [makeBlankDraft, data?.settings.includeSignatureOnReplies]
  );

  const openForward = useCallback(
    (email: EmailMessage) => {
      const cleanSubj = /^(fwd|wg):/i.test(email.subject) ? email.subject : `Fwd: ${email.subject}`;
      const forwardedBody = `\n\n--- Forwarded Message ---\nFrom: ${email.senderName} <${email.senderEmail}>\nSubject: ${email.subject}\n\n${email.bodyText}`;
      setComposeDraft(
        makeBlankDraft({
          fromAccountId: email.accountId,
          subject: cleanSubj,
          body: forwardedBody,
        })
      );
      setComposeOpen(true);
    },
    [makeBlankDraft]
  );

  const openDraftForEdit = useCallback(
    (email: EmailMessage) => {
      setComposeDraft(
        makeBlankDraft({
          fromAccountId: email.accountId,
          to: email.recipients,
          cc: email.cc,
          subject: email.subject,
          body: email.bodyText,
          encryptEnabled: email.isEncrypted,
          existingDraftId: email.id,
        })
      );
      setComposeOpen(true);
    },
    [makeBlankDraft]
  );

  const executeSendNow = useCallback(
    (params: PendingSendState['params'], draftSnapshot: ComposeDraftState) => {
      window.tileApi
        .sendEmail(params)
        .then((res) => {
          setData(res.data);
          showToast(
            language === 'de'
              ? `Gesendet über ${res.sentVia}`
              : `Sent via ${res.sentVia}`
          );
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : String(err), true);
          // Never lose the user's email on send failure — reopen composer with full draft
          setComposeDraft(draftSnapshot);
          setComposeOpen(true);
        });
    },
    [language, showToast]
  );

  // Undo-Send countdown effect
  useEffect(() => {
    if (!pendingSend) return;
    if (pendingSend.secondsLeft <= 0) {
      const current = pendingSend;
      setPendingSend(null);
      executeSendNow(current.params, current.draftSnapshot);
      return;
    }
    const timer = window.setTimeout(() => {
      setPendingSend((prev) => (prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pendingSend, executeSendNow]);

  const handleRequestSend = useCallback(
    (params: PendingSendState['params']) => {
      const snapshot = makeBlankDraft({
        fromAccountId: params.accountId,
        to: params.toList.join(', '),
        cc: params.ccList.join(', '),
        subject: params.subject,
        body: params.plainBody,
        encryptEnabled: params.encryptEnabled,
        attachments: params.attachments,
        existingDraftId: params.existingDraftId,
      });

      // Flush any previously queued Undo-Send instead of overwriting/dropping it
      if (pendingSend) {
        const prev = pendingSend;
        setPendingSend(null);
        executeSendNow(prev.params, prev.draftSnapshot);
      }

      const delay = data?.settings.undoSendDelaySeconds ?? 0;
      if (delay <= 0) {
        executeSendNow(params, snapshot);
        return;
      }

      setPendingSend({
        params,
        draftSnapshot: snapshot,
        recipientLabel: params.toList[0] ?? '',
        secondsLeft: delay,
      });
    },
    [data?.settings.undoSendDelaySeconds, makeBlankDraft, pendingSend, executeSendNow]
  );

  const selectedEmail = useMemo(
    () => data?.emails.find((m) => m.id === selectedEmailId) ?? null,
    [data?.emails, selectedEmailId]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName ?? '').toUpperCase();
      const isTyping =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        Boolean((document.activeElement as HTMLElement | null)?.isContentEditable);
      const anyModalOpen =
        composeOpen ||
        accountDialogOpen ||
        supportOpen ||
        bugReportOpen ||
        aboutOpen ||
        shortcutsOpen;

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'n' && !anyModalOpen) {
          e.preventDefault();
          openNewCompose();
          return;
        }
        if (k === 'r' && !anyModalOpen) {
          e.preventDefault();
          void handleSyncAll();
          return;
        }
        if (k === 'f' && !anyModalOpen) {
          e.preventDefault();
          setSelectedTab('INBOX');
          requestAnimationFrame(() => {
            const el = document.getElementById('inbox-search-input') as HTMLInputElement | null;
            el?.focus();
            el?.select();
          });
          return;
        }
        if (e.key >= '1' && e.key <= '7' && !anyModalOpen) {
          e.preventDefault();
          const idx = Number(e.key) - 1;
          if (TAB_ORDER[idx]) setSelectedTab(TAB_ORDER[idx]);
          return;
        }
      }

      if (isTyping || anyModalOpen) return;

      if (selectedTab === 'INBOX' && selectedEmail) {
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          openReply(selectedEmail, false);
        } else if (e.key.toLowerCase() === 'e') {
          e.preventDefault();
          void window.tileApi
            .moveEmailsToFolder([selectedEmail.id], 'ARCHIVE')
            .then((next) => setData(next));
        } else if (e.key === 'Delete') {
          e.preventDefault();
          void window.tileApi.deleteEmails([selectedEmail.id]).then((next) => {
            setData(next);
            setSelectedEmailId(null);
          });
        } else if (e.key === 'Escape') {
          setSelectedEmailId(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    data,
    composeOpen,
    accountDialogOpen,
    supportOpen,
    bugReportOpen,
    aboutOpen,
    shortcutsOpen,
    selectedTab,
    selectedEmail,
    openNewCompose,
    openReply,
    handleSyncAll,
  ]);

  // Global Ctrl+K / Cmd+K for Command Palette + native menu/tray/mailto events
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const unsubMailto = window.tileApi.onComposeMailtoRequested((payload) => {
      openNewCompose(payload.to);
      if (payload.subject || payload.body || payload.cc) {
        setComposeDraft((prev) =>
          prev
            ? {
              ...prev,
              to: payload.to || prev.to,
              cc: payload.cc || prev.cc,
              subject: payload.subject || prev.subject,
              body: payload.body || prev.body,
            }
            : prev
        );
      }
    });

    const unsubQuick = window.tileApi.onQuickActionRequested((action) => {
      if (action === 'compose') openNewCompose();
      else if (action === 'sync') void handleSyncAll();
      else if (action === 'settings') setSelectedTab('SETTINGS');
      else if (action === 'command_palette') setCommandPaletteOpen(true);
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubMailto();
      unsubQuick();
    };
  }, [openNewCompose, handleSyncAll]);

  // Derived counters for Sidebar
  const unreadByFolder = useMemo(() => {
    const counts: Record<MailFolder, number> = {
      INBOX: 0,
      OFFERS: 0,
      NEWSLETTER: 0,
      SPAM: 0,
      SENT: 0,
      DRAFTS: 0,
      ARCHIVE: 0,
      TRASH: 0,
    };
    if (!data) return counts;
    for (const mail of data.emails) {
      if (selectedAccountId !== ACCOUNT_ID_ALL && mail.accountId !== selectedAccountId) continue;
      if (!mail.isRead && MAIL_FOLDERS.includes(mail.folder)) {
        counts[mail.folder] += 1;
      }
    }
    return counts;
  }, [data, selectedAccountId]);

  const openTasksCount = useMemo(
    () => (data ? data.tasks.filter((task) => !task.isCompleted).length : 0),
    [data]
  );

  const upcomingEventsCount = useMemo(() => {
    if (!data) return 0;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return data.calendarEvents.filter((ev) => ev.endMillis >= todayStart.getTime()).length;
  }, [data]);

  if (!data) {
    return (
      <div className="h-screen flex items-center justify-center text-sm font-medium">
        Loading TiLe Desktop…
      </div>
    );
  }

  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  return (
    <I18nContext.Provider
      value={{
        language,
        locales,
        t,
        setLanguage: (nextLang) => void handleSetLanguage(nextLang),
      }}
    >
      <div className="h-screen w-screen flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg)', color: 'var(--text)' }}>
        <HeaderBar
          themeMode={data.settings.themeMode}
          isSyncing={isSyncing}
          logoUrl={assets.logo}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          onCycleTheme={handleCycleTheme}
          onSyncNow={() => void handleSyncAll()}
          onComposeNew={() => openNewCompose()}
          onOpenBugReport={() => setBugReportOpen(true)}
          onOpenSupport={() => setSupportOpen(true)}
          onOpenAbout={() => setAboutOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onReopenOnboarding={() => setForceOnboarding(true)}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <SidebarNav
            collapsed={sidebarCollapsed}
            selectedTab={selectedTab}
            selectedAccountId={selectedAccountId}
            selectedFolder={selectedFolder}
            accounts={data.accounts}
            settings={data.settings}
            unreadByFolder={unreadByFolder}
            openTasksCount={openTasksCount}
            upcomingEventsCount={upcomingEventsCount}
            contactsCount={data.contacts.length}
            userProfile={data.userProfile}
            subscriptionTier={data.subscriptionTier}
            hasPlusAccess={data.hasPlusAccess}
            hasProAccess={data.hasProAccess}
            onSelectTab={handleSelectTab}
            onSelectAccount={(accId) => {
              setSelectedAccountId(accId);
              setSelectedTab('INBOX');
            }}
            onSelectFolder={(folder) => {
              setSelectedFolder(folder);
              setSelectedEmailId(null);
              setSelectedTab('INBOX');
            }}
            onAddAccount={() => {
              setEditingAccount(null);
              setAccountDialogOpen(true);
            }}
            onOpenAccountSubscription={() => openAccountSubscription()}
            onOpenSupport={() => setSupportOpen(true)}
          />

          <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
            {selectedTab === 'INBOX' && (
              <InboxView
                accounts={data.accounts}
                emails={data.emails}
                contacts={data.contacts}
                trustedKeys={data.trustedKeys}
                selectedAccountId={selectedAccountId}
                selectedFolder={selectedFolder}
                selectedEmailId={selectedEmailId}
                settings={data.settings}
                isSyncing={isSyncing}
                onSelectEmail={(id) => setSelectedEmailId(id)}
                onSyncMore={() => handleSyncAll(data.emails.length)}
                onAutoSort={async () => {
                  if (!data.hasPlusAccess) {
                    openAccountSubscription(
                      language === 'de'
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  const res = await window.tileApi.runAutoSort();
                  setData(res.data);
                  showToast(`${res.movedCount} moved`);
                }}
                onMarkRead={async (ids, isRead) => {
                  const next = await window.tileApi.markEmailRead(ids, isRead);
                  setData(next);
                }}
                onToggleStar={async (id) => {
                  const next = await window.tileApi.toggleEmailStar(id);
                  setData(next);
                }}
                onMoveEmails={async (ids, folder) => {
                  const next = await window.tileApi.moveEmailsToFolder(ids, folder);
                  setData(next);
                  if (selectedEmailId && ids.includes(selectedEmailId)) {
                    setSelectedEmailId(null);
                  }
                }}
                onDeleteEmails={async (ids) => {
                  const next = await window.tileApi.deleteEmails(ids);
                  setData(next);
                  if (selectedEmailId && ids.includes(selectedEmailId)) {
                    setSelectedEmailId(null);
                  }
                }}
                onBlockSender={async (mail) => {
                  const next = await window.tileApi.blockSender(mail);
                  setData(next);
                  showToast(mail.senderEmail);
                }}
                onReplyEmail={openReply}
                onForwardEmail={openForward}
                onEditDraft={openDraftForEdit}
                onAddAccount={() => {
                  setEditingAccount(null);
                  setAccountDialogOpen(true);
                }}
                onRefreshData={(next) => setData(next)}
                onCreatedEventFromInvite={() => setSelectedTab('CALENDAR')}
                onShowToast={showToast}
              />
            )}

            {selectedTab === 'DASHBOARD' && (
              <DashboardView
                accounts={data.accounts}
                emails={data.emails}
                tasks={data.tasks}
                calendarEvents={data.calendarEvents}
                contacts={data.contacts}
                dailyReports={data.dailyReports}
                settings={data.settings}
                onNavigateTab={handleSelectTab}
                onOpenInboxFolder={(folder) => {
                  setSelectedFolder(folder);
                  setSelectedTab('INBOX');
                }}
                onOpenEmail={(emailId) => {
                  setSelectedTab('INBOX');
                  setSelectedEmailId(emailId);
                }}
                onAddAccount={() => {
                  setEditingAccount(null);
                  setAccountDialogOpen(true);
                }}
              />
            )}

            {selectedTab === 'CALENDAR' && (
              <CalendarView
                events={data.calendarEvents}
                sources={data.calendarSources}
                settings={data.settings}
                onRefreshData={setData}
                onShowToast={showToast}
              />
            )}

            {selectedTab === 'TASKS' && (
              <TasksView tasks={data.tasks} onRefreshData={setData} onShowToast={showToast} />
            )}

            {selectedTab === 'DIGEST' && (
              <DailyReportView
                reports={data.dailyReports}
                settings={data.settings}
                bannerUrl={assets.digest}
                onUpdateSettings={handleUpdateSettings}
                onRefreshData={setData}
                onShowToast={showToast}
              />
            )}

            {selectedTab === 'CONTACTS' && (
              <ContactsView
                contacts={data.contacts}
                onRefreshData={setData}
                onComposeTo={(emailAddr) => openNewCompose(emailAddr)}
                onScheduleWithContact={async (contact: AppContact) => {
                  const start = Date.now() + 3600_000;
                  const next = await window.tileApi.upsertCalendarEvent(
                    {
                      remoteId: null,
                      accountId: 'LOCAL',
                      accountEmail: '',
                      title: `Meeting: ${contact.name || contact.email}`,
                      description: '',
                      location: '',
                      startMillis: start,
                      endMillis: start + 3600_000,
                      isAllDay: false,
                      organizer: '',
                      attendeesCsv: contact.email,
                      rsvpStatus: 'ACCEPTED',
                      recurrence: 'NONE',
                      reminderMinutes: 15,
                      colorIndex: 3,
                      linkedEmailId: null,
                      linkedTaskId: null,
                      source: 'LOCAL',
                    },
                    false
                  );
                  setData(next);
                  setSelectedTab('CALENDAR');
                }}
                onFilterEmailsByContact={(emailAddr) => {
                  setSelectedTab('INBOX');
                  const match = data.emails.find(
                    (m) =>
                      m.senderEmail.toLowerCase() === emailAddr.toLowerCase() ||
                      m.recipients.toLowerCase().includes(emailAddr.toLowerCase())
                  );
                  if (match) {
                    setSelectedFolder(match.folder);
                    setSelectedEmailId(match.id);
                  }
                }}
                onShowToast={showToast}
              />
            )}

            {selectedTab === 'SETTINGS' && (
              <SettingsView
                settings={data.settings}
                accounts={data.accounts}
                calendarSources={data.calendarSources}
                trustedKeys={data.trustedKeys}
                ownKeyInfo={data.ownKeyInfo}
                filterRules={data.filterRules}
                debugEvents={data.debugEvents}
                systemInfo={data.systemInfo}
                userProfile={data.userProfile}
                subscriptionTier={data.subscriptionTier}
                hasPlusAccess={data.hasPlusAccess}
                hasProAccess={data.hasProAccess}
                weeklyTokenUsage={data.weeklyTokenUsage}
                onUpdateSettings={handleUpdateSettings}
                onRefreshData={setData}
                onOpenAccountSubscription={openAccountSubscription}
                onOpenAddAccount={() => {
                  setEditingAccount(null);
                  setAccountDialogOpen(true);
                }}
                onOpenEditAccount={(acc) => {
                  setEditingAccount(acc);
                  setAccountDialogOpen(true);
                }}
                onShowToast={showToast}
              />
            )}
          </main>
        </div>

        {/* Modals */}
        <ComposeModal
          open={composeOpen}
          initialDraft={composeDraft}
          accounts={data.accounts}
          emails={data.emails}
          contacts={data.contacts}
          trustedKeys={data.trustedKeys}
          settings={data.settings}
          onClose={() => setComposeOpen(false)}
          onSaveDraft={async (draft) => {
            const next = await window.tileApi.saveDraft(draft);
            setData(next);
            showToast(t('compose.save_draft'));
          }}
          onSendEmail={handleRequestSend}
          onSaveStyleDefaults={async (partial) => {
            await handleUpdateSettings(partial);
            showToast(t('compose.save_style'));
          }}
          onShowToast={showToast}
        />

        <AddAccountDialog
          open={accountDialogOpen}
          editingAccount={editingAccount}
          settings={data.settings}
          outlookBannerUrl={assets.outlook}
          onClose={() => setAccountDialogOpen(false)}
          onSaved={(next) => setData(next)}
          onShowToast={showToast}
        />

        <OnboardingView
          open={!data.settings.onboardingCompleted || forceOnboarding}
          logoUrl={assets.logo}
          onComplete={async () => {
            setForceOnboarding(false);
            if (!data.settings.onboardingCompleted) {
              await handleUpdateSettings({ onboardingCompleted: true });
            }
          }}
          onAddAccount={() => {
            setEditingAccount(null);
            setAccountDialogOpen(true);
          }}
        />

        <CommandPalette
          open={commandPaletteOpen}
          emails={data.emails}
          onClose={() => setCommandPaletteOpen(false)}
          onSelectTab={handleSelectTab}
          onSelectFolder={(folder) => {
            setSelectedFolder(folder);
            setSelectedEmailId(null);
            setSelectedTab('INBOX');
          }}
          onOpenEmail={(emailId) => {
            const match = data.emails.find((m) => m.id === emailId);
            if (match) setSelectedFolder(match.folder);
            setSelectedEmailId(emailId);
            setSelectedTab('INBOX');
          }}
          onComposeNew={() => openNewCompose()}
          onSyncNow={() => void handleSyncAll()}
          onCycleTheme={handleCycleTheme}
          onAddAccount={() => {
            setEditingAccount(null);
            setAccountDialogOpen(true);
          }}
          onOpenAccountSubscription={() => openAccountSubscription()}
        />

        <AccountSubscriptionDialog
          open={subscriptionDialogOpen}
          reason={subscriptionReason}
          userProfile={data.userProfile}
          subscriptionTier={data.subscriptionTier}
          firebaseConfigured={data.firebaseConfigured}
          googleAuthConfigured={data.googleAuthConfigured}
          weeklyTokenUsage={data.weeklyTokenUsage}
          cloudSyncLastAt={data.cloudSyncLastAt}
          pricingConfig={data.pricingConfig}
          onClose={() => setSubscriptionDialogOpen(false)}
          onRefreshData={setData}
          onShowToast={showToast}
        />

        <SupportDialog open={supportOpen} onClose={() => setSupportOpen(false)} qrUrl={assets.qr} />

        <BugReportDialog
          open={bugReportOpen}
          onClose={() => setBugReportOpen(false)}
          systemInfo={data.systemInfo}
          onShowToast={(msg) => showToast(msg)}
        />

        <AboutDialog
          open={aboutOpen}
          onClose={() => setAboutOpen(false)}
          logoUrl={assets.logo}
        />

        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        {/* Undo-Send Snackbar */}
        {pendingSend && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full border shadow-xl flex items-center gap-3 text-xs font-medium"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--primary)',
              color: 'var(--text)',
            }}
          >
            <span>
              {formatMessage(dict, fallback, 'compose.undo_send_pending', {
                seconds: pendingSend.secondsLeft,
                recipient: pendingSend.recipientLabel,
              })}
            </span>
            <button
              type="button"
              onClick={() => {
                const current = pendingSend;
                setPendingSend(null);
                executeSendNow(current.params, current.draftSnapshot);
              }}
              className="font-bold underline cursor-pointer"
              style={{ color: 'var(--text)' }}
            >
              {language === 'de' ? 'Sofort senden' : 'Send now'}
            </button>
            <button
              type="button"
              onClick={() => {
                const restore = pendingSend.draftSnapshot;
                setPendingSend(null);
                setComposeDraft(restore);
                setComposeOpen(true);
              }}
              className="font-bold underline cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              {t('compose.undo_send_cancel')}
            </button>
          </div>
        )}

        {/* Toast notification */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl border shadow-lg text-xs font-semibold"
            style={{
              backgroundColor: toast.isError ? '#991B1B' : 'var(--surface)',
              borderColor: toast.isError ? '#EF4444' : 'var(--outline)',
              color: toast.isError ? '#FFFFFF' : 'var(--text)',
            }}
          >
            {toast.msg}
          </div>
        )}
      </div>
    </I18nContext.Provider>
  );
}
