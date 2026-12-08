export interface ParsedVoiceTask {
  title: string;
  dueDateMillis: number | null;
  isMyDay: boolean;
  isImportant: boolean;
}

const LEADING_PREFIXES = [
  /^(?:erstelle|erstell|neue|neuen|mach|füge|fuge|hinzufügen|notiere|merke|erinnere mich an|erinnere mich)\s+(?:eine\s+)?(?:aufgabe|todo|to-do|erinnerung|notiz)?\s*[:,-]?\s*/i,
  /^(?:aufgabe|todo|to-do|task|erinnerung)\s*[:,-]?\s*/i,
  /^(?:create|add|new|remind me to|remember to)\s+(?:a\s+)?(?:task|todo|to-do|reminder)?\s*[:,-]?\s*/i,
];

const IMPORTANT_REGEX = /\b(wichtig|dringend|eilig|hohe priorität|important|urgent|priorität hoch)\b/gi;
const EXPLICIT_DATE_REGEX = /\b(\d{1,2})\.(\d{1,2})\.(?:(\d{2,4}))?\b/;
const DAY_AFTER_TOMORROW_REGEX = /\b(übermorgen|uebermorgen|day after tomorrow|pasado mañana|pozajtra|après-demain)\b/i;
const TOMORROW_REGEX = /\b(morgen|tomorrow|mañana|zajtra|demain)\b/i;
const TODAY_REGEX = /\b(heute|today|hoy|dnes|aujourd'hui)\b/i;
const EXPLICIT_COLON_TIME_REGEX = /(?:um|at|à|a las|o)?\s*\b([01]?\d|2[0-3]):([0-5]\d)\s*(?:uhr|h)?\b/i;
const EXPLICIT_UHR_TIME_REGEX = /(?:um\s+)?\b([01]?\d|2[0-3])\s*uhr\b/i;
const AT_HOUR_REGEX = /\b(?:um|at|à|a las)\s+([01]?\d|2[0-3])\b/i;

/**
 * Parses natural-language task strings (German & English) into structured title, due date, and priority.
 */
export function parseQuickTaskCommand(
  raw: string,
  nowMillis: number = Date.now()
): ParsedVoiceTask {
  let text = raw.trim().replace(/\s+/g, ' ');
  if (!text) {
    return { title: '', dueDateMillis: null, isMyDay: false, isImportant: false };
  }

  for (const prefix of LEADING_PREFIXES) {
    text = text.replace(prefix, '').trim();
  }

  let isImportant = false;
  if (IMPORTANT_REGEX.test(text)) {
    isImportant = true;
    text = text.replace(IMPORTANT_REGEX, ' ');
  }

  const cal = new Date(nowMillis);
  let hasDate = false;
  let isMyDay = false;

  const dateMatch = text.match(EXPLICIT_DATE_REGEX);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const yearRaw = dateMatch[3] ? Number(dateMatch[3]) : null;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const targetYear =
        yearRaw === null ? cal.getFullYear() : yearRaw < 100 ? 2000 + yearRaw : yearRaw;
      cal.setFullYear(targetYear, month - 1, day);
      hasDate = true;
      text = text.replace(dateMatch[0], ' ').replace(/\bam\s*$/i, '');
    }
  }

  if (!hasDate && DAY_AFTER_TOMORROW_REGEX.test(text)) {
    cal.setDate(cal.getDate() + 2);
    hasDate = true;
    text = text.replace(DAY_AFTER_TOMORROW_REGEX, ' ');
  } else if (!hasDate && TOMORROW_REGEX.test(text)) {
    cal.setDate(cal.getDate() + 1);
    hasDate = true;
    text = text.replace(TOMORROW_REGEX, ' ');
  } else if (!hasDate && TODAY_REGEX.test(text)) {
    hasDate = true;
    isMyDay = true;
    text = text.replace(TODAY_REGEX, ' ');
  }

  let hour: number | null = null;
  let minute = 0;

  const colonMatch = text.match(EXPLICIT_COLON_TIME_REGEX);
  if (colonMatch) {
    hour = Number(colonMatch[1]);
    minute = Number(colonMatch[2] || 0);
    text = text.replace(colonMatch[0], ' ');
  } else {
    const uhrMatch = text.match(EXPLICIT_UHR_TIME_REGEX);
    if (uhrMatch) {
      hour = Number(uhrMatch[1]);
      text = text.replace(uhrMatch[0], ' ');
    } else {
      const atMatch = text.match(AT_HOUR_REGEX);
      if (atMatch) {
        hour = Number(atMatch[1]);
        text = text.replace(atMatch[0], ' ');
      }
    }
  }

  if (hour === null) {
    const lower = text.toLowerCase();
    if (lower.includes('morgens') || lower.includes('früh') || lower.includes('morning')) {
      hour = 8;
      text = text.replace(/\b(morgens|früh|in the morning|morning)\b/i, ' ');
    } else if (lower.includes('mittags') || lower.includes('noon')) {
      hour = 12;
      text = text.replace(/\b(mittags|at noon|noon)\b/i, ' ');
    } else if (lower.includes('nachmittags') || lower.includes('afternoon')) {
      hour = 15;
      text = text.replace(/\b(nachmittags|in the afternoon|afternoon)\b/i, ' ');
    } else if (lower.includes('abends') || lower.includes('evening')) {
      hour = 19;
      text = text.replace(/\b(abends|in the evening|evening)\b/i, ' ');
    }
  }

  let dueDateMillis: number | null = null;
  if (hasDate || hour !== null) {
    const h = Math.max(0, Math.min(23, hour ?? 9));
    const m = Math.max(0, Math.min(59, minute));
    cal.setHours(h, m, 0, 0);
    if (!hasDate && cal.getTime() <= nowMillis) {
      cal.setDate(cal.getDate() + 1);
    } else if (!hasDate) {
      isMyDay = true;
    }
    dueDateMillis = cal.getTime();
  }

  const cleanedTitle = text
    .replace(/\b(am|um|bis|für|fuer|at|on|by)\s*$/i, '')
    .replace(/^[,.:;\-\s]+|[,.:;\-\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const finalTitle = cleanedTitle
    ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1)
    : raw.trim();

  return {
    title: finalTitle,
    dueDateMillis,
    isMyDay,
    isImportant,
  };
}
