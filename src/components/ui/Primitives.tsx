import type { ReactNode } from 'react';
import type { RiskLevel } from '@/types';

export function RiskBadge({ risk, label }: { risk: RiskLevel; label?: string }) {
  const map: Record<RiskLevel, { cls: string; text: string }> = {
    safe: { cls: 'pc-badge-safe', text: label ?? '安全可删' },
    caution: { cls: 'pc-badge-caution', text: label ?? '谨慎评估' },
    manual: { cls: 'pc-badge-info', text: label ?? '建议手工处理' },
    protected: { cls: 'pc-badge-danger', text: label ?? '系统保护' },
  };
  const cfg = map[risk] ?? map.manual;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${cfg.cls}`}>
      {cfg.text}
    </span>
  );
}

export function ProgressBar({
  percent,
  tone = 'auto',
  heightClass = 'h-2',
}: {
  percent: number;
  tone?: 'auto' | 'brand' | 'safe' | 'caution' | 'danger';
  heightClass?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const color =
    tone === 'brand'
      ? 'var(--pc-brand)'
      : tone === 'safe'
        ? 'var(--pc-safe)'
        : tone === 'caution'
          ? 'var(--pc-caution)'
          : tone === 'danger'
            ? 'var(--pc-danger)'
            : clamped >= 85
              ? 'var(--pc-danger)'
              : clamped >= 70
                ? 'var(--pc-caution)'
                : 'var(--pc-brand)';

  return (
    <div
      className={`w-full ${heightClass} rounded-full overflow-hidden`}
      style={{ background: 'var(--pc-segment-track)' }}
    >
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{ width: `${clamped.toFixed(1)}%`, background: color }}
      />
    </div>
  );
}

/**
 * Apple HIG Grouped Card (content layer — crisp opaque cell, 16px concentric radius, soft elevation).
 */
export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl pc-card p-5 space-y-4 ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {title && <h2 className="pc-section-title">{title}</h2>}
            {subtitle && <p className="text-[13px] pc-text-muted mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Apple HIG Segmented Control — elevated pill gliding over a muted rounded track.
 */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="pc-segmented-track inline-flex gap-0.5 text-[13px] overflow-x-auto max-w-full">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={opt.value === value}
          data-selected={String(opt.value === value)}
          onClick={() => onChange(opt.value)}
          className="pc-seg-btn px-3.5 py-1.5 rounded-[7.5px] whitespace-nowrap min-h-[30px]"
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Apple HIG Native-style Switch Toggle (toggles.md › Switches).
 */
export function AppleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="pc-switch"
    />
  );
}
