import type { EmailMessage, FilterRule, MailFolder, UserSettings } from './types';

export type RuleLogic = 'AND' | 'OR';

export type RuleField = 'SENDER' | 'RECIPIENT' | 'SUBJECT' | 'BODY' | 'ANY' | 'HAS_ATTACHMENT';

export type RuleOperator = 'CONTAINS' | 'NOT_CONTAINS' | 'EQUALS' | 'STARTS_WITH' | 'ENDS_WITH';

export interface RuleCondition {
  field: RuleField;
  op: RuleOperator;
  value: string;
}

export interface StructuredRuleSpec {
  logic: RuleLogic;
  conditions: RuleCondition[];
}

const RULE_V2_PREFIX = 'v2:';

export function encodeStructuredRule(spec: StructuredRuleSpec): string {
  const cleaned = spec.conditions
    .map((c) => ({
      field: c.field,
      op: c.op,
      value: c.value.trim(),
    }))
    .filter((c) => c.field === 'HAS_ATTACHMENT' || c.value.length > 0);
  return `${RULE_V2_PREFIX}${JSON.stringify({ logic: spec.logic, conditions: cleaned })}`;
}

export function parseStructuredRule(raw: string): StructuredRuleSpec | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(RULE_V2_PREFIX)) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(RULE_V2_PREFIX.length)) as Partial<StructuredRuleSpec>;
    const logic: RuleLogic = parsed.logic === 'OR' ? 'OR' : 'AND';
    const conditions = Array.isArray(parsed.conditions)
      ? parsed.conditions
          .filter((c): c is RuleCondition => Boolean(c && typeof c.field === 'string'))
          .map((c) => ({
            field: c.field,
            op: c.op || 'CONTAINS',
            value: String(c.value ?? ''),
          }))
      : [];
    if (conditions.length === 0) return null;
    return { logic, conditions };
  } catch {
    return null;
  }
}

export function formatRuleSummary(raw: string, isDe = true): string {
  const spec = parseStructuredRule(raw);
  if (!spec) return raw;
  const fieldLabel = (f: RuleField): string => {
    switch (f) {
      case 'SENDER':
        return isDe ? 'Absender' : 'Sender';
      case 'RECIPIENT':
        return isDe ? 'Empfänger' : 'Recipient';
      case 'SUBJECT':
        return isDe ? 'Betreff' : 'Subject';
      case 'BODY':
        return isDe ? 'Inhalt' : 'Body';
      case 'HAS_ATTACHMENT':
        return isDe ? 'Anhang' : 'Attachment';
      default:
        return isDe ? 'Überall' : 'Anywhere';
    }
  };
  const opLabel = (o: RuleOperator): string => {
    switch (o) {
      case 'NOT_CONTAINS':
        return isDe ? 'enthält nicht' : 'does not contain';
      case 'EQUALS':
        return isDe ? 'ist' : 'equals';
      case 'STARTS_WITH':
        return isDe ? 'beginnt mit' : 'starts with';
      case 'ENDS_WITH':
        return isDe ? 'endet mit' : 'ends with';
      default:
        return isDe ? 'enthält' : 'contains';
    }
  };
  const joiner = spec.logic === 'OR' ? (isDe ? ' ODER ' : ' OR ') : isDe ? ' UND ' : ' AND ';
  return spec.conditions
    .map((c) => {
      if (c.field === 'HAS_ATTACHMENT') {
        const want = c.value.toLowerCase() !== 'false';
        return want
          ? isDe
            ? 'Hat Anhang'
            : 'Has attachment'
          : isDe
            ? 'Kein Anhang'
            : 'No attachment';
      }
      return `${fieldLabel(c.field)} ${opLabel(c.op)} „${c.value}“`;
    })
    .join(joiner);
}

function evaluateCondition(email: EmailMessage, cond: RuleCondition, haystack: string): boolean {
  if (cond.field === 'HAS_ATTACHMENT') {
    const want = cond.value.toLowerCase() !== 'false';
    return email.hasAttachments === want;
  }
  const needle = cond.value.trim().toLowerCase();
  if (!needle) return false;

  let target = '';
  switch (cond.field) {
    case 'SENDER':
      target = `${email.senderName} ${email.senderEmail}`.toLowerCase();
      break;
    case 'RECIPIENT':
      target = `${email.recipients} ${email.cc}`.toLowerCase();
      break;
    case 'SUBJECT':
      target = email.subject.toLowerCase();
      break;
    case 'BODY':
      target = `${email.bodyPreview} ${email.bodyText.slice(0, 4000)}`.toLowerCase();
      break;
    case 'ANY':
    default:
      target = haystack;
      break;
  }

  switch (cond.op) {
    case 'NOT_CONTAINS':
      return !target.includes(needle);
    case 'EQUALS':
      return (
        target.trim() === needle ||
        (cond.field === 'SENDER' && email.senderEmail.trim().toLowerCase() === needle)
      );
    case 'STARTS_WITH':
      return (
        target.trim().startsWith(needle) ||
        (cond.field === 'SENDER' && email.senderEmail.trim().toLowerCase().startsWith(needle))
      );
    case 'ENDS_WITH':
      return (
        target.trim().endsWith(needle) ||
        (cond.field === 'SENDER' && email.senderEmail.trim().toLowerCase().endsWith(needle))
      );
    case 'CONTAINS':
    default:
      return target.includes(needle);
  }
}

export function matchesFilterRule(
  email: EmailMessage,
  rule: FilterRule,
  haystack?: string
): boolean {
  const hs =
    haystack ??
    [
      email.senderName.toLowerCase(),
      email.senderEmail.toLowerCase(),
      email.subject.toLowerCase(),
      email.bodyPreview.toLowerCase(),
      email.bodyText.slice(0, 1200).toLowerCase(),
    ].join(' ');

  const structured = parseStructuredRule(rule.keywordOrDomain);
  if (structured) {
    return structured.logic === 'OR'
      ? structured.conditions.some((c) => evaluateCondition(email, c, hs))
      : structured.conditions.every((c) => evaluateCondition(email, c, hs));
  }

  const needle = rule.keywordOrDomain.trim().toLowerCase();
  return Boolean(needle && hs.includes(needle));
}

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
  'rabattaktion',
  'sonderaktion',
  'sparaktion',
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

const PROTECTED_IMPORTANT_SIGNALS = [
  'zahlung im rückstand',
  'zahlungsrückstand',
  'in verzug',
  'zahlungsverzug',
  'zahlungserinnerung',
  'mahnung',
  'inkasso',
  'offene rechnung',
  'offener betrag',
  'fällige zahlung',
  'fälligkeit',
  'rechnung nr',
  'rechnungsnummer',
  'kontoauszug',
  'überweisung',
  'lastschrift fehlgeschlagen',
  'zahlung fehlgeschlagen',
  'payment overdue',
  'past due',
  'payment reminder',
  'payment failed',
  'unpaid invoice',
  'invoice #',
  'outstanding balance',
  'collection notice',
  'account suspended',
  'final notice',
  'letzte mahnung',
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
    if (matchesFilterRule(email, rule, haystack)) {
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

  const isProtectedImportant = PROTECTED_IMPORTANT_SIGNALS.some((sig) =>
    haystack.includes(sig)
  );
  if (isProtectedImportant) {
    return {
      targetFolder: email.folder,
      reason: null,
      markAsRead: false,
      starEmail: false,
      mutePush: false,
    };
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
