import type {
  MailFontOption,
  SubscriptionTier,
  TileSubscriptionPlanCode,
  TileUserProfile,
  UserSettings,
} from './types';

export const PRO_WEEKLY_TOKEN_LIMIT = 100_000;

export interface OpenRouterQuickModel {
  label: string;
  modelId: string;
  provider: string;
}

export const OPENROUTER_QUICK_MODELS: readonly OpenRouterQuickModel[] = [
  { label: 'Claude', modelId: 'anthropic/claude-sonnet-4', provider: 'Anthropic' },
  { label: 'ChatGPT', modelId: 'openai/gpt-4o-mini', provider: 'OpenAI' },
  { label: 'DeepSeek', modelId: 'deepseek/deepseek-chat-v3-0324', provider: 'DeepSeek' },
  { label: 'Gemini', modelId: 'google/gemini-2.5-flash', provider: 'Google' },
] as const;

export interface SubscriptionPlanMeta {
  code: TileSubscriptionPlanCode;
  tier: SubscriptionTier;
  title: string;
  priceLabel: string;
  subtitleDe: string;
  subtitleEn: string;
}

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlanMeta[] = [
  {
    code: 'FREE',
    tier: 'STANDARD',
    title: 'TiLe Standard',
    priceLabel: 'Kostenlos / Free',
    subtitleDe:
      'Unbegrenzte Konten, Konversationen, Push, HTML-Editor & Foto-Scan (ohne KI, Kalender, Sortieren & Aufgaben)',
    subtitleEn:
      'Unlimited accounts, conversations, push, HTML editor & photo scan (no AI, calendar, auto-sort, or tasks)',
  },
  {
    code: 'PLUS_MONTHLY',
    tier: 'PLUS',
    title: 'TiLe Plus (Monatlich)',
    priceLabel: 'CHF 3.– / Monat',
    subtitleDe:
      'Kalender, Auto-Sortieren, Tagesbericht, Basic KI-Einstellungen & eigener OpenRouter API-Key (Claude, ChatGPT, DeepSeek, Gemini)',
    subtitleEn:
      'Calendar, auto-sort, daily digest, basic AI settings & own OpenRouter API key (Claude, ChatGPT, DeepSeek, Gemini)',
  },
  {
    code: 'PLUS_YEARLY',
    tier: 'PLUS',
    title: 'TiLe Plus (Jährlich)',
    priceLabel: 'CHF 30.– / Jahr',
    subtitleDe:
      '2 Monate gratis · Kalender, Sortieren, Bericht & OpenRouter BYOK (Claude, ChatGPT, DeepSeek, Gemini)',
    subtitleEn:
      '2 months free · Calendar, auto-sort, digest & OpenRouter BYOK (Claude, ChatGPT, DeepSeek, Gemini)',
  },
  {
    code: 'PRO_MONTHLY',
    tier: 'PRO',
    title: 'TiLe Pro (Monatlich)',
    priceLabel: 'CHF 5.– / Monat',
    subtitleDe:
      "Alles aus Plus + TiLe KI-API (100'000 Input/Output-Tokens/Woche), Aufgaben & erweiterte KI-Einstellungen",
    subtitleEn:
      'Everything in Plus + TiLe AI API (100,000 input/output tokens/week), tasks & advanced AI settings',
  },
  {
    code: 'PRO_YEARLY',
    tier: 'PRO',
    title: 'TiLe Pro (Jährlich)',
    priceLabel: 'CHF 50.– / Jahr',
    subtitleDe:
      "2 Monate gratis · Alles aus Plus + TiLe KI-API (100'000 Tokens/Woche), Aufgaben & erweiterte KI-Einstellungen",
    subtitleEn:
      '2 months free · Everything in Plus + TiLe AI API (100,000 tokens/week), tasks & advanced AI settings',
  },
] as const;

export function planCodeToTier(code: string | null | undefined): SubscriptionTier {
  switch (code) {
    case 'PLUS_MONTHLY':
    case 'PLUS_YEARLY':
      return 'PLUS';
    case 'PRO_MONTHLY':
    case 'PRO_YEARLY':
      return 'PRO';
    default:
      return 'STANDARD';
  }
}

export function getSubscriptionTierFromProfile(
  profile: TileUserProfile | null,
  nowMs = Date.now()
): SubscriptionTier {
  if (!profile) return 'STANDARD';
  if (profile.planExpiresAt != null && profile.planExpiresAt < nowMs) {
    return 'STANDARD';
  }
  if (profile.subscriptionStatus && profile.subscriptionStatus !== 'ACTIVE' && profile.subscriptionStatus !== 'TRIALING') {
    return 'STANDARD';
  }
  return planCodeToTier(profile.plan);
}

export function getCurrentIsoWeekKey(now = new Date()): string {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export const APP_ID = 'io.github.doctorxch.TiLeDesktop';
export const APP_NAME = 'TiLe Desktop';
export const APP_VERSION = '1.0.0';
export const APP_AUTHOR = 'Martin Kurka (DoctorxCH)';
export const GITHUB_REPO_URL = 'https://github.com/DoctorxCH/TiLe-Desktop';
export const ISSUES_URL = 'https://github.com/DoctorxCH/TiLe-Desktop/issues';
export const DONATE_URL = 'https://buymeacoffee.com/doctorxch';

export const ACCOUNT_ACCENT_COLORS = [
  '#0F52BA',
  '#0D9488',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0284C7',
] as const;

export const MAIL_FONT_FAMILIES: Record<MailFontOption, { label: string; cssFamily: string }> = {
  SANS: { label: 'Sans-Serif (Modern)', cssFamily: 'Arial, Helvetica, sans-serif' },
  SERIF: { label: 'Georgia (Classic)', cssFamily: "Georgia, 'Times New Roman', serif" },
  VERDANA: { label: 'Verdana (Clear)', cssFamily: 'Verdana, Geneva, sans-serif' },
  TAHOMA: { label: 'Tahoma (Compact)', cssFamily: 'Tahoma, Geneva, sans-serif' },
  TREBUCHET: { label: 'Trebuchet (Elegant)', cssFamily: "'Trebuchet MS', Helvetica, sans-serif" },
  MONO: { label: 'Monospace (Technical)', cssFamily: "'Courier New', Courier, monospace" },
};

export const READER_SCALE_PERCENT: Record<UserSettings['readerTextScale'], number> = {
  COMPACT: 90,
  NORMAL: 100,
  LARGE: 115,
  XLARGE: 130,
};

export const AI_OUTPUT_MAX_TOKENS: Record<UserSettings['aiOutputLength'], number> = {
  SHORT: 512,
  MEDIUM: 1536,
  DETAILED: 3072,
};

export const DEFAULT_AI_PROMPTS = {
  GLOBAL_SYSTEM_PROMPT:
    'You are a precise, professional multilingual email AI assistant inside TiLe Desktop. Automatically detect the language of the email (e.g. German, English, Spanish, Slovak, French) and respond clearly, politely, and concisely without filler.',
  SUMMARY_PROMPT:
    'Summarize the email concisely and clearly (max 4 bullet points: core message, key facts/dates, and action needed if any).',
  REPLY_PROMPT:
    'Draft polite, practical reply suggestions in the exact same language and matching the tone of the original email (without signature).',
  TASK_PROMPT:
    'Extract only concrete, actionable tasks (reply requested, invoice payment, deadline/appointment, document delivery). Ignore pure ads or newsletters.',
  DIGEST_PROMPT:
    'Create a clear daily executive summary in 3-5 sentences highlighting the most important action items and key updates.',
} as const;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  onboardingCompleted: false,
  isOutlookConnected: false,
  outlookEmail: '',
  outlookDisplayName: '',
  outlookSignature: '',
  outlookAccentColorIndex: 0,
  outlookClientId: '',
  lastSyncTimestamp: 0,

  signatureEnabled: true,
  signatureText: 'Best regards\nSent with TiLe Desktop',
  includeSignatureOnReplies: true,

  sendAsHtml: true,
  defaultFont: 'SANS',
  defaultFontSizePx: 15,
  defaultTextColorHex: '#1E293B',
  defaultHighlightColorHex: 'transparent',
  defaultLineHeight: '1.55',

  autoSortEnabled: true,
  autoMoveSpam: true,
  autoMoveOffers: true,
  autoMoveNewsletter: true,
  useAiClassification: false,

  encryptByDefault: false,
  autoDecryptIncoming: true,
  blockRemoteImages: false,

  mailPushEnabled: true,
  imapIdleEnabled: true,
  notificationSoundEnabled: true,
  notificationPreviewMode: 'FULL',
  notificationInboxOnly: true,
  quietHoursEnabled: false,
  quietHoursStartHour: 22,
  quietHoursEndHour: 7,
  vipSendersCsv: '',
  vipBypassQuietHours: true,

  syncMaxMessages: 100,
  syncAllFolders: true,

  dailyReportEnabled: true,
  dailyReportHour: 20,
  dailyReportMinute: 0,
  dailyReportPushNotification: true,

  defaultAiTone: 'PROFESSIONAL',
  aiAutoProofreadHint: true,
  aiProvider: 'BYOK_GEMINI',
  byokBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  hasByokApiKey: false,
  byokModelName: 'gemini-2.5-flash',
  aiTemperature: 0.4,
  aiOutputLength: 'MEDIUM',
  aiGlobalSystemPrompt: DEFAULT_AI_PROMPTS.GLOBAL_SYSTEM_PROMPT,
  aiSummaryPrompt: DEFAULT_AI_PROMPTS.SUMMARY_PROMPT,
  aiReplyPrompt: DEFAULT_AI_PROMPTS.REPLY_PROMPT,
  aiTaskPrompt: DEFAULT_AI_PROMPTS.TASK_PROMPT,
  aiDigestPrompt: DEFAULT_AI_PROMPTS.DIGEST_PROMPT,
  aiAutoExtractTasks: false,
  aiLanguageMode: 'AUTO_MAIL',
  weeklyAiTokensUsed: 0,
  weeklyAiTokensWeekKey: '',

  appLanguage: 'de',
  themeMode: 'SYSTEM',
  syncIntervalMinutes: 5,
  readerTextScale: 'NORMAL',
  compactListDensity: false,
  showSenderAvatars: true,
  conversationThreadsEnabled: true,
  undoSendDelaySeconds: 5,
  markAsReadOnOpen: true,
  confirmBeforeDelete: true,
  confirmBeforeSend: false,
  swipeLeftAction: 'DELETE',
  swipeRightAction: 'ARCHIVE',
  debugModeEnabled: false,
};

export function parseVipSenders(csv: string): string[] {
  return Array.from(
    new Set(
      csv
        .split(/[,;\n]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0)
    )
  );
}

export function isVipSender(emailAddress: string, csv: string): boolean {
  const clean = emailAddress.trim().toLowerCase();
  if (!clean) return false;
  return parseVipSenders(csv).some(
    (vip) => clean === vip || clean.endsWith(`@${vip}`) || clean.includes(vip)
  );
}
