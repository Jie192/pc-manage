import { useEffect, useId, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';

/**
 * Accessible modal confirmation dialog built on native <dialog> + showModal().
 * Closes immediately on confirm so long-running actions report live progress on-page
 * instead of freezing the user inside a modal spinner.
 */
export function ConfirmDialog() {
  const req = useAppStore((s) => s.confirmRequest);
  const closeConfirm = useAppStore((s) => s.closeConfirm);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (req && !dialog.open) {
      dialog.showModal();
    } else if (!req && dialog.open) {
      dialog.close();
    }
  }, [req]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    closeConfirm();
  };

  const handleConfirm = () => {
    if (!req) return;
    const callback = req.onConfirm;
    closeConfirm();
    void Promise.resolve(callback());
  };

  return (
    <dialog
      ref={dialogRef}
      className="pc-dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClose={handleClose}
    >
      {req && (
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                req.destructive ? 'pc-badge-danger' : 'pc-badge-brand'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h1 id={titleId} className="text-base font-semibold leading-snug">
                {req.title}
              </h1>
              <p id={descId} className="text-[13px] pc-text-sec leading-relaxed whitespace-pre-line">
                {req.description}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t pc-divider">
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close('cancel')}
              className="px-4 py-2 rounded-lg text-[13px] pc-btn-ghost"
            >
              {req.cancelLabel ?? '取消'}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition ${
                req.destructive ? 'pc-badge-danger hover:opacity-90' : 'pc-btn-primary'
              }`}
            >
              {req.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
