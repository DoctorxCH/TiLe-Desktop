import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Filter,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  RefreshCw,
  Reply,
  Forward,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Star,
  Trash2,
  UserX,
  Plus,
} from 'lucide-react';
import { ACCOUNT_ACCENT_COLORS } from '../../shared/defaults';
import { formatMessage } from '../../shared/i18n';
import { groupEmailsIntoThreads } from '../../shared/threadGrouping';
import {
  ACCOUNT_ID_ALL,
  ACCOUNT_ID_OUTLOOK,
  MAIL_FOLDERS,
  type AppContact,
  type CalendarEvent,
  type EmailMessage,
  type EncryptionKey,
  type MailAccount,
  type MailFolder,
  type UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { EmailDetailPane } from './EmailDetailPane';
import { SenderLogoAvatar } from './SenderLogoAvatar';
import { ModalDialog } from './ModalDialog';

interface InboxViewProps {
  accounts: MailAccount[];
  emails: EmailMessage[];
  contacts: AppContact[];
  trustedKeys: EncryptionKey[];
  selectedAccountId: string;
  selectedFolder: MailFolder;
  selectedEmailId: string | null;
  settings: UserSettings;
  isSyncing: boolean;
  onSelectEmail: (emailId: string | null) => void;
  onSyncMore: () => Promise<void>;
  onAutoSort: () => Promise<void>;
  onMarkRead: (ids: string[], isRead: boolean) => Promise<void>;
  onToggleStar: (id: string) => Promise<void>;
  onMoveEmails: (ids: string[], folder: MailFolder) => Promise<void>;
  onDeleteEmails: (ids: string[]) => Promise<void>;
  onBlockSender: (email: EmailMessage) => Promise<void>;
  onReplyEmail: (email: EmailMessage, replyAll?: boolean, initialBody?: string) => void;
  onForwardEmail: (email: EmailMessage) => void;
  onEditDraft: (email: EmailMessage) => void;
  onAddAccount: () => void;
  onRefreshData: (nextData: import('../../shared/types').AppBootstrapData) => void;
  onCreatedEventFromInvite: (events: CalendarEvent[]) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  email: EmailMessage;
}

function formatShortTime(ts: number, locale: string): string {
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function InboxView({
  accounts,
  emails,
  contacts,
  trustedKeys,
  selectedAccountId,
  selectedFolder,
  selectedEmailId,
  settings,
  isSyncing,
  onSelectEmail,
  onSyncMore,
  onAutoSort,
  onMarkRead,
  onToggleStar,
  onMoveEmails,
  onDeleteEmails,
  onBlockSender,
  onReplyEmail,
  onForwardEmail,
  onEditDraft,
  onAddAccount,
  onRefreshData,
  onCreatedEventFromInvite,
  onShowToast,
}: InboxViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [searchQuery, setSearchQuery] = useState('');
  const [filterAttachment, setFilterAttachment] = useState(false);
  const [filterUnread, setFilterUnread] = useState(false);
  const [filterStarred, setFilterStarred] = useState(false);
  const [filterDays, setFilterDays] = useState<0 | 7 | 30>(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const contextRef = useRef<HTMLDivElement>(null);

  // Build accent color map per account
  const accountColorMap = useMemo(() => {
    const map = new Map<string, string>();
    map.set(
      ACCOUNT_ID_OUTLOOK,
      ACCOUNT_ACCENT_COLORS[settings.outlookAccentColorIndex % ACCOUNT_ACCENT_COLORS.length]
    );
    accounts.forEach((acc) => {
      map.set(acc.id, ACCOUNT_ACCENT_COLORS[acc.accentColorIndex % ACCOUNT_ACCENT_COLORS.length]);
    });
    return map;
  }, [accounts, settings.outlookAccentColorIndex]);

  const hasConnectedAccounts = accounts.length > 0 || settings.isOutlookConnected;

  // Close context menu on outside click / scroll / Escape
  useEffect(() => {
    if (!contextMenu) return;
    const handleClick = (e: MouseEvent) => {
      if (contextRef.current && !contextRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKey);
    };
  }, [contextMenu]);

  // Clear selection when changing folder/account
  useEffect(() => {
    setSelectedIds(new Set());
    setMoveMenuOpen(false);
  }, [selectedAccountId, selectedFolder]);

  const filteredEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cutoffMs = filterDays > 0 ? Date.now() - filterDays * 86_400_000 : 0;

    return emails.filter((mail) => {
      if (selectedAccountId !== ACCOUNT_ID_ALL && mail.accountId !== selectedAccountId) {
        return false;
      }
      if (mail.folder !== selectedFolder) return false;
      if (filterAttachment && !mail.hasAttachments) return false;
      if (filterUnread && mail.isRead) return false;
      if (filterStarred && !mail.isStarred) return false;
      if (cutoffMs > 0 && mail.timestamp < cutoffMs) return false;
      if (q) {
        const haystack =
          `${mail.subject} ${mail.senderName} ${mail.senderEmail} ${mail.recipients} ${mail.bodyPreview}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    emails,
    selectedAccountId,
    selectedFolder,
    filterAttachment,
    filterUnread,
    filterStarred,
    filterDays,
    searchQuery,
  ]);

  const displayItems = useMemo(() => {
    if (settings.conversationThreadsEnabled && selectedFolder !== 'DRAFTS') {
      return groupEmailsIntoThreads(filteredEmails).map((thread) => ({
        key: thread.threadKey,
        lead: thread.latestEmail,
        messages: thread.messages,
        unreadCount: thread.unreadCount,
      }));
    }
    return filteredEmails.map((mail) => ({
      key: mail.id,
      lead: mail,
      messages: [mail],
      unreadCount: mail.isRead ? 0 : 1,
    }));
  }, [filteredEmails, settings.conversationThreadsEnabled, selectedFolder]);

  const selectedEmail = useMemo(
    () => emails.find((m) => m.id === selectedEmailId) ?? null,
    [emails, selectedEmailId]
  );

  const selectedThreadMessages = useMemo(() => {
    if (!selectedEmail) return [];
    if (!settings.conversationThreadsEnabled || selectedEmail.folder === 'DRAFTS') {
      return [selectedEmail];
    }
    const groups = groupEmailsIntoThreads(
      emails.filter((m) => m.folder === selectedEmail.folder)
    );
    const hit = groups.find((g) => g.messages.some((m) => m.id === selectedEmail.id));
    return hit ? hit.messages : [selectedEmail];
  }, [emails, selectedEmail, settings.conversationThreadsEnabled]);

  const anyFilterActive =
    Boolean(searchQuery.trim()) ||
    filterAttachment ||
    filterUnread ||
    filterStarred ||
    filterDays > 0;

  const toggleItemSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleOpenMessage = async (mail: EmailMessage) => {
    if (mail.folder === 'DRAFTS') {
      onEditDraft(mail);
      return;
    }
    onSelectEmail(mail.id);
    if (!mail.isRead && settings.markAsReadOnOpen) {
      await onMarkRead([mail.id], true);
    }
  };

  const requestDelete = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (settings.confirmBeforeDelete) {
      setConfirmDeleteIds(ids);
      return;
    }
    await onDeleteEmails(ids);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  };

  const localeCode = language === 'de' ? 'de-DE' : 'en-US';

  return (
    <div className="h-full flex min-h-0 overflow-hidden">
      {/* Left pane: Toolbar + Message list */}
      <section
        aria-label={t(`folder.${selectedFolder}`)}
        className={`flex flex-col min-h-0 min-w-0 overflow-hidden border-r shrink-0 ${
          selectedEmail ? 'hidden lg:flex lg:w-[420px] xl:w-[450px]' : 'w-full lg:w-[420px] xl:w-[450px]'
        }`}
        style={{
          borderColor: 'var(--outline-var)',
          backgroundColor: 'var(--bg)',
        }}
      >
        {/* Top search & filter bar */}
        <div
          className="p-3 border-b space-y-2.5 shrink-0"
          style={{
            borderColor: 'var(--outline-var)',
            backgroundColor: 'var(--surface)',
          }}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                id="inbox-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('inbox.search_placeholder')}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>

            {selectedFolder === 'INBOX' && (
              <button
                type="button"
                onClick={() => void onAutoSort()}
                title={t('inbox.auto_sort')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                style={{ borderColor: 'var(--outline)' }}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                <span className="hidden sm:inline">{t('inbox.auto_sort')}</span>
              </button>
            )}
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium mr-1" style={{ color: 'var(--text-muted)' }}>
              <Filter className="w-3 h-3" aria-hidden="true" />
            </span>

            <button
              type="button"
              onClick={() => setFilterUnread((v) => !v)}
              aria-pressed={filterUnread}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                filterUnread ? 'font-semibold' : ''
              }`}
              style={{
                backgroundColor: filterUnread ? 'var(--primary-container)' : 'transparent',
                color: filterUnread ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                borderColor: filterUnread ? 'var(--primary)' : 'var(--outline)',
              }}
            >
              {t('inbox.filter_unread')}
            </button>

            <button
              type="button"
              onClick={() => setFilterStarred((v) => !v)}
              aria-pressed={filterStarred}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                filterStarred ? 'font-semibold' : ''
              }`}
              style={{
                backgroundColor: filterStarred ? 'var(--primary-container)' : 'transparent',
                color: filterStarred ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                borderColor: filterStarred ? 'var(--primary)' : 'var(--outline)',
              }}
            >
              <Star className="w-3 h-3" aria-hidden="true" />
              <span>{t('inbox.filter_starred')}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterAttachment((v) => !v)}
              aria-pressed={filterAttachment}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                filterAttachment ? 'font-semibold' : ''
              }`}
              style={{
                backgroundColor: filterAttachment ? 'var(--primary-container)' : 'transparent',
                color: filterAttachment ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                borderColor: filterAttachment ? 'var(--primary)' : 'var(--outline)',
              }}
            >
              <Paperclip className="w-3 h-3" aria-hidden="true" />
              <span>{t('inbox.filter_attachment')}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterDays((d) => (d === 0 ? 7 : d === 7 ? 30 : 0))}
              className="px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors"
              style={{
                backgroundColor: filterDays > 0 ? 'var(--primary-container)' : 'transparent',
                color: filterDays > 0 ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                borderColor: filterDays > 0 ? 'var(--primary)' : 'var(--outline)',
              }}
            >
              {filterDays === 0
                ? t('inbox.filter_date_all')
                : formatMessage(dict, fallback, 'inbox.filter_date_days', { days: filterDays })}
            </button>

            {anyFilterActive && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterAttachment(false);
                  setFilterUnread(false);
                  setFilterStarred(false);
                  setFilterDays(0);
                }}
                className="px-2 py-1 rounded-full text-xs font-medium cursor-pointer underline ml-auto"
                style={{ color: 'var(--primary)' }}
              >
                {t('inbox.clear_filters')}
              </button>
            )}
          </div>

          {/* Bulk action bar when selectedIds > 0 */}
          {selectedIds.size > 0 && (
            <div
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs relative"
              style={{
                backgroundColor: 'var(--primary-container)',
                borderColor: 'var(--primary)',
                color: 'var(--on-primary-container)',
              }}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.size === displayItems.length) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(displayItems.map((i) => i.lead.id)));
                    }
                  }}
                  className="font-semibold underline cursor-pointer"
                >
                  {t('inbox.select_all')}
                </button>
                <span>
                  {formatMessage(dict, fallback, 'inbox.selected_count', {
                    count: selectedIds.size,
                  })}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={t('inbox.mark_read')}
                  onClick={() => void onMarkRead(Array.from(selectedIds), true)}
                  className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                >
                  <MailOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t('inbox.mark_unread')}
                  onClick={() => void onMarkRead(Array.from(selectedIds), false)}
                  className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t('inbox.archive')}
                  onClick={() => {
                    void onMoveEmails(Array.from(selectedIds), 'ARCHIVE');
                    setSelectedIds(new Set());
                  }}
                  className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoveMenuOpen((v) => !v)}
                    className="px-2 py-1 rounded-lg hover:bg-black/10 font-medium cursor-pointer"
                  >
                    {t('inbox.move_to')}
                  </button>
                  {moveMenuOpen && (
                    <div
                      className="absolute right-0 top-8 z-30 w-44 rounded-xl border shadow-lg py-1"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--outline)',
                        color: 'var(--text)',
                      }}
                    >
                      {MAIL_FOLDERS.map((folder) => (
                        <button
                          key={folder}
                          type="button"
                          onClick={() => {
                            void onMoveEmails(Array.from(selectedIds), folder);
                            setSelectedIds(new Set());
                            setMoveMenuOpen(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        >
                          {t(`folder.${folder}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  title={t('inbox.delete')}
                  onClick={() => void requestDelete(Array.from(selectedIds))}
                  className="p-1.5 rounded-lg hover:bg-red-500/20 text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {displayItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3"
                style={{
                  backgroundColor: 'var(--primary-container)',
                  color: 'var(--on-primary-container)',
                }}
              >
                <Inbox className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold mb-1">
                {!hasConnectedAccounts
                  ? t('inbox.empty_no_account_title')
                  : anyFilterActive
                    ? t('inbox.empty_no_match_title')
                    : formatMessage(dict, fallback, 'inbox.empty_clean_title', {
                        folder: t(`folder.${selectedFolder}`),
                      })}
              </h2>
              <p className="text-xs max-w-xs mb-4" style={{ color: 'var(--text-secondary)' }}>
                {!hasConnectedAccounts
                  ? t('inbox.empty_no_account_sub')
                  : anyFilterActive
                    ? t('inbox.empty_no_match_sub')
                    : t('inbox.empty_clean_sub')}
              </p>
              {!hasConnectedAccounts && (
                <button
                  type="button"
                  onClick={onAddAccount}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('sidebar.add_account')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--outline-var)' }}>
              {displayItems.map((item) => {
                const mail = item.lead;
                const isSelected =
                  selectedEmailId === mail.id ||
                  item.messages.some((m) => m.id === selectedEmailId);
                const isChecked = selectedIds.has(mail.id);
                const isUnread = item.unreadCount > 0;
                const accentColor = accountColorMap.get(mail.accountId) ?? '#0F52BA';

                return (
                  <div
                    key={item.key}
                    onClick={() => void handleOpenMessage(mail)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({ x: e.clientX, y: e.clientY, email: mail });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleOpenMessage(mail);
                      }
                    }}
                    className={`group relative flex items-start gap-2.5 cursor-pointer transition-colors ${
                      settings.compactListDensity ? 'px-3 py-2' : 'px-3.5 py-3'
                    } ${
                      isSelected
                        ? ''
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                    }`}
                    style={{
                      backgroundColor: isSelected ? 'var(--primary-container)' : undefined,
                      borderLeft: `3px solid ${
                        isUnread || selectedAccountId === ACCOUNT_ID_ALL
                          ? accentColor
                          : 'transparent'
                      }`,
                    }}
                  >
                    {/* Checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleItemSelection(mail.id);
                      }}
                      aria-label={t('inbox.select_all')}
                      className="mt-0.5 p-0.5 rounded opacity-60 group-hover:opacity-100 cursor-pointer shrink-0"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                      ) : (
                        <Square className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
                      )}
                    </button>

                    {/* Avatar / Brand Logo */}
                    {settings.showSenderAvatars && (
                      <SenderLogoAvatar
                        senderName={mail.senderName}
                        senderEmail={mail.senderEmail}
                        accentColor={accentColor}
                        blockRemoteImages={settings.blockRemoteImages}
                      />
                    )}

                    {/* Main text */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-sm truncate ${
                              isUnread ? 'font-bold' : 'font-medium'
                            }`}
                          >
                            {mail.senderName || mail.senderEmail || '(No sender)'}
                          </span>
                          {item.messages.length > 1 && (
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                              style={{
                                backgroundColor: 'var(--surface-var)',
                                color: 'var(--text-secondary)',
                              }}
                              title={formatMessage(dict, fallback, 'inbox.thread_messages', {
                                count: item.messages.length,
                              })}
                            >
                              {item.messages.length}
                            </span>
                          )}
                          {mail.isEncrypted && (
                            <span
                              className="px-1 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0"
                              title="E2EE"
                            >
                              E2EE
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[11px] shrink-0"
                          style={{ color: isUnread ? 'var(--primary)' : 'var(--text-muted)' }}
                        >
                          {formatShortTime(mail.timestamp, localeCode)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <p
                          className={`text-xs truncate flex-1 ${
                            isUnread ? 'font-semibold' : 'font-normal'
                          }`}
                          style={{ color: isUnread ? 'var(--text)' : 'var(--text-secondary)' }}
                        >
                          {mail.subject || '(No subject)'}
                        </p>
                        {mail.hasAttachments && (
                          <Paperclip
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      {!settings.compactListDensity && (
                        <p
                          className="text-xs truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {mail.bodyPreview}
                        </p>
                      )}

                      {selectedAccountId === ACCOUNT_ID_ALL && mail.accountEmail && (
                        <div className="mt-1 flex items-center">
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold max-w-full truncate border"
                            style={{
                              backgroundColor: `${accentColor}14`,
                              borderColor: `${accentColor}40`,
                              color: accentColor,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: accentColor }}
                            />
                            <span className="truncate">{mail.accountEmail}</span>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Floating hover actions (zero layout shift!) */}
                    <div
                      className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity absolute right-10 top-1/2 -translate-y-1/2 z-10 flex items-center gap-0.5 px-1.5 py-1 rounded-xl border shadow-sm"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--outline-var)',
                      }}
                    >
                      <button
                        type="button"
                        title={mail.isRead ? t('inbox.mark_unread') : t('inbox.mark_read')}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onMarkRead([mail.id], !mail.isRead);
                        }}
                        className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {mail.isRead ? (
                          <Mail className="w-3.5 h-3.5" />
                        ) : (
                          <MailOpen className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {mail.folder !== 'ARCHIVE' && (
                        <button
                          type="button"
                          title={t('inbox.archive')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onMoveEmails([mail.id], 'ARCHIVE');
                          }}
                          className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title={t('inbox.delete')}
                        onClick={(e) => {
                          e.stopPropagation();
                          void requestDelete([mail.id]);
                        }}
                        className="p-1 rounded-lg hover:bg-red-500/15 text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Star button (fixed slot) */}
                    <div className="flex items-center shrink-0 self-center">
                      <button
                        type="button"
                        title={t('detail.star')}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onToggleStar(mail.id);
                        }}
                        className={`p-1 rounded-lg cursor-pointer ${
                          mail.isStarred ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'
                        }`}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            mail.isStarred ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}

              {hasConnectedAccounts && (
                <div className="p-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void onSyncMore()}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? t('inbox.loading_more') : t('inbox.load_more')}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Right pane: Email detail or placeholder */}
      <section
        aria-label={t('detail.view_formatted')}
        className={`flex-1 min-w-0 min-h-0 flex flex-col ${
          selectedEmail ? 'flex' : 'hidden lg:flex'
        }`}
        style={{ backgroundColor: 'var(--bg)' }}
      >
        {selectedEmail ? (
          <EmailDetailPane
            email={selectedEmail}
            threadMessages={selectedThreadMessages}
            accounts={accounts}
            contacts={contacts}
            trustedKeys={trustedKeys}
            settings={settings}
            onSelectThreadMessage={(id) => onSelectEmail(id)}
            onClose={() => onSelectEmail(null)}
            onReply={(mail, replyAll, initialBody) => onReplyEmail(mail, replyAll, initialBody)}
            onForward={(mail) => onForwardEmail(mail)}
            onEditDraft={(mail) => onEditDraft(mail)}
            onToggleStar={onToggleStar}
            onToggleRead={(id, nextRead) => onMarkRead([id], nextRead)}
            onMoveToFolder={(id, folder) => onMoveEmails([id], folder)}
            onDelete={(id) => requestDelete([id])}
            onBlockSender={onBlockSender}
            onRefreshData={onRefreshData}
            onCreatedEventFromInvite={onCreatedEventFromInvite}
            onShowToast={onShowToast}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3"
              style={{
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--outline-var)',
              }}
            >
              <Mail className="w-6 h-6" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold mb-1">{t('inbox.select_mail_prompt')}</h2>
            <p className="text-xs max-w-sm" style={{ color: 'var(--text-secondary)' }}>
              {t('inbox.select_mail_sub')}
            </p>
          </div>
        )}
      </section>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          ref={contextRef}
          role="menu"
          className="fixed z-50 w-52 rounded-xl border shadow-xl py-1 text-xs"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 260),
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline)',
            color: 'var(--text)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onReplyEmail(contextMenu.email, false);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <Reply className="w-3.5 h-3.5" />
            <span>{t('inbox.ctx_reply')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onForwardEmail(contextMenu.email);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <Forward className="w-3.5 h-3.5" />
            <span>{t('inbox.ctx_forward')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onMarkRead([contextMenu.email.id], !contextMenu.email.isRead);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <MailOpen className="w-3.5 h-3.5" />
            <span>
              {contextMenu.email.isRead ? t('inbox.mark_unread') : t('inbox.mark_read')}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onToggleStar(contextMenu.email.id);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <Star className="w-3.5 h-3.5" />
            <span>{t('inbox.ctx_star')}</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--outline-var)' }} />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onMoveEmails([contextMenu.email.id], 'ARCHIVE');
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{t('inbox.archive')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onMoveEmails([contextMenu.email.id], 'SPAM');
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{t('inbox.ctx_spam')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void onBlockSender(contextMenu.email);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-left"
          >
            <UserX className="w-3.5 h-3.5" />
            <span>{t('inbox.ctx_block')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const targetId = contextMenu.email.id;
              setContextMenu(null);
              void requestDelete([targetId]);
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-red-500/10 text-red-600 dark:text-red-400 cursor-pointer text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('inbox.delete')}</span>
          </button>
        </div>
      )}

      {/* Confirm delete dialog */}
      <ModalDialog
        open={confirmDeleteIds !== null}
        onClose={() => setConfirmDeleteIds(null)}
        title={t('detail.delete_confirm_title')}
        closeLabel={t('common.close')}
      >
        <p className="text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
          {t('detail.delete_confirm_body')}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteIds(null)}
            className="px-4 py-2 rounded-xl border text-sm font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={async () => {
              if (!confirmDeleteIds) return;
              const ids = confirmDeleteIds;
              setConfirmDeleteIds(null);
              await onDeleteEmails(ids);
              setSelectedIds(new Set());
            }}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
          >
            {t('common.delete')}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
