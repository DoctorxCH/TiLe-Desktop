import { describe, expect, it } from 'vitest';
import {
  extractInviteFromAttachments,
  parseAllVEvents,
  parseIcsDate,
  parseIcsText,
  resolveIanaTimeZone,
} from '../src/shared/icsParser';

const SAMPLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:evt-123@example.com',
  'DTSTART;TZID=W. Europe Standard Time:20260512T103000',
  'DTEND;TZID=W. Europe Standard Time:20260512T113000',
  'SUMMARY:Sprint Planning\\, Team Desk',
  'LOCATION:Room 4B',
  'ORGANIZER;CN=Lead Dev:mailto:lead@example.com',
  'ATTENDEE:mailto:member@example.com',
  'RRULE:FREQ=WEEKLY',
  'DESCRIPTION:Line one\\nLine two',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('icsParser', () => {
  it('resolves Windows and IANA timezone names', () => {
    expect(resolveIanaTimeZone('W. Europe Standard Time')).toBe('Europe/Berlin');
    expect(resolveIanaTimeZone('UTC')).toBe('UTC');
    expect(resolveIanaTimeZone('Europe/Berlin')).toBe('Europe/Berlin');
  });

  it('parses UTC timestamps cleanly', () => {
    expect(parseIcsDate('20260512T083000Z')).toBe(Date.UTC(2026, 4, 12, 8, 30, 0));
  });

  it('parses VEVENT email invite metadata and unescapes text', () => {
    const invite = parseIcsText(SAMPLE_ICS, 'meeting.ics');
    expect(invite).not.toBeNull();
    expect(invite?.uid).toBe('evt-123@example.com');
    expect(invite?.title).toBe('Sprint Planning, Team Desk');
    expect(invite?.location).toBe('Room 4B');
    expect(invite?.organizerEmail).toBe('lead@example.com');
    expect(invite?.organizerName).toBe('Lead Dev');
    expect(invite?.description).toBe('Line one\nLine two');
  });

  it('extracts invite from base64 attachment', () => {
    const b64 = Buffer.from(SAMPLE_ICS, 'utf8').toString('base64');
    const invite = extractInviteFromAttachments([
      {
        id: 'att1',
        fileName: 'invite.ics',
        mimeType: 'text/calendar',
        sizeBytes: SAMPLE_ICS.length,
        contentBase64: b64,
      },
    ]);
    expect(invite?.title).toBe('Sprint Planning, Team Desk');
  });

  it('parses all VEVENT blocks with attendees and recurrence', () => {
    const events = parseAllVEvents(SAMPLE_ICS);
    expect(events).toHaveLength(1);
    expect(events[0].recurrence).toBe('WEEKLY');
    expect(events[0].attendeesCsv).toContain('member@example.com');
  });
});
