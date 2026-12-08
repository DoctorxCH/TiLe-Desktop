import { useMemo } from 'react';
import {
  Calendar,
  CheckSquare,
  Contact,
  Mail,
  Plus,
  ShieldAlert,
  Sparkles,
  Sun,
  ArrowRight,
} from 'lucide-react';
import { formatMessage } from '../../shared/i18n';
import type {
  AppContact,
  CalendarEvent,
  DailyReport,
  EmailMessage,
  MailAccount,
  MailFolder,
  TaskItem,
  TileTab,
  UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';

interface DashboardViewProps {
  accounts: MailAccount[];
  emails: EmailMessage[];
  tasks: TaskItem[];
  calendarEvents: CalendarEvent[];
  contacts: AppContact[];
  dailyReports: DailyReport[];
  settings: UserSettings;
  onNavigateTab: (tab: TileTab) => void;
  onOpenInboxFolder: (folder: MailFolder) => void;
  onOpenEmail: (emailId: string) => void;
  onAddAccount: () => void;
}

export function DashboardView({
  accounts,
  emails,
  tasks,
  calendarEvents,
  contacts,
  dailyReports,
  settings,
  onNavigateTab,
  onOpenInboxFolder,
  onOpenEmail,
  onAddAccount,
}: DashboardViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const greetingKey = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) return 'dashboard.greeting_morning';
    if (hour < 18) return 'dashboard.greeting_day';
    return 'dashboard.greeting_evening';
  }, []);

  const stats = useMemo(() => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayEnd = dayStart + 86_400_000 - 1;

    const unreadInbox = emails.filter((e) => e.folder === 'INBOX' && !e.isRead).length;
    const sortedCount = emails.filter(
      (e) => e.folder === 'OFFERS' || e.folder === 'NEWSLETTER'
    ).length;
    const spamCount = emails.filter((e) => e.folder === 'SPAM').length;

    const todayEvents = calendarEvents.filter(
      (ev) => ev.endMillis >= dayStart && ev.startMillis <= dayEnd
    );
    const upcomingEvents = calendarEvents
      .filter((ev) => ev.endMillis >= dayStart)
      .sort((a, b) => a.startMillis - b.startMillis);

    const openTasks = tasks.filter((t) => !t.isCompleted);
    const tasksToday = openTasks.filter(
      (t) => t.isMyDay || (t.dueDate !== null && t.dueDate <= dayEnd)
    ).length;

    const vipContacts = contacts.filter((c) => c.isVip).length;
    const connectedAccounts =
      accounts.filter((a) => a.isEnabled).length + (settings.isOutlookConnected ? 1 : 0);

    const recentInbox = emails
      .filter((e) => e.folder === 'INBOX')
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 5);

    return {
      unreadInbox,
      sortedCount,
      spamCount,
      todayEvents,
      upcomingEvents,
      openTasks,
      tasksToday,
      vipContacts,
      connectedAccounts,
      recentInbox,
    };
  }, [accounts, emails, calendarEvents, tasks, contacts, settings.isOutlookConnected]);

  const latestReport = dailyReports[0] ?? null;
  const localeCode = language === 'de' ? 'de-DE' : 'en-US';

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 max-w-6xl mx-auto">
      {/* Hero Greeting */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--primary)' }}>
            {t('dashboard.overview')}
          </p>
          <h1 className="text-2xl font-bold mt-0.5 flex items-center gap-2">
            <Sun className="w-6 h-6 text-amber-500" aria-hidden="true" />
            <span>{t(greetingKey)}</span>
          </h1>
        </div>

        {stats.connectedAccounts === 0 && (
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t('sidebar.add_account')}</span>
          </button>
        )}
      </div>

      {/* 2x2 TiLe Bento Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onOpenInboxFolder('INBOX')}
          className="text-left p-5 rounded-3xl border transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--primary-container)',
            borderColor: 'var(--primary)',
            color: 'var(--on-primary-container)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <Mail className="w-5 h-5" />
            <span className="text-xs font-semibold">{t('dashboard.unread')}</span>
          </div>
          <p className="text-3xl font-extrabold">{stats.unreadInbox}</p>
          <p className="text-xs opacity-80 mt-1">
            {formatMessage(dict, fallback, 'dashboard.unread_sub', {
              count: stats.unreadInbox,
            })}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('CALENDAR')}
          className="text-left p-5 rounded-3xl border transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <Calendar className="w-5 h-5 text-teal-500" />
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.events_today')}
            </span>
          </div>
          <p className="text-3xl font-extrabold">{stats.todayEvents.length}</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {stats.upcomingEvents.length > 0
              ? formatMessage(dict, fallback, 'dashboard.events_planned', {
                  count: stats.upcomingEvents.length,
                })
              : t('dashboard.events_none')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('TASKS')}
          className="text-left p-5 rounded-3xl border transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <CheckSquare className="w-5 h-5 text-amber-500" />
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.open_tasks')}
            </span>
          </div>
          <p className="text-3xl font-extrabold">{stats.openTasks.length}</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {formatMessage(dict, fallback, 'dashboard.tasks_today', {
              count: stats.tasksToday,
            })}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('CONTACTS')}
          className="text-left p-5 rounded-3xl border transition-transform hover:-translate-y-0.5 cursor-pointer"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <Contact className="w-5 h-5 text-violet-500" />
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.contacts')}
            </span>
          </div>
          <p className="text-3xl font-extrabold">{contacts.length}</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {formatMessage(dict, fallback, 'dashboard.contacts_vip', {
              vip: stats.vipContacts,
            })}
          </p>
        </button>
      </div>

      {/* Mail Hygiene Strip */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onOpenInboxFolder('OFFERS')}
          className="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {t('dashboard.sorted')}
          </span>
          <span className="text-base font-bold">{stats.sortedCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenInboxFolder('SPAM')}
          className="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
            <span>{t('dashboard.spam')}</span>
          </span>
          <span className="text-base font-bold">{stats.spamCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('SETTINGS')}
          className="p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {t('dashboard.accounts')}
          </span>
          <span className="text-base font-bold">{stats.connectedAccounts}</span>
        </button>
      </div>

      {/* Main Split: Upcoming + Recent Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Inbox */}
        <section
          className="p-5 rounded-3xl border space-y-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{t('dashboard.recent_inbox')}</h2>
            <button
              type="button"
              onClick={() => onOpenInboxFolder('INBOX')}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              <span>{t('dashboard.show_all')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.recentInbox.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
              {stats.connectedAccounts === 0
                ? t('dashboard.no_accounts_hint')
                : t('dashboard.inbox_clean_hint')}
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--outline-var)' }}>
              {stats.recentInbox.map((mail) => (
                <button
                  key={mail.id}
                  type="button"
                  onClick={() => {
                    onOpenInboxFolder('INBOX');
                    onOpenEmail(mail.id);
                  }}
                  className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:opacity-80 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className={`text-xs truncate ${mail.isRead ? 'font-medium' : 'font-bold'}`}>
                      {mail.senderName || mail.senderEmail}
                    </p>
                    <p
                      className="text-xs truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {mail.subject || '(No subject)'}
                    </p>
                  </div>
                  <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {new Intl.DateTimeFormat(localeCode, {
                      day: '2-digit',
                      month: 'short',
                    }).format(new Date(mail.timestamp))}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Events & Open Tasks */}
        <section
          className="p-5 rounded-3xl border space-y-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{t('dashboard.upcoming_section')}</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('CALENDAR')}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--primary)' }}
            >
              <span>{t('dashboard.show_all')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.upcomingEvents.length === 0 && stats.openTasks.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
              {t('dashboard.events_none')}
            </p>
          ) : (
            <div className="space-y-2">
              {stats.upcomingEvents.slice(0, 4).map((ev) => (
                <div
                  key={`ev-${ev.id}`}
                  className="p-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Calendar className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                    <span className="font-semibold truncate">{ev.title}</span>
                  </div>
                  <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {new Intl.DateTimeFormat(localeCode, {
                      month: 'short',
                      day: '2-digit',
                      hour: ev.isAllDay ? undefined : '2-digit',
                      minute: ev.isAllDay ? undefined : '2-digit',
                    }).format(new Date(ev.startMillis))}
                  </span>
                </div>
              ))}

              {stats.openTasks.slice(0, 3).map((task) => (
                <div
                  key={`task-${task.id}`}
                  className="p-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckSquare className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-medium truncate">{task.title}</span>
                  </div>
                  <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {task.priority}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Latest AI Digest Tile */}
      {latestReport && (
        <button
          type="button"
          onClick={() => onNavigateTab('DIGEST')}
          className="w-full text-left p-5 rounded-3xl border space-y-2 cursor-pointer hover:opacity-95"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--primary)' }}>
              <Sparkles className="w-4 h-4" />
              <span>
                {formatMessage(dict, fallback, 'dashboard.latest_report', {
                  date: latestReport.dateLabel,
                })}
              </span>
            </div>
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              {t('dashboard.new_badge')}
            </span>
          </div>
          <p className="text-xs line-clamp-3 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {latestReport.executiveSummary}
          </p>
        </button>
      )}
    </div>
  );
}
