import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Crown,
  Inbox,
  LayoutDashboard,
  Mail,
  Moon,
  PenSquare,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react';
import type { EmailMessage, MailFolder, TileTab } from '../../shared/types';
import { useI18n } from '../state/i18nContext';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  icon: typeof Inbox;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  emails: EmailMessage[];
  onClose: () => void;
  onSelectTab: (tab: TileTab) => void;
  onSelectFolder: (folder: MailFolder) => void;
  onOpenEmail: (emailId: string) => void;
  onComposeNew: () => void;
  onSyncNow: () => void;
  onCycleTheme: () => void;
  onAddAccount: () => void;
  onOpenAccountSubscription: () => void;
}

export function CommandPalette({
  open,
  emails,
  onClose,
  onSelectTab,
  onSelectFolder,
  onOpenEmail,
  onComposeNew,
  onSyncNow,
  onCycleTheme,
  onAddAccount,
  onOpenAccountSubscription,
}: CommandPaletteProps) {
  const { t, language } = useI18n();
  const isDe = language === 'de';
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const actions: CommandItem[] = [
      {
        id: 'act-compose',
        group: isDe ? 'Aktionen' : 'Actions',
        label: t('header.compose'),
        subtitle: 'Ctrl/Cmd+N',
        icon: PenSquare,
        run: onComposeNew,
      },
      {
        id: 'act-sync',
        group: isDe ? 'Aktionen' : 'Actions',
        label: t('header.sync'),
        subtitle: 'Ctrl/Cmd+R',
        icon: RefreshCw,
        run: onSyncNow,
      },
      {
        id: 'act-add-account',
        group: isDe ? 'Aktionen' : 'Actions',
        label: t('sidebar.add_account'),
        icon: PlusCircle,
        run: onAddAccount,
      },
      {
        id: 'act-account',
        group: isDe ? 'Aktionen' : 'Actions',
        label: isDe ? 'TiLe-Konto, Abo & Gutschein' : 'TiLe Account, Plan & Coupon',
        icon: Crown,
        run: onOpenAccountSubscription,
      },
      {
        id: 'act-theme',
        group: isDe ? 'Aktionen' : 'Actions',
        label: isDe ? 'Design wechseln (Hell / Dunkel / System)' : 'Switch Theme (Light / Dark / System)',
        icon: Moon,
        run: onCycleTheme,
      },
      {
        id: 'nav-inbox',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.inbox'),
        icon: Inbox,
        run: () => onSelectTab('INBOX'),
      },
      {
        id: 'nav-dashboard',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.dashboard'),
        icon: LayoutDashboard,
        run: () => onSelectTab('DASHBOARD'),
      },
      {
        id: 'nav-calendar',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.calendar'),
        icon: Calendar,
        run: () => onSelectTab('CALENDAR'),
      },
      {
        id: 'nav-tasks',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.tasks'),
        icon: CheckSquare,
        run: () => onSelectTab('TASKS'),
      },
      {
        id: 'nav-digest',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.digest'),
        icon: Sparkles,
        run: () => onSelectTab('DIGEST'),
      },
      {
        id: 'nav-contacts',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.contacts'),
        icon: Users,
        run: () => onSelectTab('CONTACTS'),
      },
      {
        id: 'nav-settings',
        group: isDe ? 'Bereiche' : 'Workspace',
        label: t('nav.settings'),
        icon: Settings,
        run: () => onSelectTab('SETTINGS'),
      },
    ];

    const folders: MailFolder[] = [
      'INBOX',
      'OFFERS',
      'NEWSLETTER',
      'SPAM',
      'SENT',
      'DRAFTS',
      'ARCHIVE',
      'TRASH',
    ];
    for (const f of folders) {
      actions.push({
        id: `folder-${f}`,
        group: t('sidebar.folders'),
        label: t(`folder.${f}`),
        icon: Inbox,
        run: () => onSelectFolder(f),
      });
    }

    const filteredActions = q
      ? actions.filter(
          (a) =>
            a.label.toLowerCase().includes(q) ||
            a.group.toLowerCase().includes(q) ||
            (a.subtitle?.toLowerCase().includes(q) ?? false)
        )
      : actions.slice(0, 12);

    const matchingEmails: CommandItem[] = q
      ? emails
          .filter(
            (m) =>
              m.subject.toLowerCase().includes(q) ||
              m.senderName.toLowerCase().includes(q) ||
              m.senderEmail.toLowerCase().includes(q) ||
              m.bodyPreview.toLowerCase().includes(q)
          )
          .slice(0, 8)
          .map((m) => ({
            id: `mail-${m.id}`,
            group: 'E-Mails',
            label: m.subject || '(Ohne Betreff)',
            subtitle: `${m.senderName || m.senderEmail} · ${m.accountEmail}`,
            icon: Mail,
            run: () => onOpenEmail(m.id),
          }))
      : [];

    return [...filteredActions, ...matchingEmails];
  }, [
    query,
    emails,
    isDe,
    t,
    onComposeNew,
    onSyncNow,
    onAddAccount,
    onOpenAccountSubscription,
    onCycleTheme,
    onSelectTab,
    onSelectFolder,
    onOpenEmail,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isDe ? 'Befehlspalette' : 'Command Palette'}
        className="w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline)',
          color: 'var(--text)',
        }}
      >
        <div
          className="flex items-center gap-2.5 px-4 py-3 border-b"
          style={{ borderColor: 'var(--outline-var)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(items[activeIndex]);
              }
            }}
            placeholder={
              isDe
                ? 'Befehl, Ordner oder E-Mail suchen…'
                : 'Search commands, folders, or emails…'
            }
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <kbd
            className="px-1.5 py-0.5 rounded border text-[10px] font-mono"
            style={{ borderColor: 'var(--outline)', color: 'var(--text-muted)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto py-1.5">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              {isDe ? 'Keine Treffer gefunden.' : 'No matching commands or emails.'}
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className="w-full px-4 py-2 flex items-center justify-between gap-3 text-left text-xs cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                    color: active ? 'var(--on-primary-container)' : 'var(--text)',
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{ color: active ? 'var(--primary)' : 'var(--text-secondary)' }}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold truncate">{item.label}</span>
                      {item.subtitle && (
                        <span
                          className="block text-[11px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.subtitle}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className="text-[10px] font-semibold uppercase tracking-wider shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
