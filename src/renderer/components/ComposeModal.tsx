import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Eye,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Lock,
  Minus,
  Paperclip,
  Quote,
  Save,
  Send,
  Sparkles,
  SpellCheck,
  Strikethrough,
  Trash2,
  Underline,
  Wand2,
} from 'lucide-react';
import { MAIL_FONT_FAMILIES } from '../../shared/defaults';
import {
  buildStyledHtmlEmail,
  COMPOSE_COLOR_SWATCHES,
  COMPOSE_FONT_SIZES,
  COMPOSE_HIGHLIGHT_SWATCHES,
  COMPOSE_LINE_HEIGHTS,
  stripFormattingToPlain,
} from '../../shared/htmlCompose';
import { formatMessage } from '../../shared/i18n';
import {
  ACCOUNT_ID_OUTLOOK,
  type AiTone,
  type AppContact,
  type ComposeDraftState,
  type EmailMessage,
  type EmailReviewResult,
  type EncryptionKey,
  type MailAccount,
  type MailFontOption,
  type MailTextAlignment,
  type OutgoingAttachment,
  type SenderAccountOption,
  type UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { sanitizeEmailHtml } from '../utils/sanitizeHtml';
import { ModalDialog } from './ModalDialog';

interface ComposeModalProps {
  open: boolean;
  initialDraft: ComposeDraftState | null;
  accounts: MailAccount[];
  emails: EmailMessage[];
  contacts: AppContact[];
  trustedKeys: EncryptionKey[];
  settings: UserSettings;
  onClose: () => void;
  onSaveDraft: (params: {
    existingDraftId: string | null;
    accountId: string;
    to: string;
    cc: string;
    subject: string;
    body: string;
    isEncrypted: boolean;
  }) => Promise<void>;
  onSendEmail: (params: {
    existingDraftId: string | null;
    accountId: string;
    toList: string[];
    ccList: string[];
    subject: string;
    plainBody: string;
    htmlBody: string | null;
    encryptEnabled: boolean;
    attachments: OutgoingAttachment[];
  }) => void;
  onSaveStyleDefaults: (partial: Partial<UserSettings>) => Promise<void>;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function ComposeModal({
  open,
  initialDraft,
  accounts,
  emails,
  contacts,
  trustedKeys,
  settings,
  onClose,
  onSaveDraft,
  onSendEmail,
  onSaveStyleDefaults,
  onShowToast,
}: ComposeModalProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const senderOptions = useMemo<SenderAccountOption[]>(() => {
    const list: SenderAccountOption[] = [];
    if (settings.isOutlookConnected && settings.outlookEmail) {
      list.push({
        id: ACCOUNT_ID_OUTLOOK,
        email: settings.outlookEmail,
        displayName: settings.outlookDisplayName || settings.outlookEmail,
        providerLabel: 'Microsoft Outlook',
        customSignature: settings.outlookSignature,
      });
    }
    for (const acc of accounts) {
      if (!acc.isEnabled) continue;
      list.push({
        id: acc.id,
        email: acc.email,
        displayName: acc.displayName || acc.email,
        providerLabel: acc.providerName || 'IMAP',
        customSignature: acc.customSignature,
      });
    }
    return list;
  }, [accounts, settings]);

  const [fromAccountId, setFromAccountId] = useState('');
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<OutgoingAttachment[]>([]);
  const [encryptEnabled, setEncryptEnabled] = useState(false);
  const [includeSignature, setIncludeSignature] = useState(true);
  const [signatureKey, setSignatureKey] = useState('global');

  const [isHtmlMode, setIsHtmlMode] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [fontOption, setFontOption] = useState<MailFontOption>('SANS');
  const [fontSizePx, setFontSizePx] = useState(15);
  const [textColorHex, setTextColorHex] = useState('#1E293B');
  const [highlightColorHex, setHighlightColorHex] = useState('transparent');
  const [alignment, setAlignment] = useState<MailTextAlignment>('LEFT');
  const [lineHeight, setLineHeight] = useState('1.55');

  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiTone, setAiTone] = useState<AiTone>('PROFESSIONAL');
  const [aiBusy, setAiBusy] = useState(false);
  const [reviewResult, setReviewResult] = useState<EmailReviewResult | null>(null);

  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [confirmSend, setConfirmSend] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'highlight' | null>(null);
  const [activeAutocomplete, setActiveAutocomplete] = useState<'to' | 'cc' | null>(null);

  const recipientPool = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string; isContact: boolean; isVip: boolean; score: number }
    >();
    const isNoReply = (addr: string) =>
      /^(no-?reply|donotreply|do-not-reply|mailer-daemon|bounce|notifications|newsletter|automated)@/i.test(
        addr
      );

    // 1. Saved contacts (highest priority)
    for (const c of contacts) {
      const clean = c.email.trim();
      if (!clean.includes('@')) continue;
      map.set(clean.toLowerCase(), {
        email: clean,
        name: c.name.trim() || clean.split('@')[0],
        isContact: true,
        isVip: c.isVip,
        score: (c.isVip ? 1000 : 500) + (c.lastContactedAt > 0 ? 100 : 0),
      });
    }

    // 2. Sent & received email history (like Outlook auto-complete!)
    for (const m of emails) {
      if (m.folder === 'SPAM' || m.folder === 'TRASH') continue;

      if (m.folder === 'SENT') {
        const sentAddrs = `${m.recipients},${m.cc}`
          .split(/[,;\n]/)
          .map((s) => s.replace(/^.*<([^>]+)>.*$/, '$1').trim())
          .filter((s) => s.includes('@') && !isNoReply(s));
        for (const addr of sentAddrs) {
          const key = addr.toLowerCase();
          const prev = map.get(key);
          if (prev) {
            prev.score += 40;
          } else {
            map.set(key, {
              email: addr,
              name: addr.split('@')[0],
              isContact: false,
              isVip: false,
              score: 250,
            });
          }
        }
      } else {
        const sender = m.senderEmail.trim();
        if (sender.includes('@') && !isNoReply(sender)) {
          const key = sender.toLowerCase();
          const prev = map.get(key);
          if (prev) {
            if (!prev.name && m.senderName) prev.name = m.senderName.trim();
            prev.score += 10;
          } else {
            map.set(key, {
              email: sender,
              name: m.senderName.trim() || sender.split('@')[0],
              isContact: false,
              isVip: false,
              score: 120,
            });
          }
        }
      }
    }

    return [...map.values()].sort((a, b) => b.score - a.score);
  }, [contacts, emails]);

  const getFilteredSuggestions = (rawInput: string) => {
    const parts = rawInput.split(/[,;]/);
    const currentToken = (parts[parts.length - 1] ?? '').trim().toLowerCase();
    const alreadyAdded = new Set(
      parts
        .slice(0, -1)
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean)
    );
    if (!currentToken) return [];
    return recipientPool
      .filter(
        (r) =>
          !alreadyAdded.has(r.email.toLowerCase()) &&
          (r.email.toLowerCase().includes(currentToken) ||
            r.name.toLowerCase().includes(currentToken))
      )
      .slice(0, 7);
  };

  const applySuggestion = (field: 'to' | 'cc', selectedEmail: string) => {
    const raw = field === 'to' ? to : cc;
    const parts = raw.split(/[,;]/);
    parts[parts.length - 1] = ` ${selectedEmail}`;
    const nextVal = parts
      .map((p) => p.trim())
      .filter(Boolean)
      .join(', ') + ', ';
    if (field === 'to') setTo(nextVal);
    else setCc(nextVal);
    setActiveAutocomplete(null);
  };

  const toSuggestions = useMemo(
    () => (activeAutocomplete === 'to' ? getFilteredSuggestions(to) : []),
    [activeAutocomplete, to, recipientPool]
  );
  const ccSuggestions = useMemo(
    () => (activeAutocomplete === 'cc' ? getFilteredSuggestions(cc) : []),
    [activeAutocomplete, cc, recipientPool]
  );

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);

  // Sync draft ONLY when dialog transitions closed -> open (never wipe typed text on background settings/sync updates!)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const defaultFrom =
      initialDraft?.fromAccountId && senderOptions.some((s) => s.id === initialDraft.fromAccountId)
        ? initialDraft.fromAccountId
        : (senderOptions[0]?.id ?? '');
    const initialSender = senderOptions.find((s) => s.id === defaultFrom) ?? senderOptions[0];
    setFromAccountId(defaultFrom);
    setTo(initialDraft?.to ?? '');
    setCc(initialDraft?.cc ?? '');
    setShowCc(Boolean(initialDraft?.cc));
    setSubject(initialDraft?.subject ?? '');
    setBody(initialDraft?.body ?? '');
    setAttachments(initialDraft?.attachments ?? []);
    setEncryptEnabled(initialDraft?.encryptEnabled ?? settings.encryptByDefault);
    setIncludeSignature(initialDraft?.includeSignature ?? settings.signatureEnabled);
    setSignatureKey(
      initialDraft?.selectedSignatureKey ??
        (initialSender?.customSignature ? 'account' : 'global')
    );
    setIsHtmlMode(initialDraft?.isHtmlMode ?? settings.sendAsHtml);
    setFontOption(initialDraft?.fontOption ?? settings.defaultFont);
    setFontSizePx(initialDraft?.fontSizePx ?? settings.defaultFontSizePx);
    setTextColorHex(initialDraft?.textColorHex ?? settings.defaultTextColorHex);
    setHighlightColorHex(initialDraft?.highlightColorHex ?? settings.defaultHighlightColorHex);
    setAlignment(initialDraft?.alignment ?? 'LEFT');
    setLineHeight(initialDraft?.lineHeight ?? settings.defaultLineHeight);
    setAiTone(settings.defaultAiTone);
    setShowPreview(false);
    setShowAiPanel(false);
    setReviewResult(null);
    setShowColorMenu(null);
  }, [open, initialDraft, senderOptions, settings]);

  const activeSender = senderOptions.find((s) => s.id === fromAccountId) ?? senderOptions[0];

  const resolvedSignature = useMemo(() => {
    if (!includeSignature || signatureKey === 'none') return '';
    if (signatureKey === 'account' && activeSender?.customSignature) {
      return activeSender.customSignature;
    }
    return settings.signatureText;
  }, [includeSignature, signatureKey, activeSender, settings.signatureText]);

  const toList = useMemo(
    () =>
      to
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    [to]
  );

  const ccList = useMemo(
    () =>
      cc
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    [cc]
  );

  const primaryRecipient = toList[0]?.toLowerCase() ?? '';
  const recipientKeyMatch = useMemo(() => {
    if (!primaryRecipient) return null;
    return trustedKeys.find((k) => k.email.toLowerCase() === primaryRecipient) ?? null;
  }, [primaryRecipient, trustedKeys]);

  const previewHtml = useMemo(() => {
    if (!showPreview) return '';
    const rawHtml = buildStyledHtmlEmail({
      rawBody: body,
      signature: resolvedSignature,
      font: fontOption,
      fontSizePx,
      textColorHex,
      highlightColorHex,
      alignment,
      lineHeight,
    });
    return sanitizeEmailHtml(rawHtml, { blockRemoteImages: false }).html;
  }, [
    showPreview,
    body,
    resolvedSignature,
    fontOption,
    fontSizePx,
    textColorHex,
    highlightColorHex,
    alignment,
    lineHeight,
  ]);

  const wrapSelection = (before: string, after: string) => {
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => `${prev}${before}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = body.slice(start, end) || 'text';
    const next = body.slice(0, start) + before + selected + after + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => `${prev}\n${prefix}`);
      return;
    }
    const start = el.selectionStart;
    const lineStart = body.lastIndexOf('\n', start - 1) + 1;
    const next = body.slice(0, lineStart) + prefix + body.slice(lineStart);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
    });
  };

  const handleAiGenerate = async () => {
    if (!aiInstruction.trim()) return;
    setAiBusy(true);
    try {
      const res = await window.tileApi.aiDraftEmail({
        instruction: aiInstruction.trim(),
        recipient: toList[0] ?? '',
        tone: aiTone,
        replyContext: initialDraft?.replyContext ?? null,
      });
      if (res.subject && !subject.trim()) setSubject(res.subject);
      if (res.body) setBody(res.body);
      setShowAiPanel(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiProofread = async () => {
    setAiBusy(true);
    try {
      const res = await window.tileApi.aiReviewEmail(subject, body);
      setReviewResult(res);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAiBusy(false);
    }
  };

  const handlePickAttachments = async () => {
    try {
      const picked = await window.tileApi.pickAttachmentsDialog();
      if (picked.length > 0) {
        setAttachments((prev) => [...prev, ...picked]);
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const executeSend = () => {
    if (!fromAccountId || toList.length === 0) {
      onShowToast('Select sender account and recipient email.', true);
      return;
    }
    const plainCore = stripFormattingToPlain(body);
    const plain =
      resolvedSignature && !encryptEnabled
        ? `${plainCore.trimEnd()}\n\n-- \n${resolvedSignature}`
        : plainCore;
    const html =
      isHtmlMode && !encryptEnabled
        ? buildStyledHtmlEmail({
            rawBody: body,
            signature: resolvedSignature,
            font: fontOption,
            fontSizePx,
            textColorHex,
            highlightColorHex,
            alignment,
            lineHeight,
          })
        : null;

    onSendEmail({
      existingDraftId: initialDraft?.existingDraftId ?? null,
      accountId: fromAccountId,
      toList,
      ccList,
      subject: subject.trim() || '(No subject)',
      plainBody: plain,
      htmlBody: html,
      encryptEnabled,
      attachments,
    });
    onClose();
  };

  const handleSendClick = () => {
    if (!fromAccountId || toList.length === 0) {
      onShowToast('Please specify at least one recipient.', true);
      return;
    }
    if (settings.confirmBeforeSend) {
      setConfirmSend(true);
      return;
    }
    executeSend();
  };

  return (
    <>
      <ModalDialog
        open={open}
        onClose={onClose}
        title={t('compose.title_new')}
        maxWidthClass="w-[min(96vw,900px)]"
        closeLabel={t('common.close')}
      >
        <div className="space-y-3">
          {/* Sender, To, CC, Subject */}
          <div className="grid grid-cols-1 gap-2 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="compose-from" className="w-16 font-semibold shrink-0">
                {t('compose.from')}
              </label>
              <select
                id="compose-from"
                value={fromAccountId}
                onChange={(e) => setFromAccountId(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                {senderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.displayName} &lt;{opt.email}&gt; ({opt.providerLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 relative">
              <label htmlFor="compose-to" className="w-16 font-semibold shrink-0">
                {t('compose.to')}
              </label>
              <div className="relative flex-1">
                <input
                  id="compose-to"
                  type="text"
                  autoComplete="off"
                  value={to}
                  onFocus={() => setActiveAutocomplete('to')}
                  onBlur={() => setTimeout(() => setActiveAutocomplete((a) => (a === 'to' ? null : a)), 150)}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setActiveAutocomplete('to');
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === 'Tab') && toSuggestions.length > 0) {
                      e.preventDefault();
                      applySuggestion('to', toSuggestions[0].email);
                    }
                  }}
                  placeholder={t('compose.to_placeholder')}
                  className="w-full px-3 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
                {toSuggestions.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-full mt-1 z-40 rounded-xl border shadow-xl overflow-hidden max-h-56 overflow-y-auto"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--outline)',
                    }}
                  >
                    {toSuggestions.map((s) => (
                      <button
                        key={s.email}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestion('to', s.email);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="min-w-0">
                          <span className="font-semibold block truncate">{s.name}</span>
                          <span className="text-[11px] block truncate" style={{ color: 'var(--text-secondary)' }}>
                            {s.email}
                          </span>
                        </span>
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-semibold"
                          style={{
                            backgroundColor: s.isContact ? 'var(--primary-container)' : 'var(--surface-var)',
                            color: s.isContact ? 'var(--primary)' : 'var(--text-muted)',
                          }}
                        >
                          {s.isVip ? 'VIP' : s.isContact ? 'Kontakt' : 'Verlauf'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowCc((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer shrink-0"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('compose.cc_toggle')}
              </button>
            </div>

            {showCc && (
              <div className="flex items-center gap-2 relative">
                <label htmlFor="compose-cc" className="w-16 font-semibold shrink-0">
                  {t('compose.cc')}
                </label>
                <div className="relative flex-1">
                  <input
                    id="compose-cc"
                    type="text"
                    autoComplete="off"
                    value={cc}
                    onFocus={() => setActiveAutocomplete('cc')}
                    onBlur={() => setTimeout(() => setActiveAutocomplete((a) => (a === 'cc' ? null : a)), 150)}
                    onChange={(e) => {
                      setCc(e.target.value);
                      setActiveAutocomplete('cc');
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === 'Tab') && ccSuggestions.length > 0) {
                        e.preventDefault();
                        applySuggestion('cc', ccSuggestions[0].email);
                      }
                    }}
                    className="w-full px-3 py-1.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                  {ccSuggestions.length > 0 && (
                    <div
                      className="absolute left-0 right-0 top-full mt-1 z-40 rounded-xl border shadow-xl overflow-hidden max-h-56 overflow-y-auto"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--outline)',
                      }}
                    >
                      {ccSuggestions.map((s) => (
                        <button
                          key={s.email}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySuggestion('cc', s.email);
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="font-semibold block truncate">{s.name}</span>
                            <span className="text-[11px] block truncate" style={{ color: 'var(--text-secondary)' }}>
                              {s.email}
                            </span>
                          </span>
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-semibold"
                            style={{
                              backgroundColor: s.isContact ? 'var(--primary-container)' : 'var(--surface-var)',
                              color: s.isContact ? 'var(--primary)' : 'var(--text-muted)',
                            }}
                          >
                            {s.isVip ? 'VIP' : s.isContact ? 'Kontakt' : 'Verlauf'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label htmlFor="compose-subject" className="w-16 font-semibold shrink-0">
                {t('compose.subject')}
              </label>
              <input
                id="compose-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t('compose.subject_placeholder')}
                className="flex-1 px-3 py-1.5 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          {/* Action / AI Strip */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowAiPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: showAiPanel ? 'var(--primary-container)' : 'transparent',
                  color: showAiPanel ? 'var(--on-primary-container)' : 'var(--text)',
                  borderColor: 'var(--outline)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>{t('compose.ai_write')}</span>
              </button>

              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleAiProofread()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-50"
                style={{ borderColor: 'var(--outline)' }}
              >
                <SpellCheck className="w-3.5 h-3.5" />
                <span>{t('compose.ai_proofread')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsHtmlMode((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {isHtmlMode ? t('compose.html_mode') : t('compose.plain_mode')}
              </button>

              {isHtmlMode && (
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                  style={{
                    backgroundColor: showPreview ? 'var(--primary-container)' : 'transparent',
                    borderColor: 'var(--outline)',
                  }}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t('compose.preview')}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEncryptEnabled((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: encryptEnabled ? '#10B98122' : 'transparent',
                  borderColor: encryptEnabled ? '#10B981' : 'var(--outline)',
                  color: encryptEnabled ? '#059669' : 'var(--text-secondary)',
                }}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{t('compose.encrypt_e2ee')}</span>
              </button>
            </div>
          </div>

          {encryptEnabled && primaryRecipient && (
            <p
              className="text-xs px-3 py-1.5 rounded-xl border"
              style={{
                borderColor: recipientKeyMatch ? '#10B981' : '#F59E0B',
                backgroundColor: recipientKeyMatch ? '#10B98115' : '#F59E0B15',
              }}
            >
              {recipientKeyMatch
                ? formatMessage(dict, fallback, 'compose.key_verified', {
                    email: primaryRecipient,
                  })
                : formatMessage(dict, fallback, 'compose.key_missing', {
                    email: primaryRecipient,
                  })}
            </p>
          )}

          {/* AI Draft Panel */}
          {showAiPanel && (
            <div
              className="p-3 rounded-xl border space-y-2"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--primary)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{t('compose.ai_sheet_title')}</span>
                <select
                  aria-label={t('compose.ai_tone')}
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as AiTone)}
                  className="px-2 py-1 rounded-lg border text-xs"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                >
                  <option value="PROFESSIONAL">Professional</option>
                  <option value="FRIENDLY">Friendly</option>
                  <option value="CONCISE">Concise</option>
                  <option value="FORMAL">Formal</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder={t('compose.ai_instruction')}
                className="w-full px-3 py-2 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={aiBusy || !aiInstruction.trim()}
                  onClick={() => void handleAiGenerate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{aiBusy ? t('common.loading') : t('compose.ai_generate')}</span>
                </button>
              </div>
            </div>
          )}

          {/* AI Proofread Review Card */}
          {reviewResult && (
            <div
              className="p-3 rounded-xl border space-y-2 text-xs"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold">{t('compose.ai_review_title')}</span>
                <span className="px-2 py-0.5 rounded-full font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                  {formatMessage(dict, fallback, 'compose.ai_clarity_score', {
                    score: reviewResult.clarityScore,
                  })}
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>{reviewResult.toneAssessment}</p>
              {reviewResult.issues.slice(0, 4).map((iss, idx) => (
                <div key={idx} className="p-2 rounded-lg bg-black/5 dark:bg-white/5">
                  <span className="line-through text-red-500">{iss.original}</span> →{' '}
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {iss.correction}
                  </span>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({iss.explanation})</span>
                </div>
              ))}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewResult(null)}
                  className="px-2.5 py-1 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {t('common.close')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (reviewResult.correctedSubject) setSubject(reviewResult.correctedSubject);
                    if (reviewResult.correctedBody) setBody(reviewResult.correctedBody);
                    setReviewResult(null);
                  }}
                  className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  {t('compose.ai_apply_review')}
                </button>
              </div>
            </div>
          )}

          {/* Rich Formatting Toolbar */}
          {isHtmlMode && !showPreview && (
            <div
              className="p-2 rounded-xl border flex items-center gap-1 flex-wrap relative"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <button
                type="button"
                title="Bold"
                onClick={() => wrapSelection('<b>', '</b>')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Italic"
                onClick={() => wrapSelection('<i>', '</i>')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Underline"
                onClick={() => wrapSelection('<u>', '</u>')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Strikethrough"
                onClick={() => wrapSelection('<s>', '</s>')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Bullet List"
                onClick={() => insertLinePrefix('- ')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Ordered List"
                onClick={() => insertLinePrefix('1. ')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Quote"
                onClick={() => insertLinePrefix('> ')}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Divider"
                onClick={() => setBody((b) => `${b.trimEnd()}\n---\n`)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title={t('compose.insert_link')}
                onClick={() => setShowLinkInput((v) => !v)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>

              <span className="mx-1 h-4 w-px" style={{ backgroundColor: 'var(--outline)' }} />

              <select
                value={fontOption}
                onChange={(e) => setFontOption(e.target.value as MailFontOption)}
                className="px-2 py-1 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                {Object.entries(MAIL_FONT_FAMILIES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>

              <select
                value={fontSizePx}
                onChange={(e) => setFontSizePx(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                {COMPOSE_FONT_SIZES.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}px
                  </option>
                ))}
              </select>

              <select
                value={lineHeight}
                onChange={(e) => setLineHeight(e.target.value)}
                className="px-2 py-1 rounded-lg border text-xs"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                {COMPOSE_LINE_HEIGHTS.map((lh) => (
                  <option key={lh.value} value={lh.value}>
                    {t(lh.labelKey)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowColorMenu((m) => (m === 'text' ? null : 'text'))}
                className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer text-[11px] font-bold"
                style={{
                  borderColor: 'var(--outline)',
                  color: textColorHex,
                }}
                title="Text color"
              >
                A
              </button>

              <button
                type="button"
                onClick={() => setShowColorMenu((m) => (m === 'highlight' ? null : 'highlight'))}
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{
                  borderColor: 'var(--outline)',
                  backgroundColor:
                    highlightColorHex === 'transparent' ? undefined : highlightColorHex,
                }}
                title="Highlight"
              >
                <Highlighter className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setAlignment('LEFT')}
                className={`p-1 rounded-lg cursor-pointer ${alignment === 'LEFT' ? 'bg-black/10 dark:bg-white/15' : ''}`}
              >
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAlignment('CENTER')}
                className={`p-1 rounded-lg cursor-pointer ${alignment === 'CENTER' ? 'bg-black/10 dark:bg-white/15' : ''}`}
              >
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAlignment('RIGHT')}
                className={`p-1 rounded-lg cursor-pointer ${alignment === 'RIGHT' ? 'bg-black/10 dark:bg-white/15' : ''}`}
              >
                <AlignRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  void onSaveStyleDefaults({
                    sendAsHtml: isHtmlMode,
                    defaultFont: fontOption,
                    defaultFontSizePx: fontSizePx,
                    defaultTextColorHex: textColorHex,
                    defaultHighlightColorHex: highlightColorHex,
                    defaultLineHeight: lineHeight,
                  })
                }
                className="ml-auto px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('compose.save_style')}
              </button>

              {showColorMenu === 'text' && (
                <div
                  className="absolute left-4 top-10 z-30 p-2 rounded-xl border shadow-lg flex items-center gap-1.5"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline)',
                  }}
                >
                  {COMPOSE_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={t(sw.nameKey)}
                      onClick={() => {
                        setTextColorHex(sw.hex);
                        setShowColorMenu(null);
                      }}
                      className="w-5 h-5 rounded-full border cursor-pointer"
                      style={{ backgroundColor: sw.hex, borderColor: 'var(--outline)' }}
                    />
                  ))}
                </div>
              )}

              {showColorMenu === 'highlight' && (
                <div
                  className="absolute left-12 top-10 z-30 p-2 rounded-xl border shadow-lg flex items-center gap-1.5"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline)',
                  }}
                >
                  {COMPOSE_HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={t(sw.nameKey)}
                      onClick={() => {
                        setHighlightColorHex(sw.hex);
                        setShowColorMenu(null);
                      }}
                      className="w-5 h-5 rounded-full border cursor-pointer"
                      style={{
                        backgroundColor: sw.hex === 'transparent' ? '#ffffff' : sw.hex,
                        borderColor: 'var(--outline)',
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Insert link strip */}
          {showLinkInput && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="text"
                placeholder={t('compose.link_text')}
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                className="flex-1 px-2.5 py-1 rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
              <input
                type="url"
                placeholder={t('compose.link_url')}
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                className="flex-1 px-2.5 py-1 rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (linkUrl.trim()) {
                    const label = linkText.trim() || linkUrl.trim();
                    setBody((b) => `${b}[${label}](${linkUrl.trim()})`);
                  }
                  setShowLinkInput(false);
                  setLinkText('');
                  setLinkUrl('https://');
                }}
                className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                {t('common.add')}
              </button>
            </div>
          )}

          {/* Editor or HTML Preview */}
          {showPreview ? (
            <div
              className="min-h-[240px] max-h-[340px] overflow-y-auto p-4 rounded-xl border bg-white text-slate-900"
              style={{ borderColor: 'var(--outline)' }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          ) : (
            <div
              className="rounded-xl border overflow-hidden"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
              }}
            >
              <textarea
                ref={bodyRef}
                rows={resolvedSignature && !encryptEnabled ? 9 : 11}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full p-3.5 bg-transparent outline-none resize-y block"
                style={{
                  color: 'var(--text)',
                  fontFamily: isHtmlMode ? MAIL_FONT_FAMILIES[fontOption].cssFamily : undefined,
                  fontSize: isHtmlMode ? `${fontSizePx}px` : '14px',
                  lineHeight: isHtmlMode ? lineHeight : '1.55',
                  textAlign: isHtmlMode
                    ? (alignment.toLowerCase() as 'left' | 'center' | 'right')
                    : 'left',
                }}
              />
              {resolvedSignature && !encryptEnabled && (
                <div
                  className="px-3.5 py-2.5 border-t whitespace-pre-wrap select-none"
                  style={{
                    borderColor: 'var(--outline-var)',
                    color: 'var(--text-secondary)',
                    fontFamily: isHtmlMode ? MAIL_FONT_FAMILIES[fontOption].cssFamily : undefined,
                    fontSize: isHtmlMode ? `${Math.max(12, fontSizePx - 1)}px` : '13px',
                    lineHeight: isHtmlMode ? lineHeight : '1.45',
                    textAlign: isHtmlMode
                      ? (alignment.toLowerCase() as 'left' | 'center' | 'right')
                      : 'left',
                  }}
                >
                  <span className="block text-[10px] uppercase tracking-wider opacity-60 mb-1">
                    -- Signatur
                  </span>
                  {resolvedSignature}
                </div>
              )}
            </div>
          )}

          {/* Attachments chips */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att, idx) => (
                <span
                  key={`${att.fileName}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                  }}
                >
                  <Paperclip className="w-3 h-3" />
                  <span>{att.fileName}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Bottom bar: Signature, Attach, Save Draft, Send */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t flex-wrap" style={{ borderColor: 'var(--outline-var)' }}>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <button
                type="button"
                onClick={() => void handlePickAttachments()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--outline)' }}
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>{t('compose.attach')}</span>
              </button>

              <select
                value={includeSignature ? signatureKey : 'none'}
                onChange={(e) => {
                  if (e.target.value === 'none') {
                    setIncludeSignature(false);
                    setSignatureKey('none');
                  } else {
                    setIncludeSignature(true);
                    setSignatureKey(e.target.value);
                  }
                }}
                aria-label={t('compose.include_signature')}
                className="px-2.5 py-1.5 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                <option value="none">{t('compose.signature_none')}</option>
                <option value="global">{t('compose.signature_default')}</option>
                {activeSender?.customSignature && (
                  <option value="account">{activeSender.displayName}</option>
                )}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onSaveDraft({
                    existingDraftId: initialDraft?.existingDraftId ?? null,
                    accountId: fromAccountId,
                    to,
                    cc,
                    subject,
                    body,
                    isEncrypted: encryptEnabled,
                  });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ borderColor: 'var(--outline)' }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('compose.save_draft')}</span>
              </button>

              <button
                type="button"
                onClick={handleSendClick}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer hover:opacity-90"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('compose.send')}</span>
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Send confirmation modal when confirmBeforeSend is true */}
      <ModalDialog
        open={confirmSend}
        onClose={() => setConfirmSend(false)}
        title={t('compose.send_confirm_title')}
        closeLabel={t('common.close')}
      >
        <p className="text-sm mb-5" style={{ color: 'var(--text-secondary)' }}>
          {formatMessage(dict, fallback, 'compose.send_confirm_body', {
            to: toList.join(', '),
            subject: subject || '(No subject)',
          })}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmSend(false)}
            className="px-4 py-2 rounded-xl border text-sm font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setConfirmSend(false);
              executeSend();
            }}
            className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            {t('compose.send')}
          </button>
        </div>
      </ModalDialog>
    </>
  );
}
