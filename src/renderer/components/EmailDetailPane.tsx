import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Download,
  Edit3,
  Forward,
  ImageOff,
  ListTodo,
  Lock,
  LockOpen,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  ReplyAll,
  Sparkles,
  Star,
  SunMoon,
  Trash2,
  UserPlus,
  UserX,
  FolderInput,
  BellOff,
} from 'lucide-react';
import { ACCOUNT_ACCENT_COLORS, READER_SCALE_PERCENT } from '../../shared/defaults';
import { formatMessage } from '../../shared/i18n';
import { extractInviteFromAttachments, parseIcsText } from '../../shared/icsParser';
import {
  ACCOUNT_ID_OUTLOOK,
  MAIL_FOLDERS,
  type AppBootstrapData,
  type AppContact,
  type CalendarEvent,
  type EmailAttachment,
  type EmailMessage,
  type EncryptionKey,
  type MailAccount,
  type MailFolder,
  type UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { sanitizeEmailHtml } from '../utils/sanitizeHtml';
import { ModalDialog } from './ModalDialog';

interface EmailDetailPaneProps {
  email: EmailMessage;
  threadMessages: EmailMessage[];
  accounts: MailAccount[];
  contacts: AppContact[];
  trustedKeys: EncryptionKey[];
  settings: UserSettings;
  onSelectThreadMessage: (id: string) => void;
  onClose: () => void;
  onReply: (email: EmailMessage, replyAll?: boolean, initialBody?: string) => void;
  onForward: (email: EmailMessage) => void;
  onEditDraft: (email: EmailMessage) => void;
  onToggleStar: (id: string) => Promise<void>;
  onToggleRead: (id: string, isRead: boolean) => Promise<void>;
  onMoveToFolder: (id: string, folder: MailFolder) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onBlockSender: (email: EmailMessage) => Promise<void>;
  onRefreshData: (data: AppBootstrapData) => void;
  onCreatedEventFromInvite: (events: CalendarEvent[]) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EmailDetailPane({
  email,
  threadMessages,
  accounts,
  contacts,
  trustedKeys,
  settings,
  onSelectThreadMessage,
  onClose,
  onReply,
  onForward,
  onEditDraft,
  onToggleStar,
  onToggleRead,
  onMoveToFolder,
  onDelete,
  onBlockSender,
  onRefreshData,
  onCreatedEventFromInvite,
  onShowToast,
}: EmailDetailPaneProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [allowRemoteImages, setAllowRemoteImages] = useState(false);
  const [preferPlainText, setPreferPlainText] = useState(false);
  const [darkCanvas, setDarkCanvas] = useState(false);
  const [decryptedBody, setDecryptedBody] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [aiLoading, setAiLoading] = useState<'summary' | 'replies' | 'tasks' | null>(null);
  const [moveDropdown, setMoveDropdown] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [loadedAttachments, setLoadedAttachments] = useState<EmailAttachment[] | null>(null);

  // Reset per-email transient UI states when switching email
  useEffect(() => {
    setAllowRemoteImages(false);
    setPreferPlainText(false);
    setDecryptedBody(null);
    setMoveDropdown(false);
    setLoadedAttachments(null);

    if (
      email.isEncrypted &&
      settings.autoDecryptIncoming &&
      email.bodyText.includes('TiLe-E2EE-1.0')
    ) {
      setDecrypting(true);
      window.tileApi
        .decryptEmail(email.id)
        .then((plain) => setDecryptedBody(plain))
        .catch(() => {
          // Leave encrypted banner visible so user can retry manually
        })
        .finally(() => setDecrypting(false));
    }
  }, [email.id, email.isEncrypted, email.bodyText, settings.autoDecryptIncoming]);

  // Lazily fetch Outlook attachments if needed
  useEffect(() => {
    if (
      email.accountId === ACCOUNT_ID_OUTLOOK &&
      email.hasAttachments &&
      email.attachments.length === 0
    ) {
      window.tileApi
        .fetchOutlookAttachments(email.id)
        .then((atts) => setLoadedAttachments(atts))
        .catch(() => {});
    }
  }, [email.id, email.accountId, email.hasAttachments, email.attachments.length]);

  const attachments = loadedAttachments ?? email.attachments;

  const isContactSaved = useMemo(() => {
    const clean = email.senderEmail.trim().toLowerCase();
    return Boolean(clean && contacts.some((c) => c.email.trim().toLowerCase() === clean));
  }, [contacts, email.senderEmail]);

  const senderKeyVerified = useMemo(() => {
    const clean = email.senderEmail.trim().toLowerCase();
    return Boolean(clean && trustedKeys.some((k) => k.email.trim().toLowerCase() === clean));
  }, [trustedKeys, email.senderEmail]);

  const effectivePlainBody = decryptedBody ?? email.bodyText;

  const sanitized = useMemo(() => {
    if (!email.bodyHtml || preferPlainText || decryptedBody !== null) return null;
    return sanitizeEmailHtml(email.bodyHtml, {
      blockRemoteImages: settings.blockRemoteImages && !allowRemoteImages,
    });
  }, [email.bodyHtml, preferPlainText, decryptedBody, settings.blockRemoteImages, allowRemoteImages]);

  const calendarInvite = useMemo(() => {
    const fromAtt = extractInviteFromAttachments(attachments);
    if (fromAtt) return fromAtt;
    if (email.bodyText.includes('BEGIN:VEVENT')) {
      return parseIcsText(email.bodyText);
    }
    return null;
  }, [attachments, email.bodyText]);

  const accentColor = useMemo(() => {
    if (email.accountId === ACCOUNT_ID_OUTLOOK) {
      return ACCOUNT_ACCENT_COLORS[
        settings.outlookAccentColorIndex % ACCOUNT_ACCENT_COLORS.length
      ];
    }
    const acc = accounts.find((a) => a.id === email.accountId);
    const idx = acc?.accentColorIndex ?? 0;
    return ACCOUNT_ACCENT_COLORS[idx % ACCOUNT_ACCENT_COLORS.length];
  }, [accounts, email.accountId, settings.outlookAccentColorIndex]);

  const scalePercent = READER_SCALE_PERCENT[settings.readerTextScale] ?? 100;
  const formattedDate = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date(email.timestamp));

  const hasMultipleRecipients =
    email.recipients.includes(',') || Boolean(email.cc && email.cc.trim().length > 0);

  const handleDecrypt = async () => {
    setDecrypting(true);
    try {
      const plain = await window.tileApi.decryptEmail(email.id);
      setDecryptedBody(plain);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setDecrypting(false);
    }
  };

  const handleSummarize = async () => {
    setAiLoading('summary');
    try {
      const res = await window.tileApi.aiSummarizeEmail(email.id, decryptedBody ?? undefined);
      onRefreshData(res.data);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAiLoading(null);
    }
  };

  const handleSmartReplies = async () => {
    setAiLoading('replies');
    try {
      const res = await window.tileApi.aiSmartReplies(email.id);
      onRefreshData(res.data);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAiLoading(null);
    }
  };

  const handleExtractTasks = async () => {
    setAiLoading('tasks');
    try {
      const res = await window.tileApi.aiExtractTasks(email.id);
      onRefreshData(res.data);
      onShowToast(`${res.tasks.length} Task(s) added`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAiLoading(null);
    }
  };

  const handleCreateManualTask = async () => {
    try {
      const next = await window.tileApi.upsertTask({
        title: email.subject || 'Follow up email',
        description: `From: ${email.senderName} <${email.senderEmail}>\n\n${email.bodyPreview}`,
        dueDate: null,
        priority: 'MEDIUM',
        isCompleted: false,
        linkedEmailId: email.id,
        accountId: email.accountId,
        createdAt: Date.now(),
        isAiExtracted: false,
        isMyDay: true,
        isImportant: false,
        listName: 'Inbox',
        subtasks: [],
        reminderAt: null,
        recurrence: 'NONE',
        linkedEventId: null,
      });
      onRefreshData(next);
      onShowToast('Task created');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleSaveContact = async () => {
    if (!email.senderEmail) return;
    try {
      const next = await window.tileApi.upsertContact({
        name: email.senderName || email.senderEmail.split('@')[0] || 'Contact',
        email: email.senderEmail,
        phone: '',
        company: '',
        notes: '',
        isVip: false,
        avatarColorIndex: Math.abs(email.senderEmail.charCodeAt(0)) % 6,
        createdAt: Date.now(),
        lastContactedAt: email.timestamp,
      });
      onRefreshData(next);
      onShowToast(t('detail.contact_saved'));
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleAddInviteToCalendar = async (rsvpStatus: string) => {
    if (!calendarInvite) return;
    try {
      const next = await window.tileApi.upsertCalendarEvent(
        {
          remoteId: calendarInvite.uid || null,
          accountId: email.accountId,
          accountEmail: email.accountEmail,
          title: calendarInvite.title || email.subject || 'Meeting',
          description: calendarInvite.description || email.bodyPreview,
          location: calendarInvite.location || '',
          startMillis: calendarInvite.startMillis || Date.now() + 3600_000,
          endMillis: calendarInvite.endMillis || Date.now() + 7200_000,
          isAllDay: calendarInvite.isAllDay,
          organizer:
            calendarInvite.organizerEmail || calendarInvite.organizerName || email.senderEmail,
          attendeesCsv: email.senderEmail,
          rsvpStatus,
          recurrence: 'NONE',
          reminderMinutes: 15,
          colorIndex: 1,
          linkedEmailId: email.id,
          linkedTaskId: null,
          source: 'ICS_EMAIL',
        },
        false
      );
      onRefreshData(next);
      onCreatedEventFromInvite(next.calendarEvents);
      onShowToast(t('detail.add_to_calendar'));
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleUnsubscribe = () => {
    if (!email.listUnsubscribe) return;
    const httpMatch = email.listUnsubscribe.match(/<(https?:\/\/[^>]+)>/i);
    if (httpMatch?.[1]) {
      void window.tileApi.openExternal(httpMatch[1]);
      return;
    }
    const mailtoMatch = email.listUnsubscribe.match(/<mailto:([^?>]+)(?:\?subject=([^>]+))?>/i);
    if (mailtoMatch?.[1]) {
      onReply(
        {
          ...email,
          senderEmail: mailtoMatch[1],
          senderName: mailtoMatch[1],
          subject: mailtoMatch[2] ? decodeURIComponent(mailtoMatch[2]) : 'Unsubscribe',
        },
        false,
        'Please unsubscribe me from this mailing list.'
      );
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0 overflow-hidden">
      {/* Detail Action Bar */}
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 flex-wrap"
        style={{
          borderColor: 'var(--outline-var)',
          backgroundColor: 'var(--surface)',
        }}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            title={t('common.back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          {email.folder === 'DRAFTS' ? (
            <button
              type="button"
              onClick={() => onEditDraft(email)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('detail.edit_draft')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onReply(email, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                <Reply className="w-3.5 h-3.5" />
                <span>{t('detail.reply')}</span>
              </button>

              {hasMultipleRecipients && (
                <button
                  type="button"
                  onClick={() => onReply(email, true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <ReplyAll className="w-3.5 h-3.5" />
                  <span>All</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onForward(email)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--outline)' }}
              >
                <Forward className="w-3.5 h-3.5" />
                <span>{t('detail.forward')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void onToggleStar(email.id)}
            title={t('detail.star')}
            className="p-1.5 rounded-xl border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Star
              className={`w-4 h-4 ${email.isStarred ? 'fill-amber-400 text-amber-400' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={() => void onToggleRead(email.id, !email.isRead)}
            title={t('detail.toggle_read')}
            className="p-1.5 rounded-xl border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            {email.isRead ? <Mail className="w-4 h-4" /> : <MailOpen className="w-4 h-4" />}
          </button>

          {/* Move dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoveDropdown((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--outline)' }}
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('detail.move')}</span>
            </button>
            {moveDropdown && (
              <div
                className="absolute left-0 top-9 z-30 w-44 rounded-xl border shadow-lg py-1"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                }}
              >
                {MAIL_FOLDERS.map((folder) => (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => {
                      setMoveDropdown(false);
                      void onMoveToFolder(email.id, folder);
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
            onClick={() => void onDelete(email.id)}
            title={t('inbox.delete')}
            className="p-1.5 rounded-xl border text-red-600 dark:text-red-400 cursor-pointer hover:bg-red-500/10"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Right secondary utilities */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCreateManualTask()}
            title={t('detail.create_task')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <ListTodo className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t('detail.create_task')}</span>
          </button>

          {email.listUnsubscribe && (
            <button
              type="button"
              onClick={handleUnsubscribe}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
              style={{ borderColor: 'var(--outline)' }}
            >
              <BellOff className="w-3.5 h-3.5" />
              <span>{t('detail.unsubscribe')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmBlock(true)}
            title={t('detail.block_sender')}
            className="p-1.5 rounded-xl border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <UserX className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto min-h-0 p-5 space-y-4">
        {/* Conversation thread selector */}
        {threadMessages.length > 1 && (
          <div
            className="p-2.5 rounded-xl border flex items-center gap-2 overflow-x-auto"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline-var)',
            }}
          >
            <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
              {formatMessage(dict, fallback, 'inbox.thread_messages', {
                count: threadMessages.length,
              })}
              :
            </span>
            {threadMessages.map((msg, idx) => {
              const active = msg.id === email.id;
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onSelectThreadMessage(msg.id)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 border cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                    color: active ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                    borderColor: active ? 'var(--primary)' : 'var(--outline)',
                  }}
                >
                  #{idx + 1} · {msg.senderName || msg.senderEmail}
                </button>
              );
            })}
          </div>
        )}

        {/* Subject + Sender Header Card */}
        <div
          className="p-4 rounded-2xl border space-y-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <h1 className="text-lg font-bold leading-snug">{email.subject || '(No subject)'}</h1>

          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                {(email.senderName || email.senderEmail || '?').trim().charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 text-xs space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold">{email.senderName || email.senderEmail}</span>
                  {email.senderName && email.senderEmail && (
                    <span style={{ color: 'var(--text-muted)' }}>&lt;{email.senderEmail}&gt;</span>
                  )}
                  {senderKeyVerified && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      <Lock className="w-3 h-3" /> E2EE Key
                    </span>
                  )}
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  <span className="font-medium">{t('detail.to')}:</span> {email.recipients || email.accountEmail}
                </p>
                {email.cc && (
                  <p style={{ color: 'var(--text-secondary)' }}>
                    <span className="font-medium">{t('detail.cc')}:</span> {email.cc}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {formattedDate}
              </span>
              {email.senderEmail && (
                <button
                  type="button"
                  disabled={isContactSaved}
                  onClick={() => void handleSaveContact()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer disabled:opacity-60"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {isContactSaved ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      <span>{t('detail.contact_saved')}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3 h-3" />
                      <span>{t('detail.save_contact')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* E2EE Banner */}
        {email.isEncrypted && (
          <div
            className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: decryptedBody ? '#10B981' : 'var(--primary)',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              {decryptedBody ? (
                <LockOpen className="w-4 h-4 text-emerald-500" />
              ) : (
                <Lock className="w-4 h-4" style={{ color: 'var(--primary)' }} />
              )}
              <span>{t('detail.encrypted_badge')}</span>
            </div>
            {!decryptedBody && (
              <button
                type="button"
                disabled={decrypting}
                onClick={() => void handleDecrypt()}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                {decrypting ? t('common.loading') : t('detail.decrypt_btn')}
              </button>
            )}
          </div>
        )}

        {/* AI Assistant Box */}
        <div
          className="p-4 rounded-2xl border space-y-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--primary)' }}>
              <Sparkles className="w-4 h-4" />
              <span>{t('detail.ai_summary_title')}</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={aiLoading !== null}
                onClick={() => void handleSummarize()}
                className="px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                style={{ borderColor: 'var(--outline)' }}
              >
                {aiLoading === 'summary' ? t('common.loading') : t('detail.ai_summarize_btn')}
              </button>
              <button
                type="button"
                disabled={aiLoading !== null}
                onClick={() => void handleSmartReplies()}
                className="px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                style={{ borderColor: 'var(--outline)' }}
              >
                {aiLoading === 'replies' ? t('common.loading') : t('detail.ai_replies_title')}
              </button>
              <button
                type="button"
                disabled={aiLoading !== null}
                onClick={() => void handleExtractTasks()}
                className="px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                style={{ borderColor: 'var(--outline)' }}
              >
                {aiLoading === 'tasks' ? t('common.loading') : t('detail.ai_extract_tasks')}
              </button>
            </div>
          </div>

          {email.aiSummary ? (
            <p className="text-xs whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text)' }}>
              {email.aiSummary}
            </p>
          ) : (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('detail.ai_summary_hint')}
            </p>
          )}

          {email.aiReplySuggestions && email.aiReplySuggestions.replies.length > 0 && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--outline-var)' }}>
              <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {t('detail.ai_replies_title')}
              </p>
              <div className="flex flex-wrap gap-2">
                {email.aiReplySuggestions.replies.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onReply(email, false, opt.body)}
                    className="px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--primary-container)',
                      color: 'var(--on-primary-container)',
                      borderColor: 'var(--primary)',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Calendar Invite Banner */}
        {calendarInvite && (
          <div
            className="p-4 rounded-2xl border space-y-2.5"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: '#0D9488',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-teal-600 dark:text-teal-400">
              <CalendarPlus className="w-4 h-4" />
              <span>{t('detail.calendar_invite_title')}</span>
            </div>
            <p className="text-sm font-semibold">{calendarInvite.title}</p>
            {calendarInvite.location && (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {calendarInvite.location}
              </p>
            )}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <button
                type="button"
                onClick={() => void handleAddInviteToCalendar('ACCEPTED')}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white cursor-pointer"
              >
                {t('detail.rsvp_accept')}
              </button>
              <button
                type="button"
                onClick={() => void handleAddInviteToCalendar('TENTATIVE')}
                className="px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('detail.rsvp_maybe')}
              </button>
              <button
                type="button"
                onClick={() => void handleAddInviteToCalendar('DECLINED')}
                className="px-3 py-1 rounded-lg text-xs font-semibold border text-red-600 dark:text-red-400 cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('detail.rsvp_decline')}
              </button>
            </div>
          </div>
        )}

        {/* HTML / Reader Controls */}
        {email.bodyHtml && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {sanitized && sanitized.blockedRemoteImagesCount > 0 ? (
              <div
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                }}
              >
                <ImageOff className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {t('detail.remote_images_blocked')} ({sanitized.blockedRemoteImagesCount})
                </span>
                <button
                  type="button"
                  onClick={() => setAllowRemoteImages(true)}
                  className="font-semibold underline cursor-pointer"
                  style={{ color: 'var(--primary)' }}
                >
                  {t('detail.load_remote_images')}
                </button>
              </div>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-1.5">
              {!preferPlainText && (
                <button
                  type="button"
                  onClick={() => setDarkCanvas((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <SunMoon className="w-3.5 h-3.5" />
                  <span>{t('detail.dark_reader_toggle')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreferPlainText((v) => !v)}
                className="px-2.5 py-1 rounded-lg border text-xs cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {preferPlainText ? t('detail.view_formatted') : t('detail.view_plain')}
              </button>
            </div>
          </div>
        )}

        {/* Body Content */}
        <div
          className={`p-5 rounded-2xl border overflow-x-auto ${
            sanitized && !preferPlainText
              ? darkCanvas
                ? 'bg-slate-900 text-slate-100'
                : 'bg-white text-slate-900'
              : ''
          }`}
          style={{
            borderColor: 'var(--outline-var)',
            backgroundColor: !sanitized || preferPlainText ? 'var(--surface)' : undefined,
            fontSize: `${scalePercent}%`,
          }}
        >
          {sanitized && !preferPlainText ? (
            <div
              className="email-html-content text-sm leading-relaxed"
              dangerouslySetInnerHTML={{ __html: sanitized.html }}
            />
          ) : (
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed break-words">
              {effectivePlainBody || email.bodyPreview}
            </pre>
          )}
        </div>

        {/* Attachments */}
        {attachments.length > 0 && (
          <div
            className="p-4 rounded-2xl border space-y-2.5"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline-var)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Paperclip className="w-3.5 h-3.5" />
              <span>
                {formatMessage(dict, fallback, 'detail.attachments', {
                  count: attachments.length,
                })}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <button
                  key={att.id}
                  type="button"
                  onClick={async () => {
                    try {
                      const saved = await window.tileApi.saveAttachmentDialog(att);
                      if (saved) onShowToast(`${att.fileName} saved`);
                    } catch (err) {
                      onShowToast(err instanceof Error ? err.message : String(err), true);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <Download className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} />
                  <span className="font-medium max-w-[200px] truncate">{att.fileName}</span>
                  <span style={{ color: 'var(--text-muted)' }}>({formatBytes(att.sizeBytes)})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Block Sender Confirmation Dialog */}
      <ModalDialog
        open={confirmBlock}
        onClose={() => setConfirmBlock(false)}
        title={t('detail.block_confirm_title')}
        closeLabel={t('common.close')}
      >
        <p className="text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
          {formatMessage(dict, fallback, 'detail.block_confirm_body', {
            email: email.senderEmail,
          })}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmBlock(false)}
            className="px-4 py-2 rounded-xl border text-sm font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={async () => {
              setConfirmBlock(false);
              await onBlockSender(email);
            }}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
          >
            {t('detail.block_sender')}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
