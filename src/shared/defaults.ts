import type {
  MailFontOption,
  PricingConfig,
  SubscriptionTier,
  TileSubscriptionPlanCode,
  TileUserProfile,
  UserSettings,
} from './types';

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  currency: 'CHF',
  plusMonthlyPrice: 3,
  plusYearlyPrice: 30,
  proMonthlyPrice: 5,
  proYearlyPrice: 50,
  discountActive: false,
  discountPercent: 0,
  discountLabel: '',
  discountCode: '',
  discountEndsAt: null,
  trialDays: 7,
};

export function isDiscountCurrentlyActive(pricing: PricingConfig, nowMs = Date.now()): boolean {
  if (!pricing.discountActive || pricing.discountPercent <= 0 || pricing.discountPercent >= 100) {
    return false;
  }
  if (pricing.discountEndsAt != null && pricing.discountEndsAt < nowMs) {
    return false;
  }
  return true;
}

function formatMoneyAmount(currency: string, amount: number): string {
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.005;
  const formatted = isWhole ? `${Math.round(amount)}.–` : amount.toFixed(2);
  return `${currency} ${formatted}`;
}

export function formatDynamicPlanPrice(
  planCode: TileSubscriptionPlanCode,
  pricing: PricingConfig,
  isDe = true
): { currentLabel: string; originalLabel: string | null; hasDiscount: boolean } {
  if (planCode === 'FREE') {
    return {
      currentLabel: isDe ? 'Kostenlos' : 'Free',
      originalLabel: null,
      hasDiscount: false,
    };
  }
  const period =
    planCode === 'PLUS_YEARLY' || planCode === 'PRO_YEARLY'
      ? isDe
        ? 'Jahr'
        : 'Year'
      : isDe
        ? 'Monat'
        : 'Month';
  const basePrice =
    planCode === 'PLUS_MONTHLY'
      ? pricing.plusMonthlyPrice
      : planCode === 'PLUS_YEARLY'
        ? pricing.plusYearlyPrice
        : planCode === 'PRO_MONTHLY'
          ? pricing.proMonthlyPrice
          : pricing.proYearlyPrice;

  const activeSale = isDiscountCurrentlyActive(pricing);
  if (activeSale) {
    const discounted = Math.max(
      0,
      Math.round(basePrice * (1 - pricing.discountPercent / 100) * 100) / 100
    );
    return {
      currentLabel: `${formatMoneyAmount(pricing.currency, discounted)} / ${period}`,
      originalLabel: `${formatMoneyAmount(pricing.currency, basePrice)} / ${period}`,
      hasDiscount: true,
    };
  }
  return {
    currentLabel: `${formatMoneyAmount(pricing.currency, basePrice)} / ${period}`,
    originalLabel: null,
    hasDiscount: false,
  };
}

export const PRO_WEEKLY_TOKEN_LIMIT = 100_000;

export interface OpenRouterQuickModel {
  label: string;
  modelId: string;
  provider: string;
}

export const DEFAULT_TILE_PRO_MODEL = 'anthropic/claude-haiku-5.5';

export const TILE_PRO_MODELS: readonly OpenRouterQuickModel[] = [
  { label: 'Claude Haiku 5.5 (Standard)', modelId: 'anthropic/claude-haiku-5.5', provider: 'Anthropic' },
  { label: 'Gemma 4 26B', modelId: 'google/gemma-4-26b-a4b-it', provider: 'Google' },
  { label: 'GPT-6 Luna', modelId: 'openai/gpt-6-luna', provider: 'OpenAI' },
  { label: 'Qwen 3.7 Flash', modelId: 'qwen/qwen3.7-flash', provider: 'Qwen' },
] as const;

export const OPENROUTER_QUICK_MODELS: readonly OpenRouterQuickModel[] = [
  { label: 'Claude', modelId: 'anthropic/claude-haiku-5.5', provider: 'Anthropic' },
  { label: 'ChatGPT', modelId: 'openai/gpt-6-luna', provider: 'OpenAI' },
  { label: 'Gemma', modelId: 'google/gemma-4-26b-a4b-it', provider: 'Google' },
  { label: 'Qwen', modelId: 'qwen/qwen3.7-flash', provider: 'Qwen' },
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
  SANS: {
    label: 'Sans-Serif (Modern)',
    cssFamily: "'Plus Jakarta Sans', 'Liberation Sans', Arial, Helvetica, sans-serif",
  },
  SERIF: {
    label: 'Georgia (Classic)',
    cssFamily: "Georgia, 'Liberation Serif', 'DejaVu Serif', 'Times New Roman', serif",
  },
  VERDANA: {
    label: 'Verdana (Clear)',
    cssFamily: "Verdana, 'DejaVu Sans', 'Bitstream Vera Sans', Geneva, sans-serif",
  },
  TAHOMA: {
    label: 'Tahoma (Compact)',
    cssFamily: "Tahoma, 'Cantarell', 'Noto Sans', 'Ubuntu', Geneva, sans-serif",
  },
  TREBUCHET: {
    label: 'Trebuchet (Elegant)',
    cssFamily: "'Trebuchet MS', 'URW Palladio L', 'Palatino Linotype', Palatino, serif",
  },
  MONO: {
    label: 'Monospace (Technical)',
    cssFamily: "'JetBrains Mono', 'DejaVu Sans Mono', 'Liberation Mono', 'Courier New', monospace",
  },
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
