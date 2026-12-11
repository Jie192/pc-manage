import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

interface TooltipProps {
  content: string;
  children: ReactNode;
  placement?: 'top' | 'bottom';
  className?: string;
  style?: CSSProperties;
}

interface MeasuredCoords {
  left: number;
  top: number;
  arrowLeft: number;
  actualPlacement: 'top' | 'bottom';
  ready: boolean;
}

/**
 * Sleek, compact floating tooltip (12px typography, high-contrast frosted dark slate surface,
 * directional caret, 120ms hover intent delay, measured real width for pixel-exact positioning).
 */
export function HoverTooltip({
  content,
  children,
  placement = 'top',
  className = '',
  style,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MeasuredCoords>({
    left: 0,
    top: 0,
    arrowLeft: 12,
    actualPlacement: placement,
    ready: false,
  });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  useLayoutEffect(() => {
    if (!open) return;
    const triggerEl = triggerRef.current;
    const tipEl = tipRef.current;
    if (!triggerEl || !tipEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const tipW = tipEl.offsetWidth;
    const tipH = tipEl.offsetHeight;
    const margin = 10;
    const center = rect.left + rect.width / 2;

    const left = Math.max(
      margin,
      Math.min(window.innerWidth - tipW - margin, center - tipW / 2)
    );
    const arrowLeft = Math.max(10, Math.min(tipW - 10, center - left));

    const preferBottom =
      placement === 'bottom' || rect.top - tipH - 12 < margin;
    const top = preferBottom ? rect.bottom + 7 : rect.top - tipH - 7;

    setCoords({
      left,
      top,
      arrowLeft,
      actualPlacement: preferBottom ? 'bottom' : 'top',
      ready: true,
    });
  }, [open, content, placement]);

  const handleEnter = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setCoords((prev) => ({ ...prev, ready: false }));
      setOpen(true);
    }, 120);
  };

  const handleLeave = () => {
    clearTimer();
    setOpen(false);
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={() => {
        setCoords((prev) => ({ ...prev, ready: false }));
        setOpen(true);
      }}
      onBlur={handleLeave}
      onClick={handleLeave}
      style={style}
      className={`inline-flex items-center ${className}`}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className="pc-tooltip-box pointer-events-none fixed z-[9999] rounded-md px-2.5 py-1.5 text-[12px] leading-[1.55] font-normal whitespace-normal"
            style={{
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              maxWidth: '236px',
              visibility: coords.ready ? 'visible' : 'hidden',
            }}
          >
            <span>{content}</span>
            <span
              aria-hidden="true"
              className="pc-tooltip-arrow"
              style={{
                left: `${coords.arrowLeft}px`,
                ...(coords.actualPlacement === 'top'
                  ? { bottom: '-4px', transform: 'translateX(-50%) rotate(45deg)' }
                  : { top: '-4px', transform: 'translateX(-50%) rotate(225deg)' }),
              }}
            />
          </div>,
          document.body
        )}
    </span>
  );
}

/**
 * Compact inline `?` help icon explaining technical Windows terms on hover/focus.
 */
export function TermHelp({
  content,
  label,
  placement = 'top',
}: {
  content: string;
  label?: string;
  placement?: 'top' | 'bottom';
}) {
  return (
    <HoverTooltip content={content} placement={placement}>
      <span
        tabIndex={0}
        aria-label={label ? `解释：${label}` : '名词解释'}
        className="inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] cursor-help ml-1 align-middle transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </span>
    </HoverTooltip>
  );
}
