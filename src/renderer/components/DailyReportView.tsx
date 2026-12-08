import { useState } from 'react';
import { CheckCircle2, Clock, Sparkles, Trash2 } from 'lucide-react';
import { formatMessage } from '../../shared/i18n';
import type { AppBootstrapData, DailyReport, UserSettings } from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { Switch } from './Switch';

interface DailyReportViewProps {
  reports: DailyReport[];
  settings: UserSettings;
  bannerUrl: string;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onRefreshData: (nextData: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function DailyReportView({
  reports,
  settings,
  bannerUrl,
  onUpdateSettings,
  onRefreshData,
  onShowToast,
}: DailyReportViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [generating, setGenerating] = useState(false);

  const timeValue = `${String(settings.dailyReportHour).padStart(2, '0')}:${String(
    settings.dailyReportMinute
  ).padStart(2, '0')}`;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const next = await window.tileApi.generateDailyReport();
      onRefreshData(next);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5 max-w-5xl mx-auto">
      {/* Hero Banner */}
      <div
        className="rounded-3xl border overflow-hidden relative"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        {bannerUrl && (
          <img
            src={bannerUrl}
            alt="AI Daily Digest"
            className="w-full h-36 object-cover opacity-85"
          />
        )}
        <div className="p-5 flex items-center justify-between gap-4 flex-wrap">
          <div className="max-w-xl">
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <span>{t('digest.title')}</span>
            </h1>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {t('digest.subtitle')}
            </p>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Sparkles className="w-4 h-4" />
            <span>{generating ? t('digest.generating') : t('digest.generate_now')}</span>
          </button>
        </div>
      </div>

      {/* Schedule bar */}
      <div
        className="p-4 rounded-2xl border flex items-center justify-between gap-4 flex-wrap"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        <div className="flex-1 min-w-[220px]">
          <Switch
            checked={settings.dailyReportEnabled}
            onChange={(val) => void onUpdateSettings({ dailyReportEnabled: val })}
            label={t('digest.enabled')}
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Clock className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          <label htmlFor="digest-time">
            {formatMessage(dict, fallback, 'digest.scheduled_time', { time: timeValue })}
          </label>
          <input
            id="digest-time"
            type="time"
            value={timeValue}
            onChange={(e) => {
              const [hh, mm] = e.target.value.split(':').map(Number);
              if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
                void onUpdateSettings({ dailyReportHour: hh, dailyReportMinute: mm });
              }
            }}
            className="px-2.5 py-1 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>
      </div>

      {/* Reports */}
      {reports.length === 0 ? (
        <div
          className="p-10 rounded-3xl border text-center text-xs"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline-var)',
            color: 'var(--text-secondary)',
          }}
        >
          {t('digest.empty')}
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="p-5 rounded-3xl border space-y-4"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">{rep.dateLabel}</h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(rep.generatedAt))}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.deleteDailyReport(rep.id);
                    onRefreshData(next);
                  }}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg)' }}>
                  <p className="text-lg font-bold">{rep.totalEmailsCount}</p>
                  <p style={{ color: 'var(--text-muted)' }}>{t('digest.stat_total')}</p>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg)' }}>
                  <p className="text-lg font-bold">{rep.unreadCount}</p>
                  <p style={{ color: 'var(--text-muted)' }}>{t('digest.stat_unread')}</p>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg)' }}>
                  <p className="text-lg font-bold">{rep.spamMovedCount}</p>
                  <p style={{ color: 'var(--text-muted)' }}>{t('digest.stat_spam')}</p>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg)' }}>
                  <p className="text-lg font-bold">
                    {rep.offersMovedCount + rep.newsletterMovedCount}
                  </p>
                  <p style={{ color: 'var(--text-muted)' }}>{t('digest.stat_sorted')}</p>
                </div>
              </div>

              <p className="text-xs leading-relaxed whitespace-pre-wrap">{rep.executiveSummary}</p>

              {rep.actionItems.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold">{t('digest.action_items')}</p>
                  <ul className="space-y-1 text-xs">
                    {rep.actionItems.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-500 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {rep.highlights.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold">{t('digest.highlights')}</p>
                  <ul className="list-disc pl-5 space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {rep.highlights.map((h, idx) => (
                      <li key={idx}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
