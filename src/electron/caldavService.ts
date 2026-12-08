import { parseAllVEvents } from '../shared/icsParser';
import type {
  CalendarSourceInput,
  CalendarSourceTestResult,
  CalendarSourceType,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { StoredCalendarSourceRow, TileDatabase } from './database';
import { diagnostics } from './diagnostics';

function formatCalDavUtc(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function normalizeFeedUrl(raw: string): string {
  return raw.trim().replace(/^webcals?:\/\//i, 'https://');
}

function buildBasicAuth(username: string, password: string): string | undefined {
  if (!username.trim()) return undefined;
  return `Basic ${Buffer.from(`${username.trim()}:${password}`, 'utf8').toString('base64')}`;
}

function extractTagHref(xml: string, tagName: string): string | null {
  const re = new RegExp(
    `<(?:[a-z0-9_-]+:)?${tagName}[^>]*>[\\s\\S]*?<(?:[a-z0-9_-]+:)?href[^>]*>([^<]+)<\\/(?:[a-z0-9_-]+:)?href>`,
    'i'
  );
  const m = xml.match(re);
  return m?.[1]?.trim() ?? null;
}

function extractCalendarCollectionHrefs(xml: string): string[] {
  const respRe = /<(?:[a-z0-9_-]+:)?response[^>]*>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?response>/gi;
  const hrefRe = /<(?:[a-z0-9_-]+:)?href[^>]*>([^<]+)<\/(?:[a-z0-9_-]+:)?href>/i;
  const res: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = respRe.exec(xml)) !== null) {
    const block = match[1];
    if (/<(?:[a-z0-9_-]+:)?calendar\s*\/?>/i.test(block)) {
      const href = block.match(hrefRe)?.[1]?.trim();
      if (href) res.push(href);
    }
  }
  return res;
}

function extractCalendarDataBlocks(xml: string): string[] {
  const re =
    /<(?:[a-z0-9_-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?calendar-data>/gi;
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const clean = match[1]
      .replace(/<!\[CDATA\[/g, '')
      .replace(/\]\]>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#13;/g, '\r')
      .replace(/&#10;/g, '\n')
      .trim();
    if (/BEGIN:VEVENT/i.test(clean)) {
      blocks.push(clean);
    }
  }
  return blocks;
}

export class CalDavService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;

  constructor(db: TileDatabase, crypto: CryptoManager) {
    this.db = db;
    this.crypto = crypto;
  }

  private async propfind(
    url: string,
    authHeader: string | undefined,
    depth: string,
    body: string
  ): Promise<string | null> {
    try {
      const headers: Record<string, string> = {
        Depth: depth,
        'Content-Type': 'application/xml; charset=utf-8',
        'User-Agent': 'TiLe-Desktop/1.0',
      };
      if (authHeader) headers.Authorization = authHeader;
      const resp = await fetch(url, { method: 'PROPFIND', headers, body });
      if (resp.ok || resp.status === 207) {
        return await resp.text();
      }
      return null;
    } catch {
      return null;
    }
  }

  private async discoverCollections(baseUrl: string, authHeader?: string): Promise<string[]> {
    const discovered: string[] = [];
    const principalXml = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:current-user-principal/><c:calendar-home-set/><d:resourcetype/></d:prop>
</d:propfind>`;

    let wellKnown = baseUrl;
    try {
      const parsed = new URL(baseUrl);
      if (!parsed.pathname || parsed.pathname === '/') {
        wellKnown = `${parsed.origin}/.well-known/caldav`;
      }
    } catch {
      // Keep baseUrl
    }

    const firstResp =
      (await this.propfind(wellKnown, authHeader, '0', principalXml)) ??
      (await this.propfind(baseUrl, authHeader, '0', principalXml));

    if (firstResp) {
      if (/calendar/i.test(firstResp) && /resourcetype/i.test(firstResp)) {
        discovered.push(baseUrl);
      }
      const homeHref = extractTagHref(firstResp, 'calendar-home-set');
      const principalHref = extractTagHref(firstResp, 'current-user-principal');
      let homeUrl: string | null = null;
      if (homeHref) {
        homeUrl = new URL(homeHref, baseUrl).toString();
      } else if (principalHref) {
        const pUrl = new URL(principalHref, baseUrl).toString();
        const pXml = (await this.propfind(pUrl, authHeader, '0', principalXml)) ?? '';
        const h2 = extractTagHref(pXml, 'calendar-home-set');
        if (h2) homeUrl = new URL(h2, pUrl).toString();
      }

      if (homeUrl) {
        const listXml = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:resourcetype/><d:displayname/></d:prop>
</d:propfind>`;
        const listResp = (await this.propfind(homeUrl, authHeader, '1', listXml)) ?? '';
        for (const href of extractCalendarCollectionHrefs(listResp)) {
          discovered.push(new URL(href, homeUrl).toString());
        }
      }
    }

    if (discovered.length === 0) discovered.push(baseUrl);
    return Array.from(new Set(discovered));
  }

  async testConnection(params: {
    type: CalendarSourceType;
    url: string;
    username: string;
    password: string;
  }): Promise<CalendarSourceTestResult> {
    const cleanUrl = normalizeFeedUrl(params.url);
    if (!/^https?:\/\//i.test(cleanUrl)) {
      return {
        success: false,
        summary: 'Please enter a valid https:// or webcal:// URL.',
        collectionsFound: 0,
        eventsFound: 0,
      };
    }

    const authHeader = buildBasicAuth(params.username, params.password);
    try {
      if (params.type === 'ICS_URL') {
        const headers: Record<string, string> = { 'User-Agent': 'TiLe-Desktop/1.0' };
        if (authHeader) headers.Authorization = authHeader;
        const resp = await fetch(cleanUrl, { headers });
        if (!resp.ok) {
          return {
            success: false,
            summary: `Server returned HTTP ${resp.status}.`,
            collectionsFound: 0,
            eventsFound: 0,
          };
        }
        const text = await resp.text();
        if (!/BEGIN:VCALENDAR/i.test(text)) {
          return {
            success: false,
            summary: 'Response received, but no valid ICS calendar content found.',
            collectionsFound: 0,
            eventsFound: 0,
          };
        }
        const events = parseAllVEvents(text);
        return {
          success: true,
          summary: `Connected · ${events.length} events found in ICS feed`,
          collectionsFound: 1,
          eventsFound: events.length,
        };
      }

      const collections = await this.discoverCollections(cleanUrl, authHeader);
      const now = Date.now();
      const reportXml = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">
    <c:time-range start="${formatCalDavUtc(now - 30 * 86_400_000)}" end="${formatCalDavUtc(now + 180 * 86_400_000)}"/>
  </c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;

      let okCount = 0;
      let eventsFound = 0;
      for (const colUrl of collections.slice(0, 6)) {
        const headers: Record<string, string> = {
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
          'User-Agent': 'TiLe-Desktop/1.0',
        };
        if (authHeader) headers.Authorization = authHeader;
        const resp = await fetch(colUrl, { method: 'REPORT', headers, body: reportXml });
        if (resp.status === 401 || resp.status === 403) {
          return {
            success: false,
            summary: `Authentication failed (HTTP ${resp.status}). Check username and app password.`,
            collectionsFound: 0,
            eventsFound: 0,
          };
        }
        if (resp.ok || resp.status === 207) {
          okCount++;
          const xml = await resp.text();
          for (const ics of extractCalendarDataBlocks(xml)) {
            eventsFound += parseAllVEvents(ics).length;
          }
        }
      }

      if (okCount > 0) {
        return {
          success: true,
          summary: `Connected · ${collections.length} calendar(s) · ${eventsFound} events detected`,
          collectionsFound: collections.length,
          eventsFound,
        };
      }
      return {
        success: false,
        summary: 'CalDAV server reached, but calendar query returned no collections.',
        collectionsFound: 0,
        eventsFound: 0,
      };
    } catch (err) {
      return {
        success: false,
        summary: `Connection error: ${err instanceof Error ? err.message : String(err)}`,
        collectionsFound: 0,
        eventsFound: 0,
      };
    }
  }

  addSource(input: CalendarSourceInput): StoredCalendarSourceRow {
    const cleanUrl = input.url.trim();
    if (!cleanUrl) throw new Error('Please enter a valid CalDAV or ICS URL.');
    const encPassword = input.password ? this.crypto.protectLocalSecret(input.password) : '';
    const id = this.db.insertCalendarSource({
      name: input.name.trim() || 'Calendar',
      type: input.type,
      url: cleanUrl,
      username: input.username.trim(),
      encryptedPassword: encPassword,
      accountEmail: input.accountEmail.trim(),
      colorIndex: input.colorIndex,
      isEnabled: true,
      lastSyncTimestamp: 0,
      lastSyncCount: 0,
      lastSyncError: null,
    });
    const saved = this.db.listCalendarSources().find((s) => s.id === id);
    if (!saved) throw new Error('Failed to load newly saved calendar source.');
    return saved;
  }

  async syncSource(source: StoredCalendarSourceRow): Promise<number> {
    const now = Date.now();
    try {
      const password = source.encryptedPassword
        ? this.crypto.unprotectLocalSecret(source.encryptedPassword)
        : '';
      const authHeader = buildBasicAuth(source.username, password);
      const accountKey = `cal_src_${source.id}`;

      if (source.type === 'ICS_URL') {
        const cleanUrl = normalizeFeedUrl(source.url);
        const headers: Record<string, string> = { 'User-Agent': 'TiLe-Desktop/1.0' };
        if (authHeader) headers.Authorization = authHeader;
        const resp = await fetch(cleanUrl, { headers });
        if (!resp.ok) throw new Error(`ICS fetch failed (HTTP ${resp.status}).`);
        const text = await resp.text();
        const parsed = parseAllVEvents(text);
        const windowStart = now - 60 * 86_400_000;
        const windowEnd = now + 365 * 86_400_000;
        const relevant = parsed.filter(
          (ev) => ev.endMillis >= windowStart && ev.startMillis <= windowEnd
        );
        const finalEvents = relevant.length > 0 ? relevant : parsed.slice(0, 150);

        this.db.deleteCalendarEventsByAccount(accountKey);
        for (const ev of finalEvents) {
          this.db.upsertCalendarEvent({
            remoteId: `ics_url_${source.id}_${ev.uid}`,
            accountId: accountKey,
            accountEmail: source.accountEmail || source.name,
            title: ev.title,
            description: ev.description,
            location: ev.location,
            startMillis: ev.startMillis,
            endMillis: ev.endMillis,
            isAllDay: ev.isAllDay,
            organizer: ev.organizer,
            attendeesCsv: ev.attendeesCsv,
            rsvpStatus: 'ACCEPTED',
            recurrence: ev.recurrence,
            reminderMinutes: 15,
            colorIndex: source.colorIndex,
            linkedEmailId: null,
            linkedTaskId: null,
            source: 'CALDAV',
          });
        }
        this.db.updateCalendarSourceSyncStatus(source.id, now, finalEvents.length, null);
        return finalEvents.length;
      }

      const collections = await this.discoverCollections(source.url.trim(), authHeader);
      const reportXml = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">
    <c:time-range start="${formatCalDavUtc(now - 30 * 86_400_000)}" end="${formatCalDavUtc(now + 180 * 86_400_000)}"/>
  </c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;

      const allEvents = [];
      for (const colUrl of collections.slice(0, 8)) {
        const headers: Record<string, string> = {
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
          'User-Agent': 'TiLe-Desktop/1.0',
        };
        if (authHeader) headers.Authorization = authHeader;
        const resp = await fetch(colUrl, { method: 'REPORT', headers, body: reportXml });
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(`CalDAV authentication failed (HTTP ${resp.status}).`);
        }
        if (resp.ok || resp.status === 207) {
          const xml = await resp.text();
          for (const ics of extractCalendarDataBlocks(xml)) {
            allEvents.push(...parseAllVEvents(ics));
          }
        }
      }

      const unique = new Map(allEvents.map((ev) => [`${ev.uid}_${ev.startMillis}`, ev]));
      this.db.deleteCalendarEventsByAccount(accountKey);
      for (const ev of unique.values()) {
        this.db.upsertCalendarEvent({
          remoteId: `caldav_${source.id}_${ev.uid}_${ev.startMillis}`,
          accountId: accountKey,
          accountEmail: source.accountEmail || source.username || source.name,
          title: ev.title,
          description: ev.description,
          location: ev.location,
          startMillis: ev.startMillis,
          endMillis: ev.endMillis,
          isAllDay: ev.isAllDay,
          organizer: ev.organizer,
          attendeesCsv: ev.attendeesCsv,
          rsvpStatus: 'ACCEPTED',
          recurrence: ev.recurrence,
          reminderMinutes: 15,
          colorIndex: source.colorIndex,
          linkedEmailId: null,
          linkedTaskId: null,
          source: 'CALDAV',
        });
      }

      this.db.updateCalendarSourceSyncStatus(source.id, now, unique.size, null);
      diagnostics.record(
        'CALENDAR',
        'CalDavSync',
        `Synced ${source.name}: ${unique.size} event(s)`
      );
      return unique.size;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.updateCalendarSourceSyncStatus(source.id, now, source.lastSyncCount, msg.slice(0, 160));
      diagnostics.record('ERROR', 'CalDavSync', `Failed syncing ${source.name}`, err);
      throw err;
    }
  }
}
