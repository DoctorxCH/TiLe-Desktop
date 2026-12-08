import { AlertTriangle } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { useI18n } from '../state/i18nContext';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Generic accessible confirmation dialog for destructive or high-impact actions.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      title={title}
      closeLabel={t('common.close')}
      maxWidthClass="w-[min(92vw,440px)]"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          {danger && (
            <div
              className="p-2 rounded-xl shrink-0"
              style={{ backgroundColor: 'color-mix(in srgb, var(--danger) 12%, transparent)' }}
            >
              <AlertTriangle className="w-5 h-5" style={{ color: 'var(--danger)' }} />
            </div>
          )}
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {body}
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border text-sm font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            autoFocus
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer hover:opacity-90 transition-opacity"
            style={{
              backgroundColor: danger ? 'var(--danger)' : 'var(--primary)',
              color: '#FFFFFF',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
