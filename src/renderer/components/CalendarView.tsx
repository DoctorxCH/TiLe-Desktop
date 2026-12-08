import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ListTodo,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { ACCOUNT_ACCENT_COLORS } from '../../shared/defaults';
import type {
  AppBootstrapData,
  CalendarEvent,
  CalendarSource,
  CalendarSourceType,
  TaskRecurrence,
  UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';
import { Switch } from './Switch';

interface CalendarViewProps {
  events: CalendarEvent[];
  sources: CalendarSource[];
  settings: UserSettings;
  onRefreshData: (nextData: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

type SourceFilter = 'ALL' | 'LOCAL' | 'OUTLOOK' | 'CALDAV' | 'ICS_EMAIL';

const CALDAV_PRESETS: Array<{
  name: string;
  type: CalendarSourceType;
  url: string;
}> = [
  { name: 'Apple iCloud', type: 'CALDAV', url: 'https://caldav.icloud.com' },
  { name: 'GMX', type: 'CALDAV', url: 'https://caldav.gmx.net' },
  { name: 'Web.de', type: 'CALDAV', url: 'https://caldav.web.de' },
  { name: 'Mailbox.org', type: 'CALDAV', url: 'https://dav.mailbox.org/caldav/' },
  { name: 'Fastmail', type: 'CALDAV', url: 'https://caldav.fastmail.com' },
  { name: 'Strato', type: 'CALDAV', url: 'https://caldav.strato.de' },
  { name: 'Nextcloud / OwnCloud', type: 'CALDAV', url: 'https://cloud.example.com/remote.php/dav' },
  { name: 'Public ICS / Webcal', type: 'ICS_URL', url: 'https://example.com/calendar.ics' },
];

function toInputDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CalendarView({
  events,
  sources,
  settings,
  onRefreshData,
  onShowToast,
}: CalendarViewProps) {
  const { language, t } = useI18n();
  const localeCode = language === 'de' ? 'de-DE' : 'en-US';

  const now = new Date();
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDayMs, setSelectedDayMs] = useState(
    new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  );
  const [viewMode, setViewMode] = useState<'MONTH' | 'AGENDA'>('MONTH');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');
  const [evAllDay, setEvAllDay] = useState(false);
  const [evLocation, setEvLocation] = useState('');
  const [evAttendees, setEvAttendees] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [evRecurrence, setEvRecurrence] = useState<TaskRecurrence>('NONE');
  const [evColorIndex, setEvColorIndex] = useState(0);
  const [pushToOutlook, setPushToOutlook] = useState(false);

  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [srcName, setSrcName] = useState('');
  const [srcType, setSrcType] = useState<CalendarSourceType>('CALDAV');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcUser, setSrcUser] = useState('');
  const [srcPass, setSrcPass] = useState('');
  const [srcTestMsg, setSrcTestMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (sourceFilter === 'ALL') return true;
      if (sourceFilter === 'LOCAL') return ev.source === 'LOCAL' || ev.source === 'TASK';
      return ev.source === sourceFilter;
    });
  }, [events, sourceFilter]);

  const monthGridDays = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(cursorYear, cursorMonth, 1 - mondayOffset);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      cells.push(
        new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
      );
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  const eventsByDayKey = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const startDate = new Date(ev.startMillis);
      const key = `${startDate.getFullYear()}-${startDate.getMonth()}-${startDate.getDate()}`;
      const list = map.get(key);
      if (list) list.push(ev);
      else map.set(key, [ev]);
    }
    return map;
  }, [filteredEvents]);

  const selectedDayEvents = useMemo(() => {
    const start = selectedDayMs;
    const end = start + 86_400_000 - 1;
    return filteredEvents
      .filter((ev) => ev.endMillis >= start && ev.startMillis <= end)
      .sort((a, b) => a.startMillis - b.startMillis);
  }, [filteredEvents, selectedDayMs]);

  const agendaEvents = useMemo(() => {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return filteredEvents
      .filter((ev) => ev.endMillis >= todayStart)
      .sort((a, b) => a.startMillis - b.startMillis);
  }, [filteredEvents]);

  const openNewEventModal = (dayMs = selectedDayMs) => {
    setEditingEvent(null);
    const startMs = dayMs + 9 * 3600_000;
    const endMs = startMs + 3600_000;
    setEvTitle('');
    setEvStart(toInputDateTime(startMs));
    setEvEnd(toInputDateTime(endMs));
    setEvAllDay(false);
    setEvLocation('');
    setEvAttendees('');
    setEvDescription('');
    setEvRecurrence('NONE');
    setEvColorIndex(0);
    setPushToOutlook(settings.isOutlookConnected);
    setEventModalOpen(true);
  };

  const openEditEventModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvStart(toInputDateTime(ev.startMillis));
    setEvEnd(toInputDateTime(ev.endMillis));
    setEvAllDay(ev.isAllDay);
    setEvLocation(ev.location);
    setEvAttendees(ev.attendeesCsv);
    setEvDescription(ev.description);
    setEvRecurrence(ev.recurrence);
    setEvColorIndex(ev.colorIndex);
    setPushToOutlook(false);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async () => {
    if (!evTitle.trim()) return;
    const startMs = new Date(evStart).getTime() || selectedDayMs;
    const endMs = Math.max(startMs + 1800_000, new Date(evEnd).getTime() || startMs + 3600_000);
    try {
      const next = await window.tileApi.upsertCalendarEvent(
        {
          id: editingEvent?.id,
          remoteId: editingEvent?.remoteId ?? null,
          accountId: editingEvent?.accountId ?? 'LOCAL',
          accountEmail: editingEvent?.accountEmail ?? settings.outlookEmail ?? '',
          title: evTitle.trim(),
          description: evDescription,
          location: evLocation,
          startMillis: startMs,
          endMillis: endMs,
          isAllDay: evAllDay,
          organizer: editingEvent?.organizer ?? '',
          attendeesCsv: evAttendees,
          rsvpStatus: editingEvent?.rsvpStatus ?? 'ACCEPTED',
          recurrence: evRecurrence,
          reminderMinutes: 15,
          colorIndex: evColorIndex,
          linkedEmailId: editingEvent?.linkedEmailId ?? null,
          linkedTaskId: editingEvent?.linkedTaskId ?? null,
          source: editingEvent?.source ?? 'LOCAL',
        },
        !editingEvent && pushToOutlook
      );
      onRefreshData(next);
      setEventModalOpen(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleCreateTaskFromEvent = async (ev: CalendarEvent) => {
    try {
      const next = await window.tileApi.upsertTask({
        title: ev.title,
        description: [ev.location, ev.description].filter(Boolean).join('\n'),
        dueDate: ev.startMillis,
        priority: 'MEDIUM',
        isCompleted: false,
        linkedEmailId: ev.linkedEmailId,
        accountId: ev.accountId,
        createdAt: Date.now(),
        isAiExtracted: false,
        isMyDay: true,
        isImportant: false,
        listName: 'Calendar',
        subtasks: [],
        reminderAt: null,
        recurrence: 'NONE',
        linkedEventId: ev.id,
      });
      onRefreshData(next);
      onShowToast('Task created from event');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleSyncSources = async () => {
    setSyncing(true);
    try {
      const res = await window.tileApi.syncCalendarAll();
      onRefreshData(res.data);
      onShowToast(`${res.importedCount} calendar event(s) synced`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSyncing(false);
    }
  };

  const weekdayLabels = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(2024, 0, 1 + idx);
      return new Intl.DateTimeFormat(localeCode, { weekday: 'short' }).format(d);
    });
  }, [localeCode]);

  const monthHeading = new Intl.DateTimeFormat(localeCode, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(cursorYear, cursorMonth, 1));

  return (
    <div className="h-full flex flex-col min-h-0 p-5 gap-4 max-w-7xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">{t('calendar.title')}</h1>
          <div
            className="inline-flex rounded-xl border p-0.5 text-xs"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline)',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('MONTH')}
              className="px-3 py-1 rounded-lg font-medium cursor-pointer"
              style={{
                backgroundColor: viewMode === 'MONTH' ? 'var(--primary-container)' : 'transparent',
                color: viewMode === 'MONTH' ? 'var(--on-primary-container)' : 'var(--text-secondary)',
              }}
            >
              {t('calendar.month_view')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('AGENDA')}
              className="px-3 py-1 rounded-lg font-medium cursor-pointer"
              style={{
                backgroundColor: viewMode === 'AGENDA' ? 'var(--primary-container)' : 'transparent',
                color: viewMode === 'AGENDA' ? 'var(--on-primary-container)' : 'var(--text-secondary)',
              }}
            >
              {t('calendar.agenda_view')}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSourcesModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{t('calendar.sync_sources')}</span>
          </button>

          <button
            type="button"
            onClick={() => openNewEventModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('calendar.new_event')}</span>
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        {(
          [
            ['ALL', 'calendar.filter_all'],
            ['LOCAL', 'calendar.filter_local'],
            ['OUTLOOK', 'calendar.filter_outlook'],
            ['CALDAV', 'calendar.filter_caldav'],
            ['ICS_EMAIL', 'calendar.filter_ics_email'],
          ] as Array<[SourceFilter, string]>
        ).map(([val, key]) => (
          <button
            key={val}
            type="button"
            onClick={() => setSourceFilter(val)}
            className="px-3 py-1 rounded-full border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: sourceFilter === val ? 'var(--primary-container)' : 'transparent',
              color: sourceFilter === val ? 'var(--on-primary-container)' : 'var(--text-secondary)',
              borderColor: sourceFilter === val ? 'var(--primary)' : 'var(--outline)',
            }}
          >
            {t(key)}
          </button>
        ))}
      </div>

      {/* Main Content */}
      {viewMode === 'MONTH' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4 overflow-hidden">
          {/* Month Grid */}
          <div
            className="lg:col-span-2 rounded-3xl border p-4 flex flex-col min-h-0 overflow-hidden"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline-var)',
            }}
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h2 className="text-base font-bold capitalize">{monthHeading}</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    setCursorYear(d.getFullYear());
                    setCursorMonth(d.getMonth());
                    setSelectedDayMs(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
                  }}
                  className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {t('calendar.today')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const prev = new Date(cursorYear, cursorMonth - 1, 1);
                    setCursorYear(prev.getFullYear());
                    setCursorMonth(prev.getMonth());
                  }}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nxt = new Date(cursorYear, cursorMonth + 1, 1);
                    setCursorYear(nxt.getFullYear());
                    setCursorMonth(nxt.getMonth());
                  }}
                  className="p-1.5 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold pb-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
              {weekdayLabels.map((lbl) => (
                <div key={lbl}>{lbl}</div>
              ))}
            </div>

            <div className="flex-1 grid grid-cols-7 grid-rows-6 gap-1 min-h-0">
              {monthGridDays.map((day) => {
                const dayMs = day.getTime();
                const inMonth = day.getMonth() === cursorMonth;
                const isSelected = dayMs === selectedDayMs;
                const isToday =
                  day.getFullYear() === now.getFullYear() &&
                  day.getMonth() === now.getMonth() &&
                  day.getDate() === now.getDate();
                const dayKey = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
                const dayEvents = eventsByDayKey.get(dayKey) ?? [];

                return (
                  <button
                    key={dayMs}
                    type="button"
                    onClick={() => setSelectedDayMs(dayMs)}
                    onDoubleClick={() => openNewEventModal(dayMs)}
                    className="p-1.5 rounded-xl border text-left flex flex-col justify-between overflow-hidden cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--primary-container)' : 'var(--bg)',
                      borderColor: isSelected
                        ? 'var(--primary)'
                        : isToday
                          ? '#0F52BA88'
                          : 'var(--outline-var)',
                      opacity: inMonth ? 1 : 0.45,
                    }}
                  >
                    <span
                      className={`text-xs font-bold ${isToday ? 'underline' : ''}`}
                      style={{ color: isToday ? 'var(--primary)' : 'var(--text)' }}
                    >
                      {day.getDate()}
                    </span>
                    <div className="space-y-0.5 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className="text-[10px] truncate px-1 rounded text-white font-medium"
                          style={{
                            backgroundColor:
                              ACCOUNT_ACCENT_COLORS[ev.colorIndex % ACCOUNT_ACCENT_COLORS.length],
                          }}
                        >
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                          +{dayEvents.length - 2}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Panel */}
          <div
            className="rounded-3xl border p-4 flex flex-col min-h-0 overflow-hidden"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline-var)',
            }}
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h3 className="text-sm font-bold">
                {new Intl.DateTimeFormat(localeCode, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }).format(new Date(selectedDayMs))}
              </h3>
              <button
                type="button"
                onClick={() => openNewEventModal(selectedDayMs)}
                className="p-1.5 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5">
              {selectedDayEvents.length === 0 ? (
                <p className="text-xs py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
                  {t('calendar.no_events_day')}
                </p>
              ) : (
                selectedDayEvents.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => openEditEventModal(ev)}
                    className="p-3 rounded-2xl border cursor-pointer hover:opacity-90 space-y-1.5"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline-var)',
                      borderLeft: `4px solid ${
                        ACCOUNT_ACCENT_COLORS[ev.colorIndex % ACCOUNT_ACCENT_COLORS.length]
                      }`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold">{ev.title}</p>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10">
                        {ev.source}
                      </span>
                    </div>
                    <p className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      <Clock className="w-3 h-3" />
                      <span>
                        {ev.isAllDay
                          ? t('calendar.all_day')
                          : `${new Intl.DateTimeFormat(localeCode, {
                              hour: '2-digit',
                              minute: '2-digit',
                            }).format(new Date(ev.startMillis))} – ${new Intl.DateTimeFormat(
                              localeCode,
                              { hour: '2-digit', minute: '2-digit' }
                            ).format(new Date(ev.endMillis))}`}
                      </span>
                    </p>
                    {ev.location && (
                      <p className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        <MapPin className="w-3 h-3" />
                        <span>{ev.location}</span>
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCreateTaskFromEvent(ev);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-medium cursor-pointer"
                        style={{ borderColor: 'var(--outline)' }}
                      >
                        <ListTodo className="w-3 h-3" />
                        <span>{t('calendar.create_task')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const next = await window.tileApi.deleteCalendarEvent(ev.id);
                          onRefreshData(next);
                        }}
                        className="p-1 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className="flex-1 overflow-y-auto rounded-3xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
          }}
        >
          {agendaEvents.length === 0 ? (
            <p className="text-xs py-12 text-center" style={{ color: 'var(--text-secondary)' }}>
              {t('calendar.no_events_day')}
            </p>
          ) : (
            agendaEvents.map((ev) => (
              <div
                key={ev.id}
                onClick={() => openEditEventModal(ev)}
                className="p-3.5 rounded-2xl border flex items-center justify-between gap-4 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                  borderLeft: `4px solid ${
                    ACCOUNT_ACCENT_COLORS[ev.colorIndex % ACCOUNT_ACCENT_COLORS.length]
                  }`,
                }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{ev.title}</p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {new Intl.DateTimeFormat(localeCode, {
                      dateStyle: 'medium',
                      timeStyle: ev.isAllDay ? undefined : 'short',
                    }).format(new Date(ev.startMillis))}
                    {ev.location ? ` · ${ev.location}` : ''}
                  </p>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 shrink-0">
                  {ev.source}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Event Editor Modal */}
      <ModalDialog
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEvent ? t('common.edit') : t('calendar.new_event')}
        closeLabel={t('common.close')}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t('calendar.event_title')}</label>
            <input
              type="text"
              autoFocus
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <Switch
            checked={evAllDay}
            onChange={setEvAllDay}
            label={t('calendar.all_day')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('calendar.event_start')}</label>
              <input
                type="datetime-local"
                value={evStart}
                onChange={(e) => setEvStart(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('calendar.event_end')}</label>
              <input
                type="datetime-local"
                value={evEnd}
                onChange={(e) => setEvEnd(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('calendar.event_location')}</label>
              <input
                type="text"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('tasks.recurrence')}</label>
              <select
                value={evRecurrence}
                onChange={(e) => setEvRecurrence(e.target.value as TaskRecurrence)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                <option value="NONE">{t('tasks.recurrence_NONE')}</option>
                <option value="DAILY">{t('tasks.recurrence_DAILY')}</option>
                <option value="WEEKLY">{t('tasks.recurrence_WEEKLY')}</option>
                <option value="MONTHLY">{t('tasks.recurrence_MONTHLY')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">{t('calendar.event_attendees')}</label>
            <input
              type="text"
              value={evAttendees}
              onChange={(e) => setEvAttendees(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">{t('calendar.event_description')}</label>
            <textarea
              rows={3}
              value={evDescription}
              onChange={(e) => setEvDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            {ACCOUNT_ACCENT_COLORS.map((hex, idx) => (
              <button
                key={hex}
                type="button"
                onClick={() => setEvColorIndex(idx)}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                  evColorIndex === idx ? 'scale-110 ring-2 ring-offset-1' : 'opacity-70'
                }`}
                style={{ backgroundColor: hex, borderColor: 'white' }}
              />
            ))}
          </div>

          {!editingEvent && settings.isOutlookConnected && (
            <Switch
              checked={pushToOutlook}
              onChange={setPushToOutlook}
              label={t('calendar.push_outlook')}
            />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEventModalOpen(false)}
              className="px-4 py-2 rounded-xl border font-medium cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveEvent()}
              className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Sources & CalDAV Sync Modal */}
      <ModalDialog
        open={sourcesModalOpen}
        onClose={() => setSourcesModalOpen(false)}
        title={t('calendar.add_source_title')}
        maxWidthClass="w-[min(94vw,680px)]"
        closeLabel={t('common.close')}
      >
        <div className="space-y-4 text-xs">
          {/* Existing Sources */}
          {sources.length > 0 && (
            <div className="space-y-2">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="p-3 rounded-xl border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {src.name} ({src.type})
                    </p>
                    <p className="truncate" style={{ color: 'var(--text-secondary)' }}>
                      {src.url} · {src.lastSyncCount} events
                    </p>
                    {src.lastSyncError && (
                      <p className="text-red-500">{src.lastSyncError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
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
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSyncSources()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{t('calendar.sync_sources')}</span>
              </button>
            </div>
          )}

          {/* Presets */}
          <div>
            <p className="font-semibold mb-1.5">{t('calendar.presets')}</p>
            <div className="flex flex-wrap gap-1.5">
              {CALDAV_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setSrcName(p.name);
                    setSrcType(p.type);
                    setSrcUrl(p.url);
                  }}
                  className="px-2.5 py-1 rounded-full border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--outline)' }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('calendar.source_name')}</label>
              <input
                type="text"
                value={srcName}
                onChange={(e) => setSrcName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Type</label>
              <select
                value={srcType}
                onChange={(e) => setSrcType(e.target.value as CalendarSourceType)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                <option value="CALDAV">{t('calendar.source_type_caldav')}</option>
                <option value="ICS_URL">{t('calendar.source_type_ics')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">{t('calendar.source_url')}</label>
            <input
              type="url"
              value={srcUrl}
              onChange={(e) => setSrcUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('calendar.source_user')}</label>
              <input
                type="text"
                value={srcUser}
                onChange={(e) => setSrcUser(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('calendar.source_pass')}</label>
              <input
                type="password"
                value={srcPass}
                onChange={(e) => setSrcPass(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          {srcTestMsg && (
            <p className="p-2.5 rounded-xl border" style={{ borderColor: 'var(--outline)' }}>
              {srcTestMsg}
            </p>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={async () => {
                setSrcTestMsg(t('common.loading'));
                const res = await window.tileApi.testCalendarSource({
                  type: srcType,
                  url: srcUrl,
                  username: srcUser,
                  password: srcPass,
                });
                setSrcTestMsg(res.summary);
              }}
              className="px-3.5 py-2 rounded-xl border font-semibold cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('calendar.source_test')}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!srcUrl.trim()) return;
                const added = await window.tileApi.addCalendarSource({
                  name: srcName.trim() || srcUrl.trim(),
                  type: srcType,
                  url: srcUrl.trim(),
                  username: srcUser.trim(),
                  password: srcPass,
                  accountEmail: srcUser.trim(),
                  colorIndex: sources.length % ACCOUNT_ACCENT_COLORS.length,
                });
                onRefreshData(added);
                const synced = await window.tileApi.syncCalendarAll();
                onRefreshData(synced.data);
                setSrcName('');
                setSrcUrl('');
                setSrcUser('');
                setSrcPass('');
                setSrcTestMsg(null);
              }}
              className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('calendar.source_add')}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
