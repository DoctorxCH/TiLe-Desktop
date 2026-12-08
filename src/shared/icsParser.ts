import type { EmailAttachment, TaskRecurrence } from './types';

export interface CalendarInviteEvent {
  uid: string;
  title: string;
  startMillis: number | null;
  endMillis: number | null;
  location: string;
  organizerEmail: string;
  organizerName: string;
  description: string;
  attachmentName: string;
  isAllDay: boolean;
  timeZoneId: string | null;
}

export interface ParsedIcsEvent {
  uid: string;
  title: string;
  description: string;
  location: string;
  startMillis: number;
  endMillis: number;
  isAllDay: boolean;
  organizer: string;
  attendeesCsv: string;
  recurrence: TaskRecurrence;
}

const WINDOWS_TO_IANA_TZ: Record<string, string> = {
  'w. europe standard time': 'Europe/Berlin',
  'central europe standard time': 'Europe/Budapest',
  'central european standard time': 'Europe/Warsaw',
  'romance standard time': 'Europe/Paris',
  'gmt standard time': 'Europe/London',
  'greenwich standard time': 'Atlantic/Reykjavik',
  'e. europe standard time': 'Europe/Chisinau',
  'gtb standard time': 'Europe/Bucharest',
  'fle standard time': 'Europe/Kiev',
  'russian standard time': 'Europe/Moscow',
  'turkey standard time': 'Europe/Istanbul',
  utc: 'UTC',
  'coordinated universal time': 'UTC',
  'eastern standard time': 'America/New_York',
  'us eastern standard time': 'America/Indiana/Indianapolis',
  'central standard time': 'America/Chicago',
  'mountain standard time': 'America/Denver',
  'us mountain standard time': 'America/Phoenix',
  'pacific standard time': 'America/Los_Angeles',
  'alaskan standard time': 'America/Anchorage',
  'hawaiian standard time': 'Pacific/Honolulu',
  'atlantic standard time': 'America/Halifax',
  'newfoundland standard time': 'America/St_Johns',
  'india standard time': 'Asia/Kolkata',
  'china standard time': 'Asia/Shanghai',
  'tokyo standard time': 'Asia/Tokyo',
  'korea standard time': 'Asia/Seoul',
  'singapore standard time': 'Asia/Singapore',
  'aus eastern standard time': 'Australia/Sydney',
  'new zealand standard time': 'Pacific/Auckland',
  'arabian standard time': 'Asia/Dubai',
  'israel standard time': 'Asia/Jerusalem',
};

const TZID_REGEX = /TZID=(?:"([^"]+)"|([^;:]+))/i;
const CN_REGEX = /CN="?([^;"]+)"?/i;

export function extractTzId(keyPart: string): string | null {
  const m = keyPart.match(TZID_REGEX);
  if (!m) return null;
  const val = (m[1] || m[2] || '').trim();
  return val || null;
}

export function resolveIanaTimeZone(tzId: string | null | undefined): string | null {
  if (!tzId) return null;
  const clean = tzId.trim().replace(/^"+|"+$/g, '');
  if (!clean) return null;

  const mapped = WINDOWS_TO_IANA_TZ[clean.toLowerCase()];
  if (mapped) return mapped;

  const normalized = clean.includes('mozilla.org/')
    ? clean.split('mozilla.org/').pop()?.replace(/^[^/]+\//, '') ?? clean
    : clean;

  if (/^(utc|gmt|z)$/i.test(normalized)) return 'UTC';

  try {
    Intl.DateTimeFormat(undefined, { timeZone: normalized });
    return normalized;
  } catch {
    return null;
  }
}

export function unfoldIcs(rawIcs: string): string {
  return rawIcs
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .replace(/\r\n/g, '\n');
}

export function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function getTimeZoneOffsetMs(dateUtc: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(dateUtc);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hour = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      hour,
      get('minute'),
      get('second')
    );
    return asUtc - dateUtc.getTime();
  } catch {
    return 0;
  }
}

export function parseIcsDate(raw: string, tzId?: string | null): number | null {
  const clean = raw.trim();
  if (!clean) return null;

  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, mo, d, h, mi, s] = utcMatch;
    return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  }

  const localDtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localDtMatch) {
    const [, y, mo, d, h, mi, s] = localDtMatch;
    const iana = resolveIanaTimeZone(tzId);
    if (iana) {
      const approxUtc = new Date(
        Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))
      );
      const offset = getTimeZoneOffsetMs(approxUtc, iana);
      return approxUtc.getTime() - offset;
    }
    return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)).getTime();
  }

  const dateOnlyMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, mo, d] = dateOnlyMatch;
    return new Date(Number(y), Number(mo) - 1, Number(d), 0, 0, 0).getTime();
  }

  return null;
}

export function parseIcsText(rawIcs: string, fileName = 'invite.ics'): CalendarInviteEvent | null {
  const normalized = unfoldIcs(rawIcs);
  const lines = normalized.split('\n');
  let inEvent = false;
  let uid = '';
  let summary = '';
  let dtStart: number | null = null;
  let dtEnd: number | null = null;
  let isAllDay = false;
  let detectedTzId: string | null = null;
  let location = '';
  let organizerEmail = '';
  let organizerName = '';
  let description = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      inEvent = true;
      continue;
    }
    if (/^END:VEVENT$/i.test(trimmed)) {
      break;
    }
    if (!inEvent) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const keyPart = trimmed.slice(0, colonIdx);
    const keyUpper = keyPart.split(';')[0].toUpperCase();
    const tzId = extractTzId(keyPart);
    const value = unescapeIcsText(trimmed.slice(colonIdx + 1));

    switch (keyUpper) {
      case 'UID':
        uid = value;
        break;
      case 'SUMMARY':
        summary = value;
        break;
      case 'LOCATION':
        location = value;
        break;
      case 'DESCRIPTION':
        description = value;
        break;
      case 'DTSTART':
        if (/VALUE=DATE/i.test(keyPart) || value.length === 8) {
          isAllDay = true;
        }
        if (tzId) detectedTzId = resolveIanaTimeZone(tzId) ?? tzId;
        dtStart = parseIcsDate(value, tzId);
        break;
      case 'DTEND':
        dtEnd = parseIcsDate(value, tzId);
        break;
      case 'ORGANIZER': {
        organizerEmail = value.replace(/^mailto:/i, '').trim();
        const cnMatch = keyPart.match(CN_REGEX);
        organizerName = cnMatch?.[1]?.trim() ?? '';
        break;
      }
      default:
        break;
    }
  }

  if (!summary && dtStart === null) return null;
  const defaultDuration = isAllDay ? 86_400_000 : 3_600_000;
  return {
    uid,
    title: summary || 'Calendar Invite',
    startMillis: dtStart,
    endMillis:
      dtEnd !== null && (dtStart === null || dtEnd > dtStart)
        ? dtEnd
        : dtStart !== null
          ? dtStart + defaultDuration
          : null,
    location,
    organizerEmail,
    organizerName: organizerName || organizerEmail.split('@')[0] || '',
    description: description.slice(0, 600),
    attachmentName: fileName,
    isAllDay,
    timeZoneId: detectedTzId,
  };
}

export function extractInviteFromAttachments(
  attachments: EmailAttachment[]
): CalendarInviteEvent | null {
  const icsAtt = attachments.find(
    (att) =>
      att.fileName.toLowerCase().endsWith('.ics') ||
      att.mimeType.toLowerCase().includes('calendar')
  );
  if (!icsAtt?.contentBase64) return null;
  try {
    const binary =
      typeof Buffer !== 'undefined'
        ? Buffer.from(icsAtt.contentBase64, 'base64').toString('utf8')
        : new TextDecoder().decode(
            Uint8Array.from(atob(icsAtt.contentBase64), (c) => c.charCodeAt(0))
          );
    return parseIcsText(binary, icsAtt.fileName);
  } catch {
    return null;
  }
}

export function parseAllVEvents(rawIcs: string): ParsedIcsEvent[] {
  const normalized = unfoldIcs(rawIcs);
  const results: ParsedIcsEvent[] = [];

  let inEvent = false;
  let uid = '';
  let summary = '';
  let description = '';
  let location = '';
  let dtStart: number | null = null;
  let dtEnd: number | null = null;
  let isAllDay = false;
  let organizer = '';
  const attendees: string[] = [];
  let recurrence: TaskRecurrence = 'NONE';

  const reset = () => {
    uid = '';
    summary = '';
    description = '';
    location = '';
    dtStart = null;
    dtEnd = null;
    isAllDay = false;
    organizer = '';
    attendees.length = 0;
    recurrence = 'NONE';
  };

  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      reset();
      inEvent = true;
      continue;
    }
    if (/^END:VEVENT$/i.test(trimmed)) {
      inEvent = false;
      if (dtStart !== null) {
        const defaultDur = isAllDay ? 86_400_000 : 3_600_000;
        const end = dtEnd !== null && dtEnd > dtStart ? dtEnd : dtStart + defaultDur;
        results.push({
          uid: uid || `${summary}_${dtStart}`,
          title: summary || '(Untitled)',
          description: description.slice(0, 600),
          location,
          startMillis: dtStart,
          endMillis: end,
          isAllDay,
          organizer,
          attendeesCsv: Array.from(new Set(attendees)).join(', '),
          recurrence,
        });
      }
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const keyPart = trimmed.slice(0, colonIdx);
    const keyUpper = keyPart.split(';')[0].toUpperCase();
    const tzId = extractTzId(keyPart);
    const value = unescapeIcsText(trimmed.slice(colonIdx + 1));

    switch (keyUpper) {
      case 'UID':
        uid = value;
        break;
      case 'SUMMARY':
        summary = value;
        break;
      case 'LOCATION':
        location = value;
        break;
      case 'DESCRIPTION':
        description = value;
        break;
      case 'DTSTART':
        if (/VALUE=DATE/i.test(keyPart) || value.length === 8) {
          isAllDay = true;
        }
        dtStart = parseIcsDate(value, tzId);
        break;
      case 'DTEND':
        dtEnd = parseIcsDate(value, tzId);
        break;
      case 'ORGANIZER':
        organizer = value.replace(/^mailto:/i, '').trim();
        break;
      case 'ATTENDEE': {
        const addr = value.replace(/^mailto:/i, '').trim();
        if (addr.includes('@')) attendees.push(addr);
        break;
      }
      case 'RRULE':
        if (/FREQ=DAILY/i.test(value)) recurrence = 'DAILY';
        else if (/FREQ=WEEKLY/i.test(value)) recurrence = 'WEEKLY';
        else if (/FREQ=MONTHLY/i.test(value)) recurrence = 'MONTHLY';
        else recurrence = 'NONE';
        break;
      default:
        break;
    }
  }

  return results;
}
