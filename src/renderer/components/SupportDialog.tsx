import { ExternalLink } from 'lucide-react';
import { DONATE_URL } from '../../shared/defaults';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';

interface SupportDialogProps {
  open: boolean;
  onClose: () => void;
  qrUrl: string;
}

export function SupportDialog({ open, onClose, qrUrl }: SupportDialogProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t('support.title')}
      closeLabel={t('common.close')}
      maxWidthClass="w-[min(92vw,420px)]"
    >
      <div className="flex flex-col items-center text-center gap-4">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {t('support.body')}
        </p>

        {qrUrl && (
          <div className="bmac-qr-frame">
            <img
              src={qrUrl}
              alt="Buy Me a Coffee QR Code"
              className="w-44 h-44 object-contain"
            />
          </div>
        )}

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('support.qr_caption')}
        </p>

        <button
          type="button"
          autoFocus
          onClick={() => void window.tileApi.openExternal(DONATE_URL)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
        >
          <span>{t('support.open_btn')}</span>
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </ModalDialog>
  );
}
