import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidthClass?: string;
  closeLabel?: string;
  children: ReactNode;
}

/**
 * Accessible modal dialog built on the native HTML `<dialog>` element (`showModal()`).
 */
export function ModalDialog({
  open,
  onClose,
  title,
  maxWidthClass = 'w-[min(92vw,600px)]',
  closeLabel = 'Close',
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      closedby="any"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        const dialog = ref.current;
        if (!dialog) return;
        const rect = dialog.getBoundingClientRect();
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom;
        if (outside) onClose();
      }}
      className={maxWidthClass}
    >
      <div
        className="flex items-center justify-between gap-3 px-5 py-3.5 border-b"
        style={{ borderColor: 'var(--outline-var)' }}
      >
        <h1 id="modal-heading" className="text-base font-bold m-0 truncate">
          {title}
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <div className="tile-scroll flex-1 p-5">{children}</div>
    </dialog>
  );
}
