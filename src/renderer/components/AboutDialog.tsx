import { Bug, Coffee, ExternalLink } from 'lucide-react';
import {
  APP_AUTHOR,
  APP_ID,
  APP_VERSION,
  DONATE_URL,
  GITHUB_REPO_URL,
  ISSUES_URL,
} from '../../shared/defaults';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';

interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
  logoUrl: string;
}

export function AboutDialog({ open, onClose, logoUrl }: AboutDialogProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t('about.title')}
      closeLabel={t('common.close')}
      maxWidthClass="w-[min(92vw,460px)]"
    >
      <div className="flex flex-col items-center text-center gap-3">
        {logoUrl && (
          <img
            src={logoUrl}
            alt="TiLe Desktop Logo"
            className="w-20 h-20 rounded-2xl object-cover shadow-md"
          />
        )}
        <div>
          <h2 className="text-xl font-extrabold">{t('app.name')}</h2>
          <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {t('about.version', { version: APP_VERSION })} · {APP_ID}
          </p>
        </div>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {t('about.description')}
        </p>

        <div
          className="w-full rounded-2xl border p-3 text-xs space-y-1"
          style={{
            backgroundColor: 'var(--surface-var)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <p className="font-semibold">{APP_AUTHOR}</p>
          <p style={{ color: 'var(--text-secondary)' }}>
            {t('about.license')} — Copyright (c) 2026 {APP_AUTHOR}
          </p>
        </div>

        <div className="w-full flex flex-col gap-2 pt-1">
          <button
            type="button"
            autoFocus
            onClick={() => void window.tileApi.openExternal(GITHUB_REPO_URL)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
            <span>{t('about.github')}</span>
          </button>
          <button
            type="button"
            onClick={() => void window.tileApi.openExternal(ISSUES_URL)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Bug className="w-4 h-4" aria-hidden="true" />
            <span>{t('about.issues')}</span>
          </button>
          <button
            type="button"
            onClick={() => void window.tileApi.openExternal(DONATE_URL)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: 'var(--tertiary-container)',
              color: 'var(--on-tertiary-container)',
            }}
          >
            <Coffee className="w-4 h-4" aria-hidden="true" />
            <span>{t('about.donate')}</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
