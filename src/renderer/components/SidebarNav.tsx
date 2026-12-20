import {
  Archive,
  Calendar,
  CheckSquare,
  Coffee,
  Crown,
  FileEdit,
  Inbox,
  LayoutDashboard,
  Lock,
  Newspaper,
  PlusCircle,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  UserCircle2,
  Users,
} from 'lucide-react';
import { ACCOUNT_ACCENT_COLORS } from '../../shared/defaults';
import {
  ACCOUNT_ID_ALL,
  ACCOUNT_ID_OUTLOOK,
  MAIL_FOLDERS,
  type MailAccount,
  type MailFolder,
  type SubscriptionTier,
  type TileTab,
  type TileUserProfile,
  type UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';

interface SidebarNavProps {
  collapsed: boolean;
  selectedTab: TileTab;
  selectedAccountId: string;
  selectedFolder: MailFolder;
  accounts: MailAccount[];
  settings: UserSettings;
  unreadByFolder: Record<MailFolder, number>;
  openTasksCount: number;
  upcomingEventsCount: number;
  contactsCount: number;
  userProfile: TileUserProfile | null;
  subscriptionTier: SubscriptionTier;
  hasPlusAccess: boolean;
  hasProAccess: boolean;
  onSelectTab: (tab: TileTab) => void;
  onSelectAccount: (accId: string) => void;
  onSelectFolder: (folder: MailFolder) => void;
  onAddAccount: () => void;
  onOpenAccountSubscription: () => void;
  onOpenSupport: () => void;
}

const FOLDER_ICONS: Record<MailFolder, typeof Inbox> = {
  INBOX: Inbox,
  OFFERS: Tag,
  NEWSLETTER: Newspaper,
  SPAM: ShieldAlert,
  SENT: Send,
  DRAFTS: FileEdit,
  ARCHIVE: Archive,
  TRASH: Trash2,
};

export function SidebarNav({
  collapsed,
  selectedTab,
  selectedAccountId,
  selectedFolder,
  accounts,
  settings,
  unreadByFolder,
  openTasksCount,
  upcomingEventsCount,
  contactsCount,
  userProfile,
  subscriptionTier,
  hasPlusAccess,
  hasProAccess,
  onSelectTab,
  onSelectAccount,
  onSelectFolder,
  onAddAccount,
  onOpenAccountSubscription,
  onOpenSupport,
}: SidebarNavProps) {
  const { t, language } = useI18n();
  const isDe = language === 'de';
  const totalConnected = accounts.length + (settings.isOutlookConnected ? 1 : 0);

  if (collapsed) {
    const railItems: Array<{ tab: TileTab; icon: typeof Inbox; label: string }> = [
      { tab: 'INBOX', icon: Inbox, label: t('nav.inbox') },
      { tab: 'DASHBOARD', icon: LayoutDashboard, label: t('nav.dashboard') },
      { tab: 'CALENDAR', icon: Calendar, label: t('nav.calendar') },
      { tab: 'TASKS', icon: CheckSquare, label: t('nav.tasks') },
      { tab: 'DIGEST', icon: Sparkles, label: t('nav.digest') },
      { tab: 'CONTACTS', icon: Users, label: t('nav.contacts') },
      { tab: 'SETTINGS', icon: Settings, label: t('nav.settings') },
    ];
    return (
      <nav
        aria-label="Primary"
        className="w-16 shrink-0 border-r flex flex-col items-center py-3 gap-1.5 select-none"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        {railItems.map((item) => {
          const Icon = item.icon;
          const active = selectedTab === item.tab;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => onSelectTab(item.tab)}
              aria-label={item.label}
              title={item.label}
              className="w-11 h-11 rounded-2xl flex items-center justify-center transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                color: active ? 'var(--primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Primary"
      className="w-64 shrink-0 border-r flex flex-col h-full select-none"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: 'var(--outline-var)',
      }}
    >
      <div className="tile-scroll flex-1 p-3 space-y-4">
        {/* Workspace section */}
        <div>
          <p
            className="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('sidebar.workspace')}
          </p>
          <div className="space-y-0.5">
            {(
              [
                { tab: 'INBOX', icon: Inbox, label: t('nav.inbox'), badge: unreadByFolder.INBOX },
                { tab: 'DASHBOARD', icon: LayoutDashboard, label: t('nav.dashboard') },
                {
                  tab: 'CALENDAR',
                  icon: Calendar,
                  label: t('nav.calendar'),
                  badge: hasPlusAccess ? upcomingEventsCount : undefined,
                  lockTier: !hasPlusAccess ? 'PLUS' : undefined,
                },
                {
                  tab: 'TASKS',
                  icon: CheckSquare,
                  label: t('nav.tasks'),
                  badge: hasProAccess ? openTasksCount : undefined,
                  lockTier: !hasProAccess ? 'PRO' : undefined,
                },
                {
                  tab: 'DIGEST',
                  icon: Sparkles,
                  label: t('nav.digest'),
                  lockTier: !hasPlusAccess ? 'PLUS' : undefined,
                },
                { tab: 'CONTACTS', icon: Users, label: t('nav.contacts'), badge: contactsCount },
                { tab: 'SETTINGS', icon: Settings, label: t('nav.settings') },
              ] as Array<{
                tab: TileTab;
                icon: typeof Inbox;
                label: string;
                badge?: number;
                lockTier?: 'PLUS' | 'PRO';
              }>
            ).map((item) => {
              const Icon = item.icon;
              const active = selectedTab === item.tab;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onSelectTab(item.tab)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                    color: active ? 'var(--on-primary-container)' : 'var(--text)',
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{ color: active ? 'var(--primary)' : 'var(--text-secondary)' }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.lockTier ? (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full"
                      style={{
                        backgroundColor:
                          item.lockTier === 'PRO' ? '#7C3AED22' : 'var(--primary-container)',
                        color: item.lockTier === 'PRO' ? '#7C3AED' : 'var(--primary)',
                      }}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      {item.lockTier}
                    </span>
                  ) : (
                    item.badge !== undefined &&
                    item.badge > 0 && (
                      <span
                        className="px-2 py-0.5 text-[11px] font-bold rounded-full"
                        style={{
                          backgroundColor: active ? 'var(--surface)' : 'var(--surface-var)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {item.badge}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mail folders */}
        <div>
          <p
            className="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('sidebar.folders')}
          </p>
          <div className="space-y-0.5">
            {MAIL_FOLDERS.map((folder) => {
              const Icon = FOLDER_ICONS[folder];
              const active = selectedTab === 'INBOX' && selectedFolder === folder;
              const unread = unreadByFolder[folder] ?? 0;
              return (
                <button
                  key={folder}
                  type="button"
                  onClick={() => {
                    onSelectFolder(folder);
                    onSelectTab('INBOX');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-sm transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--surface-var)' : 'transparent',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{
                        color:
                          folder === 'SPAM'
                            ? 'var(--danger)'
                            : active
                              ? 'var(--primary)'
                              : 'var(--text-secondary)',
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t(`folder.${folder}`)}</span>
                  </span>
                  {unread > 0 && (
                    <span
                      className="px-2 py-0.5 text-[11px] font-bold rounded-full"
                      style={{
                        backgroundColor:
                          folder === 'SPAM' ? 'var(--danger-container)' : 'var(--primary-container)',
                        color:
                          folder === 'SPAM'
                            ? 'var(--on-danger-container)'
                            : 'var(--on-primary-container)',
                      }}
                    >
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Accounts */}
        <div>
          <p
            className="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('sidebar.accounts')}
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectAccount(ACCOUNT_ID_ALL);
                onSelectTab('INBOX');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  selectedAccountId === ACCOUNT_ID_ALL ? 'var(--surface-var)' : 'transparent',
              }}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--primary)' }}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold truncate">{t('sidebar.all_accounts')}</span>
                <span className="block opacity-70 truncate">
                  {t('sidebar.connected_count', { count: totalConnected })}
                </span>
              </span>
            </button>

            {settings.isOutlookConnected && settings.outlookEmail && (
              <button
                type="button"
                onClick={() => {
                  onSelectAccount(ACCOUNT_ID_OUTLOOK);
                  onSelectTab('INBOX');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer"
                style={{
                  backgroundColor:
                    selectedAccountId === ACCOUNT_ID_OUTLOOK ? 'var(--surface-var)' : 'transparent',
                }}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: '#0078D4' }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold truncate">
                    {settings.outlookDisplayName || settings.outlookEmail}
                  </span>
                  <span className="block opacity-70 truncate">{settings.outlookEmail}</span>
                </span>
              </button>
            )}

            {accounts.map((acc) => {
              const dotColor =
                ACCOUNT_ACCENT_COLORS[acc.accentColorIndex % ACCOUNT_ACCENT_COLORS.length];
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    onSelectAccount(acc.id);
                    onSelectTab('INBOX');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      selectedAccountId === acc.id ? 'var(--surface-var)' : 'transparent',
                  }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold truncate">
                      {acc.displayName || acc.email}
                    </span>
                    <span className="block opacity-70 truncate">{acc.email}</span>
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onAddAccount}
              data-testid="sidebar-add-account-btn"
              className="w-full mt-1.5 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
                borderColor: 'var(--outline)',
              }}
            >
              <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('sidebar.add_account')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* TiLe Account & Plan footer */}
      <div className="px-3 py-2 border-t space-y-1" style={{ borderColor: 'var(--outline-var)' }}>
        <button
          type="button"
          onClick={onOpenAccountSubscription}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left text-xs transition-colors hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <span className="flex items-center gap-2 min-w-0">
            {subscriptionTier === 'STANDARD' ? (
              <UserCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} />
            ) : (
              <Crown
                className="w-4 h-4 shrink-0"
                style={{ color: subscriptionTier === 'PRO' ? '#7C3AED' : 'var(--primary)' }}
              />
            )}
            <span className="min-w-0">
              <span className="block font-bold truncate">
                {userProfile
                  ? userProfile.displayName || userProfile.email
                  : isDe
                    ? 'TiLe-Konto anmelden'
                    : 'Sign in to TiLe'}
              </span>
              <span className="block text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                {subscriptionTier === 'PRO'
                  ? 'TiLe Pro'
                  : subscriptionTier === 'PLUS'
                    ? 'TiLe Plus'
                    : isDe
                      ? 'Standard · Upgrade / Gutschein'
                      : 'Standard · Upgrade / Coupon'}
              </span>
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSupport}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Coffee className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('header.support')}</span>
        </button>
      </div>
    </nav>
  );
}
