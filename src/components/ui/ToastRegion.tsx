import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useAppStore, type ToastItem } from '@/stores/useAppStore';

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const focusedRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!focusedRef.current && Date.now() - item.createdAt >= 4200) {
        onDismiss(item.id);
      }
    }, 400);
    return () => window.clearInterval(timer);
  }, [item.id, item.createdAt, onDismiss]);

  const borderStyle =
    item.tone === 'safe'
      ? 'var(--pc-safe-border)'
      : item.tone === 'caution'
        ? 'var(--pc-caution-border)'
        : item.tone === 'danger'
          ? 'var(--pc-danger-border)'
          : 'var(--pc-brand-soft-border)';

  const dotColor =
    item.tone === 'safe'
      ? 'var(--pc-safe)'
      : item.tone === 'caution'
        ? 'var(--pc-caution)'
        : item.tone === 'danger'
          ? 'var(--pc-danger)'
          : 'var(--pc-brand)';

  return (
    <div
      className="pc-toast-item pc-glass pc-glass--regular pointer-events-auto max-w-sm rounded-2xl px-4 py-3 text-[13px] flex items-start gap-2.5"
      style={{ borderColor: borderStyle }}
      onMouseEnter={() => {
        focusedRef.current = true;
      }}
      onMouseLeave={() => {
        focusedRef.current = false;
      }}
      onFocusCapture={() => {
        focusedRef.current = true;
      }}
      onBlurCapture={() => {
        focusedRef.current = false;
      }}
    >
      <span className="h-[20px] inline-flex items-center shrink-0">
        <span className="w-2 h-2 rounded-full" style={{ background: dotColor }} />
      </span>
      <span className="flex-1 leading-[20px]">{item.message}</span>
      <button
        type="button"
        aria-label="关闭通知"
        onClick={() => onDismiss(item.id)}
        className="h-[20px] w-[20px] inline-flex items-center justify-center rounded-md pc-text-muted hover:text-[var(--pc-text)] hover:bg-[var(--pc-bg-hover)] shrink-0 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/**
 * Consistent accessible toast region (suppressed visually while modal dialog is active).
 */
export function ToastRegion() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const hasModal = useAppStore((s) => s.confirmRequest !== null);

  return (
    <div
      role="region"
      aria-label="系统通知"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-40 flex flex-col gap-2 pointer-events-none ${
        hasModal ? 'hidden' : ''
      }`}
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={dismissToast} />
      ))}
    </div>
  );
}
