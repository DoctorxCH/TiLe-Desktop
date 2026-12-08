import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const { t } = useI18n();

  const rows: Array<{ keys: string; desc: string }> = [
    { keys: 'Ctrl + N', desc: t('shortcuts.compose') },
    { keys: 'Ctrl + R', desc: t('shortcuts.sync') },
    { keys: 'Ctrl + F', desc: t('shortcuts.search') },
    { keys: 'R', desc: t('shortcuts.reply') },
    { keys: 'E', desc: t('shortcuts.archive') },
    { keys: 'Delete', desc: t('shortcuts.delete') },
    { keys: 'Ctrl + 1 … 7', desc: t('shortcuts.tabs') },
    { keys: 'Esc', desc: t('shortcuts.escape') },
  ];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t('shortcuts.title')}
      closeLabel={t('common.close')}
      maxWidthClass="w-[min(92vw,460px)]"
    >
      <ul className="divide-y" style={{ borderColor: 'var(--outline-var)' }}>
        {rows.map((r) => (
          <li key={r.keys} className="py-2.5 flex items-center justify-between gap-4 text-sm">
            <span>{r.desc}</span>
            <kbd
              className="px-2 py-1 rounded-lg text-xs font-mono border shrink-0"
              style={{
                backgroundColor: 'var(--surface-var)',
                borderColor: 'var(--outline)',
              }}
            >
              {r.keys}
            </kbd>
          </li>
        ))}
      </ul>
    </ModalDialog>
  );
}
