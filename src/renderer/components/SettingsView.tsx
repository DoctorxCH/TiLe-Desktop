import { useEffect, useState } from 'react';
import {
  Bell,
  Bug,
  Calendar,
  Copy,
  Crown,
  Edit3,
  Filter,
  Lock,
  Mail,
  Palette,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  ACCOUNT_ACCENT_COLORS,
  DEFAULT_AI_PROMPTS,
  MAIL_FONT_FAMILIES,
  OPENROUTER_QUICK_MODELS,
  parseVipSenders,
} from '../../shared/defaults';
import { formatMessage } from '../../shared/i18n';
import {
  encodeStructuredRule,
  formatRuleSummary,
  type RuleCondition,
  type RuleField,
  type RuleLogic,
  type RuleOperator,
} from '../../shared/mailCategorizer';
import {
  MAIL_FOLDERS,
  type AiLanguageMode,
  type AiOutputLength,
  type AiProviderType,
  type AppBootstrapData,
  type AppLanguage,
  type CalendarSource,
  type DebugEventEntry,
  type EncryptionKey,
  type FilterRule,
  type MailAccount,
  type MailFontOption,
  type MailFolder,
  type NotificationPreviewMode,
  type OpenRouterModelInfo,
  type OwnKeyInfo,
  type ReaderTextScale,
  type SubscriptionTier,
  type SystemInfoSnapshot,
  type ThemeMode,
  type TileUserProfile,
  type UserSettings,
  type WeeklyTokenUsage,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { formatIpcError } from '../utils/formatError';
import { SecurityCenterView } from './SecurityCenterView';
import { Switch } from './Switch';

type SettingsSection =
  | 'ACCOUNTS'
  | 'CALENDAR'
  | 'NOTIFICATIONS'
  | 'AI'
  | 'STYLE'
  | 'SORT'
  | 'SECURITY'
  | 'GENERAL'
  | 'DEBUG';

interface SettingsViewProps {
  settings: UserSettings;
  accounts: MailAccount[];
  calendarSources: CalendarSource[];
  trustedKeys: EncryptionKey[];
  ownKeyInfo: OwnKeyInfo;
  filterRules: FilterRule[];
  debugEvents: DebugEventEntry[];
  systemInfo: SystemInfoSnapshot;
  userProfile: TileUserProfile | null;
  subscriptionTier: SubscriptionTier;
  hasPlusAccess: boolean;
  hasProAccess: boolean;
  weeklyTokenUsage: WeeklyTokenUsage;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onRefreshData: (nextData: AppBootstrapData) => void;
  onOpenAccountSubscription: (reason?: string) => void;
  onOpenAddAccount: () => void;
  onOpenEditAccount: (acc: MailAccount) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function SettingsView({
  settings,
  accounts,
  calendarSources,
  trustedKeys,
  ownKeyInfo,
  filterRules,
  debugEvents,
  systemInfo,
  userProfile,
  subscriptionTier,
  hasPlusAccess,
  hasProAccess,
  weeklyTokenUsage,
  onUpdateSettings,
  onRefreshData,
  onOpenAccountSubscription,
  onOpenAddAccount,
  onOpenEditAccount,
  onShowToast,
}: SettingsViewProps) {
  const { language, locales, t, setLanguage } = useI18n();
  const isDe = language === 'de';
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [section, setSection] = useState<SettingsSection>('ACCOUNTS');

  // BYOK state
  const [aiProvider, setAiProvider] = useState<AiProviderType>(settings.aiProvider);
  const [byokBaseUrl, setByokBaseUrl] = useState(settings.byokBaseUrl);
  const [byokApiKey, setByokApiKey] = useState('');
  const [byokModel, setByokModel] = useState(settings.byokModelName);
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModelInfo[]>([]);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);

  // VIP input
  const [vipInput, setVipInput] = useState('');
  const vipList = parseVipSenders(settings.vipSendersCsv);

  // Pro Filter Rule Builder inputs
  const [ruleName, setRuleName] = useState('');
  const [ruleLogic, setRuleLogic] = useState<RuleLogic>('AND');
  const [ruleConditions, setRuleConditions] = useState<RuleCondition[]>([
    { field: 'SENDER', op: 'CONTAINS', value: '' },
  ]);
  const [ruleTarget, setRuleTarget] = useState<MailFolder>('ARCHIVE');
  const [ruleMarkRead, setRuleMarkRead] = useState(false);
  const [ruleStar, setRuleStar] = useState(false);
  const [ruleMute, setRuleMute] = useState(false);

  useEffect(() => {
    setAiProvider(settings.aiProvider);
    setByokBaseUrl(settings.byokBaseUrl);
    setByokModel(settings.byokModelName);
  }, [settings.aiProvider, settings.byokBaseUrl, settings.byokModelName]);

  const sections: Array<{
    id: SettingsSection;
    titleKey: string;
    subKey: string;
    Icon: typeof Mail;
  }> = [
    { id: 'ACCOUNTS', titleKey: 'settings.cat_accounts', subKey: 'settings.cat_accounts_sub', Icon: Mail },
    { id: 'CALENDAR', titleKey: 'settings.cat_calendar', subKey: 'settings.cat_calendar_sub', Icon: Calendar },
    { id: 'NOTIFICATIONS', titleKey: 'settings.cat_notifications', subKey: 'settings.cat_notifications_sub', Icon: Bell },
    { id: 'AI', titleKey: 'settings.cat_ai', subKey: 'settings.cat_ai_sub', Icon: Sparkles },
    { id: 'STYLE', titleKey: 'settings.cat_style', subKey: 'settings.cat_style_sub', Icon: Palette },
    { id: 'SORT', titleKey: 'settings.cat_sort', subKey: 'settings.cat_sort_sub', Icon: Filter },
    { id: 'SECURITY', titleKey: 'settings.cat_security', subKey: 'settings.cat_security_sub', Icon: Shield },
    { id: 'GENERAL', titleKey: 'settings.cat_general', subKey: 'settings.cat_general_sub', Icon: Sliders },
    { id: 'DEBUG', titleKey: 'settings.cat_debug', subKey: 'settings.cat_debug_sub', Icon: Bug },
  ];

  const handleProviderSwitch = (p: AiProviderType) => {
    if (p === 'TILE_PRO_AI' && !hasProAccess) {
      onOpenAccountSubscription(
        isDe
          ? "Die integrierte TiLe KI-API (100'000 Tokens/Woche) ist ab TiLe Pro verfügbar."
          : 'The built-in TiLe AI API (100,000 tokens/week) is available starting with TiLe Pro.'
      );
      return;
    }
    setAiProvider(p);
    if (p === 'TILE_PRO_AI') {
      setByokBaseUrl('https://openrouter.ai/api/v1');
      setByokModel('google/gemini-2.5-flash');
    } else if (p === 'BYOK_GEMINI') {
      setByokBaseUrl('https://generativelanguage.googleapis.com/v1beta');
      setByokModel('gemini-2.5-flash');
    } else if (p === 'BYOK_OPENROUTER') {
      setByokBaseUrl('https://openrouter.ai/api/v1');
      setByokModel('google/gemini-2.5-flash');
    } else {
      setByokBaseUrl('https://api.openai.com/v1');
      setByokModel('gpt-4o-mini');
    }
  };

  return (
    <div className="h-full flex min-h-0 overflow-hidden max-w-6xl mx-auto">
      {/* Left category sidebar */}
      <nav
        aria-label={t('settings.title')}
        className="w-64 border-r p-3 space-y-1 overflow-y-auto shrink-0"
        style={{
          borderColor: 'var(--outline-var)',
          backgroundColor: 'var(--surface)',
        }}
      >
        <h1 className="text-lg font-bold px-2.5 py-2">{t('settings.title')}</h1>
        {sections.map(({ id, titleKey, subKey, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className="w-full text-left px-3 py-2.5 rounded-xl flex items-start gap-2.5 cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--primary-container)' : 'transparent',
                color: active ? 'var(--on-primary-container)' : 'var(--text)',
              }}
            >
              <Icon className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{t(titleKey)}</p>
                <p className="text-[11px] truncate opacity-75">{t(subKey)}</p>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Right subpage body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5 min-w-0">
        {section === 'ACCOUNTS' && (
          <div className="space-y-4">
            {/* TiLe User Account & Subscription card */}
            <div
              className="p-4 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
              style={{
                backgroundColor: 'var(--primary-container)',
                borderColor: 'var(--primary)',
                color: 'var(--on-primary-container)',
              }}
            >
              <div className="space-y-0.5">
                <p className="text-sm font-bold flex items-center gap-1.5">
                  <Crown className="w-4 h-4" />
                  <span>
                    {userProfile
                      ? `${userProfile.displayName || userProfile.email} · ${
                          subscriptionTier === 'PRO'
                            ? 'TiLe Pro'
                            : subscriptionTier === 'PLUS'
                              ? 'TiLe Plus'
                              : 'TiLe Standard'
                        }`
                      : isDe
                        ? 'TiLe-Konto & Abo'
                        : 'TiLe Account & Subscription'}
                  </span>
                </p>
                <p className="text-xs opacity-85">
                  {userProfile
                    ? userProfile.email
                    : isDe
                      ? 'Melde dich an, um Plus/Pro geräteübergreifend zu nutzen oder einen Gutscheincode einzulösen.'
                      : 'Sign in to sync Plus/Pro across devices or redeem a coupon code.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAccountSubscription()}
                className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                {userProfile
                  ? isDe
                    ? 'Konto & Abo verwalten'
                    : 'Manage Account & Plan'
                  : isDe
                    ? 'Anmelden / Upgrade'
                    : 'Sign in / Upgrade'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{t('settings.cat_accounts')}</h2>
              <button
                type="button"
                onClick={onOpenAddAccount}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--primary)',
                  color: 'var(--on-primary)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('sidebar.add_account')}</span>
              </button>
            </div>

            {settings.isOutlookConnected && (
              <div
                className="p-4 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <div>
                  <p className="text-sm font-bold">
                    {settings.outlookDisplayName || 'Microsoft Outlook'}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {settings.outlookEmail} · OAuth2 PKCE
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.disconnectOutlook();
                    onRefreshData(next);
                  }}
                  className="px-3 py-1.5 rounded-xl border text-xs font-medium text-red-500 cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {t('common.delete')}
                </button>
              </div>
            )}

            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="p-4 rounded-2xl border space-y-2.5"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{acc.displayName || acc.email}</p>
                    <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      {acc.email} · {acc.imapHost}:{acc.imapPort}
                    </p>
                    {acc.lastSyncError && (
                      <p className="text-xs text-red-500 mt-0.5">{acc.lastSyncError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={acc.isEnabled}
                      onChange={async (en) => {
                        const next = await window.tileApi.toggleImapAccount(acc.id, en);
                        onRefreshData(next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenEditAccount(acc)}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor: 'var(--outline)' }}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await window.tileApi.deleteImapAccount(acc.id);
                        onRefreshData(next);
                      }}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {ACCOUNT_ACCENT_COLORS.map((hex, idx) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={async () => {
                        const next = await window.tileApi.updateAccountColor(acc.id, idx);
                        onRefreshData(next);
                      }}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        acc.accentColorIndex === idx ? 'ring-2 ring-offset-1' : 'opacity-65'
                      }`}
                      style={{ backgroundColor: hex, borderColor: 'white' }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {section === 'CALENDAR' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{t('settings.cat_calendar')}</h2>
              <button
                type="button"
                onClick={async () => {
                  const res = await window.tileApi.syncCalendarAll();
                  onRefreshData(res.data);
                  onShowToast(`${res.importedCount} event(s) synced`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('calendar.sync_sources')}</span>
              </button>
            </div>
            {calendarSources.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {t('settings.cat_calendar_sub')}
              </p>
            ) : (
              calendarSources.map((src) => (
                <div
                  key={src.id}
                  className="p-4 rounded-2xl border flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">
                      {src.name} ({src.type})
                    </p>
                    <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      {src.url}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={src.isEnabled}
                      onChange={async (en) => {
                        const next = await window.tileApi.toggleCalendarSource(src.id, en);
                        onRefreshData(next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await window.tileApi.deleteCalendarSource(src.id);
                        onRefreshData(next);
                      }}
                      className="p-1.5 rounded-lg text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {section === 'NOTIFICATIONS' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_notifications')}</h2>
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <Switch
                checked={settings.mailPushEnabled}
                onChange={(v) => void onUpdateSettings({ mailPushEnabled: v })}
                label={t('settings.notif_push')}
              />
              <Switch
                checked={settings.imapIdleEnabled}
                onChange={(v) => void onUpdateSettings({ imapIdleEnabled: v })}
                label={t('settings.notif_idle')}
              />
              <Switch
                checked={settings.notificationSoundEnabled}
                onChange={(v) => void onUpdateSettings({ notificationSoundEnabled: v })}
                label={t('settings.notif_sound')}
              />
              <Switch
                checked={settings.notificationInboxOnly}
                onChange={(v) => void onUpdateSettings({ notificationInboxOnly: v })}
                label={t('settings.notif_inbox_only')}
              />

              <div>
                <label className="block font-semibold mb-1">{t('settings.notif_preview')}</label>
                <select
                  value={settings.notificationPreviewMode}
                  onChange={(e) =>
                    void onUpdateSettings({
                      notificationPreviewMode: e.target.value as NotificationPreviewMode,
                    })
                  }
                  className="px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                >
                  <option value="FULL">{t('settings.notif_preview_FULL')}</option>
                  <option value="SENDER_SUBJECT">{t('settings.notif_preview_SENDER_SUBJECT')}</option>
                  <option value="PRIVATE">{t('settings.notif_preview_PRIVATE')}</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => void window.tileApi.sendTestNotification()}
                className="px-3.5 py-2 rounded-xl border font-semibold cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('settings.test_notification')}
              </button>
            </div>

            {/* Quiet Hours & VIP */}
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <Switch
                checked={settings.quietHoursEnabled}
                onChange={(v) => void onUpdateSettings({ quietHoursEnabled: v })}
                label={t('settings.notif_quiet_hours')}
              />
              {settings.quietHoursEnabled && (
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2">
                    <span>{t('settings.notif_quiet_from')}</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={settings.quietHoursStartHour}
                      onChange={(e) =>
                        void onUpdateSettings({ quietHoursStartHour: Number(e.target.value) })
                      }
                      className="w-16 px-2 py-1 rounded-lg border"
                      style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--outline)' }}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <span>{t('settings.notif_quiet_to')}</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={settings.quietHoursEndHour}
                      onChange={(e) =>
                        void onUpdateSettings({ quietHoursEndHour: Number(e.target.value) })
                      }
                      className="w-16 px-2 py-1 rounded-lg border"
                      style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--outline)' }}
                    />
                  </label>
                </div>
              )}

              <Switch
                checked={settings.vipBypassQuietHours}
                onChange={(v) => void onUpdateSettings({ vipBypassQuietHours: v })}
                label={t('settings.notif_vip_bypass')}
              />

              <div>
                <p className="font-semibold mb-1.5">{t('settings.notif_vip_list')}</p>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="text"
                    value={vipInput}
                    onChange={(e) => setVipInput(e.target.value)}
                    placeholder={t('settings.vip_add_placeholder')}
                    className="flex-1 px-3 py-1.5 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!vipInput.trim()) return;
                      const merged = Array.from(new Set([...vipList, vipInput.trim().toLowerCase()]));
                      void onUpdateSettings({ vipSendersCsv: merged.join(', ') });
                      setVipInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    {t('common.add')}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vipList.map((vip) => (
                    <span
                      key={vip}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border"
                      style={{ borderColor: 'var(--outline)' }}
                    >
                      <span>{vip}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextList = vipList.filter((item) => item !== vip);
                          void onUpdateSettings({ vipSendersCsv: nextList.join(', ') });
                        }}
                        className="text-red-500 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {section === 'AI' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_ai')}</h2>

            {!hasPlusAccess ? (
              <div
                className="p-5 rounded-2xl border space-y-3"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--primary)',
                }}
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Lock className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                  <span>
                    {isDe
                      ? 'KI-Funktionen ab TiLe Plus verfügbar'
                      : 'AI features available starting with TiLe Plus'}
                  </span>
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  {isDe
                    ? "Mit TiLe Plus kannst du deinen eigenen OpenRouter API-Key (Claude, ChatGPT, DeepSeek, Gemini) nutzen. Mit TiLe Pro erhältst du zusätzlich die integrierte TiLe KI-API (100'000 Tokens/Woche) und erweiterte Prompt-Einstellungen."
                    : 'With TiLe Plus you can connect your own OpenRouter API key (Claude, ChatGPT, DeepSeek, Gemini). TiLe Pro adds the built-in TiLe AI API (100,000 tokens/week) and advanced prompt settings.'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAccountSubscription(
                      isDe
                        ? 'KI-Einstellungen & OpenRouter BYOK sind ab TiLe Plus verfügbar.'
                        : 'AI settings & OpenRouter BYOK are available starting with TiLe Plus.'
                    )
                  }
                  className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  {isDe ? 'Auf Plus / Pro upgraden oder Gutschein einlösen' : 'Upgrade to Plus / Pro or Redeem Coupon'}
                </button>
              </div>
            ) : (
              <>
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div>
                <label className="block font-semibold mb-1">{t('settings.ai_provider')}</label>
                <select
                  value={aiProvider}
                  onChange={(e) => handleProviderSwitch(e.target.value as AiProviderType)}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                >
                  <option value="TILE_PRO_AI">
                    {isDe
                      ? "TiLe Pro KI-API (100'000 Tokens/Woche)"
                      : 'TiLe Pro AI API (100,000 tokens/week)'}
                    {!hasProAccess ? ' [PRO]' : ''}
                  </option>
                  <option value="BYOK_OPENROUTER">{t('settings.ai_provider_openrouter')}</option>
                  <option value="BYOK_GEMINI">{t('settings.ai_provider_gemini')}</option>
                  <option value="BYOK_OPENAI">{t('settings.ai_provider_openai')}</option>
                </select>
              </div>

              {aiProvider === 'TILE_PRO_AI' ? (
                <div
                  className="p-3 rounded-xl border space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {isDe ? 'Wöchentliches Pro-Kontingent' : 'Weekly Pro Quota'} (
                      {weeklyTokenUsage.weekKey})
                    </span>
                    <span>
                      {weeklyTokenUsage.usedTokens.toLocaleString('de-CH')} /{' '}
                      {weeklyTokenUsage.limitTokens.toLocaleString('de-CH')} Tokens
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (weeklyTokenUsage.usedTokens /
                              Math.max(1, weeklyTokenUsage.limitTokens)) *
                              100
                          )
                        )}%`,
                        backgroundColor: '#7C3AED',
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {isDe ? 'Modell (TiLe OpenRouter Pro API):' : 'Model (TiLe OpenRouter Pro API):'}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {OPENROUTER_QUICK_MODELS.map((qm) => {
                        const selected =
                          (byokModel || 'google/gemini-2.5-flash') === qm.modelId;
                        return (
                          <button
                            key={qm.modelId}
                            type="button"
                            onClick={() => setByokModel(qm.modelId)}
                            className="px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor: selected
                                ? 'var(--primary-container)'
                                : 'var(--surface)',
                              borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                              color: selected ? 'var(--primary)' : 'var(--text)',
                            }}
                          >
                            {qm.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block font-semibold mb-1">{t('settings.ai_base_url')}</label>
                    <input
                      type="url"
                      value={byokBaseUrl}
                      onChange={(e) => setByokBaseUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg)',
                        borderColor: 'var(--outline)',
                        color: 'var(--text)',
                      }}
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">
                      {t('settings.ai_api_key')}{' '}
                      {settings.hasByokApiKey ? `(${t('settings.ai_api_key_saved')})` : ''}
                    </label>
                    <input
                      type="password"
                      value={byokApiKey}
                      onChange={(e) => setByokApiKey(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg)',
                        borderColor: 'var(--outline)',
                        color: 'var(--text)',
                      }}
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">{t('settings.ai_model')}</label>
                    {aiProvider === 'BYOK_OPENROUTER' && (
                      <div className="flex items-center gap-1.5 flex-wrap mb-2">
                        {OPENROUTER_QUICK_MODELS.map((qm) => {
                          const selected = byokModel === qm.modelId;
                          return (
                            <button
                              key={qm.modelId}
                              type="button"
                              onClick={() => setByokModel(qm.modelId)}
                              className="px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer"
                              style={{
                                backgroundColor: selected
                                  ? 'var(--primary-container)'
                                  : 'var(--bg)',
                                borderColor: selected ? 'var(--primary)' : 'var(--outline)',
                                color: selected ? 'var(--primary)' : 'var(--text)',
                              }}
                            >
                              {qm.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={byokModel}
                        onChange={(e) => setByokModel(e.target.value)}
                        list="openrouter-models-datalist"
                        className="flex-1 px-3 py-2 rounded-xl border"
                        style={{
                          backgroundColor: 'var(--bg)',
                          borderColor: 'var(--outline)',
                          color: 'var(--text)',
                        }}
                      />
                      {aiProvider === 'BYOK_OPENROUTER' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const list = await window.tileApi.fetchOpenRouterModels(
                                byokBaseUrl,
                                byokApiKey
                              );
                              setOpenRouterModels(list);
                              onShowToast(`${list.length} models loaded`);
                            } catch (err) {
                              onShowToast(formatIpcError(err), true);
                            }
                          }}
                          className="px-3 py-2 rounded-xl border font-semibold cursor-pointer"
                          style={{ borderColor: 'var(--outline)' }}
                        >
                          {t('settings.ai_load_models')}
                        </button>
                      )}
                    </div>
                    <datalist id="openrouter-models-datalist">
                      {openRouterModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </datalist>
                  </div>
                </>
              )}

              {aiStatusMsg && (
                <p className="p-2.5 rounded-xl border" style={{ borderColor: 'var(--outline)' }}>
                  {aiStatusMsg}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setAiStatusMsg(t('common.loading'));
                      const reply = await window.tileApi.testByokConnection({
                        provider: aiProvider,
                        baseUrl: byokBaseUrl,
                        plainApiKey: byokApiKey,
                        modelName: byokModel,
                      });
                      setAiStatusMsg(reply);
                    } catch (err) {
                      setAiStatusMsg(formatIpcError(err));
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {t('settings.ai_test')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const next = await window.tileApi.saveByokConfig({
                        provider: aiProvider,
                        baseUrl: byokBaseUrl,
                        plainApiKey: byokApiKey,
                        modelName: byokModel,
                      });
                      onRefreshData(next);
                      setByokApiKey('');
                      onShowToast(t('settings.ai_save'));
                    } catch (err) {
                      onShowToast(formatIpcError(err), true);
                    }
                  }}
                  className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  {t('settings.ai_save')}
                </button>
              </div>
            </div>

            {/* Temperature, length, prompts (PRO only) */}
            {!hasProAccess ? (
              <div
                className="p-4 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <div className="space-y-0.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-purple-500" />
                    <span>
                      {isDe
                        ? 'Erweiterte KI-Einstellungen (TiLe Pro)'
                        : 'Advanced AI Settings (TiLe Pro)'}
                    </span>
                  </p>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    {isDe
                      ? 'Temperatur, Ausgabelänge, eigene System-Prompts & Auto-Aufgabenextraktion sind ab TiLe Pro verfügbar.'
                      : 'Temperature, output length, custom system prompts & auto task extraction require TiLe Pro.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAccountSubscription(
                      isDe
                        ? 'Erweiterte KI-Einstellungen sind ab TiLe Pro verfügbar.'
                        : 'Advanced AI settings are available starting with TiLe Pro.'
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
                  style={{
                    backgroundColor: '#7C3AED',
                    color: '#FFFFFF',
                  }}
                >
                  TiLe Pro
                </button>
              </div>
            ) : (
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.ai_temperature')} ({settings.aiTemperature.toFixed(1)})
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.1}
                    value={settings.aiTemperature}
                    onChange={(e) =>
                      void onUpdateSettings({ aiTemperature: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{t('settings.ai_length')}</label>
                  <select
                    value={settings.aiOutputLength}
                    onChange={(e) =>
                      void onUpdateSettings({
                        aiOutputLength: e.target.value as AiOutputLength,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="SHORT">Short</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="DETAILED">Detailed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.ai_language_mode')}
                  </label>
                  <select
                    value={settings.aiLanguageMode}
                    onChange={(e) =>
                      void onUpdateSettings({
                        aiLanguageMode: e.target.value as AiLanguageMode,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="AUTO_MAIL">Auto</option>
                    <option value="DE">Deutsch</option>
                    <option value="EN">English</option>
                  </select>
                </div>
              </div>

              <Switch
                checked={settings.aiAutoExtractTasks}
                onChange={(v) => void onUpdateSettings({ aiAutoExtractTasks: v })}
                label={t('settings.ai_auto_tasks')}
              />

              <div>
                <label className="block font-semibold mb-1">{t('settings.prompts_global')}</label>
                <textarea
                  rows={2}
                  value={settings.aiGlobalSystemPrompt}
                  onChange={(e) => void onUpdateSettings({ aiGlobalSystemPrompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('settings.prompts_summary')}</label>
                <textarea
                  rows={2}
                  value={settings.aiSummaryPrompt}
                  onChange={(e) => void onUpdateSettings({ aiSummaryPrompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('settings.prompts_reply')}</label>
                <textarea
                  rows={2}
                  value={settings.aiReplyPrompt}
                  onChange={(e) => void onUpdateSettings({ aiReplyPrompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('settings.prompts_task')}</label>
                <textarea
                  rows={2}
                  value={settings.aiTaskPrompt}
                  onChange={(e) => void onUpdateSettings({ aiTaskPrompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">{t('settings.prompts_digest')}</label>
                <textarea
                  rows={2}
                  value={settings.aiDigestPrompt}
                  onChange={(e) => void onUpdateSettings({ aiDigestPrompt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  void onUpdateSettings({
                    aiGlobalSystemPrompt: DEFAULT_AI_PROMPTS.GLOBAL_SYSTEM_PROMPT,
                    aiSummaryPrompt: DEFAULT_AI_PROMPTS.SUMMARY_PROMPT,
                    aiReplyPrompt: DEFAULT_AI_PROMPTS.REPLY_PROMPT,
                    aiTaskPrompt: DEFAULT_AI_PROMPTS.TASK_PROMPT,
                    aiDigestPrompt: DEFAULT_AI_PROMPTS.DIGEST_PROMPT,
                  })
                }
                className="px-3 py-1.5 rounded-xl border font-medium cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('settings.ai_prompts_reset')}
              </button>
            </div>
            )}
              </>
            )}
          </div>
        )}

        {section === 'STYLE' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_style')}</h2>
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <Switch
                checked={settings.sendAsHtml}
                onChange={(v) => void onUpdateSettings({ sendAsHtml: v })}
                label={t('settings.style_send_html')}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{t('settings.style_font')}</label>
                  <select
                    value={settings.defaultFont}
                    onChange={(e) =>
                      void onUpdateSettings({ defaultFont: e.target.value as MailFontOption })
                    }
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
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
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.style_font_size')} ({settings.defaultFontSizePx}px)
                  </label>
                  <input
                    type="number"
                    min={12}
                    max={24}
                    value={settings.defaultFontSizePx}
                    onChange={(e) =>
                      void onUpdateSettings({ defaultFontSizePx: Number(e.target.value) || 15 })
                    }
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                </div>
              </div>

              <Switch
                checked={settings.signatureEnabled}
                onChange={(v) => void onUpdateSettings({ signatureEnabled: v })}
                label={t('settings.style_sig_enabled')}
              />
              <Switch
                checked={settings.includeSignatureOnReplies}
                onChange={(v) => void onUpdateSettings({ includeSignatureOnReplies: v })}
                label={t('settings.style_sig_replies')}
              />
              <div>
                <label className="block font-semibold mb-1">{t('settings.style_sig_global')}</label>
                <textarea
                  rows={3}
                  value={settings.signatureText}
                  onChange={(e) => void onUpdateSettings({ signatureText: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {section === 'SORT' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_sort')}</h2>
            {!hasPlusAccess && (
              <div
                className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
                style={{
                  backgroundColor: 'var(--primary-container)',
                  borderColor: 'var(--primary)',
                  color: 'var(--on-primary-container)',
                }}
              >
                <span className="font-semibold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  {isDe
                    ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                    : 'Auto-Sort is available starting with TiLe Plus.'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    )
                  }
                  className="px-3 py-1 rounded-xl font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  TiLe Plus
                </button>
              </div>
            )}
            <div
              className="p-4 rounded-2xl border space-y-2.5"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <Switch
                checked={hasPlusAccess && settings.autoSortEnabled}
                onChange={(v) => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  void onUpdateSettings({ autoSortEnabled: v });
                }}
                label={t('settings.sort_enabled')}
              />
              <Switch
                checked={hasPlusAccess && settings.autoMoveSpam}
                onChange={(v) => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  void onUpdateSettings({ autoMoveSpam: v });
                }}
                label={t('settings.sort_spam')}
              />
              <Switch
                checked={hasPlusAccess && settings.autoMoveOffers}
                onChange={(v) => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  void onUpdateSettings({ autoMoveOffers: v });
                }}
                label={t('settings.sort_offers')}
              />
              <Switch
                checked={hasPlusAccess && settings.autoMoveNewsletter}
                onChange={(v) => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  void onUpdateSettings({ autoMoveNewsletter: v });
                }}
                label={t('settings.sort_newsletter')}
              />
              <Switch
                checked={hasPlusAccess && settings.useAiClassification}
                onChange={(v) => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'KI-Sortierung ist ab TiLe Plus verfügbar.'
                        : 'AI classification is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  void onUpdateSettings({ useAiClassification: v });
                }}
                label={t('settings.sort_ai')}
              />

              <button
                type="button"
                onClick={async () => {
                  if (!hasPlusAccess) {
                    onOpenAccountSubscription(
                      isDe
                        ? 'Auto-Sortieren ist ab TiLe Plus verfügbar.'
                        : 'Auto-Sort is available starting with TiLe Plus.'
                    );
                    return;
                  }
                  try {
                    const res = await window.tileApi.runAutoSort();
                    onRefreshData(res.data);
                    onShowToast(`${res.movedCount} moved`);
                  } catch (err) {
                    onShowToast(formatIpcError(err), true);
                  }
                }}
                className="px-3.5 py-2 rounded-xl border font-semibold cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('settings.sort_run_now')}
              </button>
            </div>

            {/* Pro Rules Builder (UND / ODER) */}
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <span>
                    {formatMessage(dict, fallback, 'settings.sort_rules_title', {
                      count: filterRules.length,
                    })}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{ backgroundColor: '#7C3AED22', color: '#7C3AED' }}
                  >
                    PRO
                  </span>
                </h3>
                {!hasProAccess && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAccountSubscription(
                        isDe
                          ? 'Erweiterte Mail-Regeln (UND / ODER) sind ab TiLe Pro verfügbar.'
                          : 'Advanced Mail Rules (AND / OR) are available starting with TiLe Pro.'
                      )
                    }
                    className="px-3 py-1 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: '#7C3AED', color: '#FFFFFF' }}
                  >
                    TiLe Pro
                  </button>
                )}
              </div>

              {!hasProAccess ? (
                <p style={{ color: 'var(--text-secondary)' }}>
                  {isDe
                    ? 'Erstelle eigene UND/ODER-Regeln für Absender, Betreff, Inhalt, Empfänger oder Anhänge — automatisch synchronisiert zwischen Android und Desktop.'
                    : 'Create custom AND/OR rules for sender, subject, body, recipient, or attachments — synced automatically between Android and Desktop.'}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={isDe ? 'Regelname (z. B. Post Pakete)' : 'Rule name (e.g. Post parcels)'}
                      value={ruleName}
                      onChange={(e) => setRuleName(e.target.value)}
                      className="px-3 py-2 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg)',
                        borderColor: 'var(--outline)',
                        color: 'var(--text)',
                      }}
                    />
                    <select
                      value={ruleTarget}
                      onChange={(e) => setRuleTarget(e.target.value as MailFolder)}
                      className="px-3 py-2 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg)',
                        borderColor: 'var(--outline)',
                        color: 'var(--text)',
                      }}
                    >
                      {MAIL_FOLDERS.map((f) => (
                        <option key={f} value={f}>
                          → {t(`folder.${f}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* AND / OR combinator */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {isDe ? 'Verknüpfung:' : 'Match:'}
                    </span>
                    {(['AND', 'OR'] as const).map((logic) => (
                      <button
                        key={logic}
                        type="button"
                        onClick={() => setRuleLogic(logic)}
                        className="px-3 py-1 rounded-full border text-[11px] font-bold cursor-pointer"
                        style={{
                          backgroundColor:
                            ruleLogic === logic ? 'var(--primary-container)' : 'var(--bg)',
                          borderColor:
                            ruleLogic === logic ? 'var(--primary)' : 'var(--outline)',
                          color: ruleLogic === logic ? 'var(--primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {logic === 'AND'
                          ? isDe
                            ? 'Alle Bedingungen (UND)'
                            : 'All conditions (AND)'
                          : isDe
                            ? 'Mindestens eine (ODER)'
                            : 'Any condition (OR)'}
                      </button>
                    ))}
                  </div>

                  {/* Condition rows */}
                  <div className="space-y-2">
                    {ruleConditions.map((cond, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-[140px_140px_1fr_auto] gap-2 items-center"
                      >
                        <select
                          value={cond.field}
                          onChange={(e) => {
                            const field = e.target.value as RuleField;
                            setRuleConditions((prev) =>
                              prev.map((c, i) =>
                                i === idx
                                  ? {
                                      ...c,
                                      field,
                                      value: field === 'HAS_ATTACHMENT' ? 'true' : c.value,
                                    }
                                  : c
                              )
                            );
                          }}
                          className="px-2.5 py-2 rounded-xl border"
                          style={{
                            backgroundColor: 'var(--bg)',
                            borderColor: 'var(--outline)',
                            color: 'var(--text)',
                          }}
                        >
                          <option value="SENDER">{isDe ? 'Absender' : 'Sender'}</option>
                          <option value="SUBJECT">{isDe ? 'Betreff' : 'Subject'}</option>
                          <option value="BODY">{isDe ? 'Inhalt' : 'Body'}</option>
                          <option value="RECIPIENT">{isDe ? 'Empfänger' : 'Recipient'}</option>
                          <option value="ANY">{isDe ? 'Überall' : 'Anywhere'}</option>
                          <option value="HAS_ATTACHMENT">{isDe ? 'Anhang' : 'Attachment'}</option>
                        </select>

                        {cond.field === 'HAS_ATTACHMENT' ? (
                          <select
                            value={cond.value || 'true'}
                            onChange={(e) =>
                              setRuleConditions((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, op: 'EQUALS', value: e.target.value } : c
                                )
                              )
                            }
                            className="px-2.5 py-2 rounded-xl border sm:col-span-2"
                            style={{
                              backgroundColor: 'var(--bg)',
                              borderColor: 'var(--outline)',
                              color: 'var(--text)',
                            }}
                          >
                            <option value="true">{isDe ? 'Hat Anhang' : 'Has attachment'}</option>
                            <option value="false">{isDe ? 'Kein Anhang' : 'No attachment'}</option>
                          </select>
                        ) : (
                          <>
                            <select
                              value={cond.op}
                              onChange={(e) =>
                                setRuleConditions((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, op: e.target.value as RuleOperator } : c
                                  )
                                )
                              }
                              className="px-2.5 py-2 rounded-xl border"
                              style={{
                                backgroundColor: 'var(--bg)',
                                borderColor: 'var(--outline)',
                                color: 'var(--text)',
                              }}
                            >
                              <option value="CONTAINS">{isDe ? 'enthält' : 'contains'}</option>
                              <option value="NOT_CONTAINS">
                                {isDe ? 'enthält nicht' : 'does not contain'}
                              </option>
                              <option value="EQUALS">{isDe ? 'ist genau' : 'equals'}</option>
                              <option value="STARTS_WITH">
                                {isDe ? 'beginnt mit' : 'starts with'}
                              </option>
                              <option value="ENDS_WITH">
                                {isDe ? 'endet mit' : 'ends with'}
                              </option>
                            </select>
                            <input
                              type="text"
                              placeholder={
                                isDe ? 'z. B. @post.ch oder Rechnung' : 'e.g. @domain.com or invoice'
                              }
                              value={cond.value}
                              onChange={(e) =>
                                setRuleConditions((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, value: e.target.value } : c
                                  )
                                )
                              }
                              className="px-3 py-2 rounded-xl border"
                              style={{
                                backgroundColor: 'var(--bg)',
                                borderColor: 'var(--outline)',
                                color: 'var(--text)',
                              }}
                            />
                          </>
                        )}

                        {ruleConditions.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRuleConditions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-2 rounded-xl border text-red-500 cursor-pointer"
                            style={{ borderColor: 'var(--outline)' }}
                            title={t('common.delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() =>
                        setRuleConditions((prev) => [
                          ...prev,
                          { field: 'SUBJECT', op: 'CONTAINS', value: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer"
                      style={{ borderColor: 'var(--outline)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {isDe
                          ? `+ Zusatz-Bedingung (${ruleLogic === 'AND' ? 'UND' : 'ODER'})`
                          : `+ Add condition (${ruleLogic})`}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 flex-wrap pt-1">
                    <Switch
                      checked={ruleMarkRead}
                      onChange={setRuleMarkRead}
                      label={t('settings.rule_mark_read')}
                    />
                    <Switch checked={ruleStar} onChange={setRuleStar} label={t('settings.rule_star')} />
                    <Switch checked={ruleMute} onChange={setRuleMute} label={t('settings.rule_mute')} />
                    <button
                      type="button"
                      onClick={async () => {
                        const valid = ruleConditions.filter(
                          (c) => c.field === 'HAS_ATTACHMENT' || c.value.trim().length > 0
                        );
                        if (valid.length === 0) {
                          onShowToast(
                            isDe
                              ? 'Bitte mindestens eine Bedingung ausfüllen.'
                              : 'Please fill in at least one condition.',
                            true
                          );
                          return;
                        }
                        const encoded = encodeStructuredRule({
                          logic: ruleLogic,
                          conditions: valid,
                        });
                        try {
                          const next = await window.tileApi.addFilterRule({
                            name:
                              ruleName.trim() ||
                              valid[0].value.trim() ||
                              (isDe ? 'Neue Regel' : 'New rule'),
                            keywordOrDomain: encoded,
                            targetFolder: ruleTarget,
                            markAsRead: ruleMarkRead,
                            starEmail: ruleStar,
                            mutePush: ruleMute,
                          });
                          onRefreshData(next);
                          setRuleName('');
                          setRuleConditions([{ field: 'SENDER', op: 'CONTAINS', value: '' }]);
                          setRuleMarkRead(false);
                          setRuleStar(false);
                          setRuleMute(false);
                          onShowToast(isDe ? 'Regel gespeichert & synchronisiert.' : 'Rule saved & synced.');
                        } catch (err) {
                          onShowToast(formatIpcError(err), true);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--primary)',
                        color: 'var(--on-primary)',
                      }}
                    >
                      {t('settings.rule_add')}
                    </button>
                  </div>
                </>
              )}

              {filterRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-3 rounded-xl border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold truncate">
                      {rule.name} → {t(`folder.${rule.targetFolder}`)}
                      {rule.matchCount > 0 ? ` (${rule.matchCount}×)` : ''}
                    </p>
                    <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {formatRuleSummary(rule.keywordOrDomain, isDe)}
                      {rule.markAsRead ? ` · ${isDe ? 'Gelesen' : 'Read'}` : ''}
                      {rule.starEmail ? ` · ${isDe ? 'Stern' : 'Star'}` : ''}
                      {rule.mutePush ? ` · ${isDe ? 'Stumm' : 'Mute'}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch
                      checked={rule.isEnabled}
                      onChange={async (en) => {
                        const next = await window.tileApi.toggleFilterRule(rule.id, en);
                        onRefreshData(next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await window.tileApi.deleteFilterRule(rule.id);
                        onRefreshData(next);
                      }}
                      className="p-1 text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'SECURITY' && (
          <SecurityCenterView
            settings={settings}
            ownKeyInfo={ownKeyInfo}
            trustedKeys={trustedKeys}
            onUpdateSettings={onUpdateSettings}
            onRefreshData={onRefreshData}
            onShowToast={onShowToast}
          />
        )}

        {section === 'GENERAL' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_general')}</h2>
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">{t('settings.general_theme')}</label>
                  <select
                    value={settings.themeMode}
                    onChange={(e) =>
                      void onUpdateSettings({ themeMode: e.target.value as ThemeMode })
                    }
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="SYSTEM">{t('settings.general_theme_system')}</option>
                    <option value="LIGHT">{t('settings.general_theme_light')}</option>
                    <option value="DARK">{t('settings.general_theme_dark')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.general_language')}
                  </label>
                  <select
                    value={settings.appLanguage}
                    onChange={(e) => {
                      const nextLang = e.target.value as AppLanguage;
                      setLanguage(nextLang);
                      void onUpdateSettings({ appLanguage: nextLang });
                    }}
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="de">Deutsch (DE)</option>
                    <option value="en">English (EN)</option>
                    <option value="sk">Slovenčina (SK)</option>
                    <option value="es">Español (ES)</option>
                    <option value="fr">Français (FR)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.general_reader_scale')}
                  </label>
                  <select
                    value={settings.readerTextScale}
                    onChange={(e) =>
                      void onUpdateSettings({
                        readerTextScale: e.target.value as ReaderTextScale,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="COMPACT">90%</option>
                    <option value="NORMAL">100%</option>
                    <option value="LARGE">115%</option>
                    <option value="XLARGE">130%</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {t('settings.general_undo_delay')} ({settings.undoSendDelaySeconds}s)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={settings.undoSendDelaySeconds}
                    onChange={(e) =>
                      void onUpdateSettings({
                        undoSendDelaySeconds: Math.max(0, Math.min(15, Number(e.target.value))),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                </div>
              </div>

              <Switch
                checked={settings.syncAllFolders}
                onChange={(v) => void onUpdateSettings({ syncAllFolders: v })}
                label={t('settings.general_sync_all_folders')}
              />
              <Switch
                checked={settings.compactListDensity}
                onChange={(v) => void onUpdateSettings({ compactListDensity: v })}
                label={t('settings.general_compact_list')}
              />
              <Switch
                checked={settings.showSenderAvatars}
                onChange={(v) => void onUpdateSettings({ showSenderAvatars: v })}
                label={t('settings.general_show_avatars')}
              />
              <Switch
                checked={settings.conversationThreadsEnabled}
                onChange={(v) => void onUpdateSettings({ conversationThreadsEnabled: v })}
                label={t('settings.general_threads')}
              />
              <Switch
                checked={settings.markAsReadOnOpen}
                onChange={(v) => void onUpdateSettings({ markAsReadOnOpen: v })}
                label={t('settings.general_mark_read')}
              />
              <Switch
                checked={settings.confirmBeforeDelete}
                onChange={(v) => void onUpdateSettings({ confirmBeforeDelete: v })}
                label={t('settings.general_confirm_delete')}
              />
              <Switch
                checked={settings.confirmBeforeSend}
                onChange={(v) => void onUpdateSettings({ confirmBeforeSend: v })}
                label={t('settings.general_confirm_send')}
              />
            </div>
          </div>
        )}

        {section === 'DEBUG' && (
          <div className="space-y-4 text-xs">
            <h2 className="text-base font-bold">{t('settings.cat_debug')}</h2>
            <div
              className="p-4 rounded-2xl border space-y-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <Switch
                checked={settings.debugModeEnabled}
                onChange={(v) => void onUpdateSettings({ debugModeEnabled: v })}
                label={t('settings.debug_mode')}
              />

              <div className="p-3 rounded-xl font-mono text-[11px] space-y-1" style={{ backgroundColor: 'var(--bg)' }}>
                <p className="font-bold font-sans text-xs mb-1">{t('settings.debug_system')}</p>
                <p>App: {systemInfo.appName} v{systemInfo.version} ({systemInfo.appId})</p>
                <p>OS: {systemInfo.platform} {systemInfo.arch} {systemInfo.osRelease}</p>
                <p>Session: {systemInfo.desktopEnv} / {systemInfo.sessionType}</p>
                <p>Runtime: Electron {systemInfo.electronVersion} · Node {systemInfo.nodeVersion}</p>
                <p>Keychain (safeStorage): {String(systemInfo.safeStorageAvailable)}</p>
                <p>
                  Counts: {systemInfo.accountCount} accounts, {systemInfo.emailCount} emails,{' '}
                  {systemInfo.calendarEventCount} events, {systemInfo.taskCount} tasks
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const report = await window.tileApi.buildDiagnosticsReport();
                    await window.tileApi.copyText(report);
                    onShowToast(t('settings.copy_diagnostics'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('settings.copy_diagnostics')}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.clearDiagnostics();
                    onRefreshData(next);
                  }}
                  className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {t('settings.debug_clear')}
                </button>
              </div>

              <div
                className="max-h-64 overflow-y-auto p-3 rounded-xl border font-mono text-[11px] space-y-1"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                {debugEvents.slice(0, 60).map((ev) => (
                  <div key={ev.id}>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {new Date(ev.timestamp).toISOString().slice(11, 19)}
                    </span>{' '}
                    <span className="font-bold">[{ev.category}]</span>{' '}
                    <span style={{ color: 'var(--primary)' }}>{ev.tag}</span>: {ev.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
