import type { EmailMessage, FilterRule, MailFolder, UserSettings } from './types';

export interface ClassificationResult {
  targetFolder: MailFolder;
  reason: string | null;
  matchedRuleId?: number;
  markAsRead: boolean;
  starEmail: boolean;
  mutePush: boolean;
}

const SPAM_SIGNALS = [
  'sie haben gewonnen',
  'lotterie',
  'gewinnspiel-auszahlung',
  'konto gesperrt',
  'sofort verifizieren',
  'dringende kontosperrung',
  'passwort läuft heute ab',
  'crypto doubling',
  'bitcoin verdoppeln',
  'erbschaft millionen',
  'sofort überweisen',
  'phishing',
  'click here immediately',
  'act now limited',
  'viagra',
  'casino bonus 500%',
  'unclaimed prize',
  'urgent wire transfer',
];

const OFFER_SIGNALS = [
  'rabatt',
  '% sparen',
  '% rabatt',
  'gutschein',
  'gutscheincode',
  'sonderangebot',
  'angebot des tages',
  'black friday',
  'cyber monday',
  'flash sale',
  'sommerschlussverkauf',
  'exklusiv für sie',
  'nur heute',
  'sparen sie',
  'deal',
  'promo',
  'aktion',
  'versandkostenfrei',
  'preisvorteil',
  'reduziert',
  'sale',
  'discount',
  'coupon',
];

const NEWSLETTER_SIGNALS = [
  'newsletter',
  'abbestellen',
  'unsubscribe',
  'wöchentliche ausgabe',
  'monatsrückblick',
  'digest',
  'weekly roundup',
  'briefing',
  'substack',
  'mailchimp',
  'sendinblue',
  'kleiner überblick',
  'neuigkeiten aus',
  'im browser ansehen',
  'view in browser',
  'aktualisierungen abonnieren',
  'kündigen sie ihr abonnement',
  'ausgabe #',
];

const PROTECTED_FOLDERS: ReadonlySet<MailFolder> = new Set([
  'SENT',
  'DRAFTS',
  'TRASH',
  'ARCHIVE',
]);

/**
 * Classifies an incoming email against user filter rules and heuristic spam/offers/newsletter signals.
 */
export function classifyEmail(
  email: EmailMessage,
  settings: UserSettings,
  customRules: FilterRule[]
): ClassificationResult {
  if (!settings.autoSortEnabled) {
    return {
      targetFolder: email.folder,
      reason: null,
      markAsRead: false,
      starEmail: false,
      mutePush: false,
    };
  }

  if (PROTECTED_FOLDERS.has(email.folder)) {
    return {
      targetFolder: email.folder,
      reason: null,
      markAsRead: false,
      starEmail: false,
      mutePush: false,
    };
  }

  const haystack = [
    email.senderName.toLowerCase(),
    email.senderEmail.toLowerCase(),
    email.subject.toLowerCase(),
    email.bodyPreview.toLowerCase(),
    email.bodyText.slice(0, 1200).toLowerCase(),
  ].join(' ');

  for (const rule of customRules) {
    if (!rule.isEnabled) continue;
    const needle = rule.keywordOrDomain.trim().toLowerCase();
    if (needle && haystack.includes(needle)) {
      return {
        targetFolder: rule.targetFolder,
        reason: rule.isBlacklist
          ? `Blocked sender: ${rule.keywordOrDomain}`
          : `Rule: ${rule.name}`,
        matchedRuleId: rule.id,
        markAsRead: rule.markAsRead,
        starEmail: rule.starEmail,
        mutePush: rule.mutePush || rule.isBlacklist,
      };
    }
  }

  if (settings.autoMoveSpam) {
    const hit = SPAM_SIGNALS.find((sig) => haystack.includes(sig));
    if (hit) {
      return {
        targetFolder: 'SPAM',
        reason: `Auto-detected spam (${hit})`,
        markAsRead: false,
        starEmail: false,
        mutePush: false,
      };
    }
  }

  if (settings.autoMoveOffers) {
    const hit = OFFER_SIGNALS.find((sig) => haystack.includes(sig));
    if (hit) {
      return {
        targetFolder: 'OFFERS',
        reason: `Auto-sorted to Offers (${hit})`,
        markAsRead: false,
        starEmail: false,
        mutePush: false,
      };
    }
  }

  if (settings.autoMoveNewsletter) {
    const hit = NEWSLETTER_SIGNALS.find((sig) => haystack.includes(sig));
    const senderLower = email.senderEmail.toLowerCase();
    if (hit || senderLower.startsWith('newsletter@') || senderLower.startsWith('news@')) {
      return {
        targetFolder: 'NEWSLETTER',
        reason: `Auto-sorted to Newsletter (${hit ?? 'sender'})`,
        markAsRead: false,
        starEmail: false,
        mutePush: false,
      };
    }
  }

  return {
    targetFolder: email.folder,
    reason: email.classificationReason,
    markAsRead: false,
    starEmail: false,
    mutePush: false,
  };
}
