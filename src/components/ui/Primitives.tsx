import type { ReactNode } from 'react';
import { Card, Progress, Segmented, Switch, Tag } from 'antd';
import type { RiskLevel } from '@/types';

const RISK_STYLE_MAP: Record<
  RiskLevel,
  {
    color: string;
    bg: string;
    border: string;
    text: string;
  }
> = {
  safe: {
    color: 'var(--pc-safe)',
    bg: 'var(--pc-safe-bg)',
    border: 'var(--pc-safe-border)',
    text: '安全可删',
  },
  caution: {
    color: 'var(--pc-caution)',
    bg: 'var(--pc-caution-bg)',
    border: 'var(--pc-caution-border)',
    text: '谨慎评估',
  },
  manual: {
    color: 'var(--pc-info)',
    bg: 'var(--pc-info-bg)',
    border: 'var(--pc-info-border)',
    text: '建议手工处理',
  },
  protected: {
    color: 'var(--pc-danger)',
    bg: 'var(--pc-danger-bg)',
    border: 'var(--pc-danger-border)',
    text: '系统保护',
  },
};

export function RiskBadge({ risk, label }: { risk: RiskLevel; label?: string }) {
  const cfg = RISK_STYLE_MAP[risk] ?? RISK_STYLE_MAP.manual;
  return (
    <Tag
      variant="outlined"
      className="m-0 rounded-full text-xs font-medium whitespace-nowrap leading-[18px] px-2 py-0.5"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
        borderColor: cfg.border,
      }}
    >
      {label ?? cfg.text}
    </Tag>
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
  const clamped = Number(Math.max(0, Math.min(100, percent)).toFixed(1));
  const strokeColor =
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

  const heightPx =
    heightClass === 'h-1' || heightClass === 'h-1.5'
      ? 6
      : heightClass === 'h-3' || heightClass === 'h-3.5'
        ? 12
        : 8;

  return (
    <Progress
      percent={clamped}
      showInfo={false}
      strokeColor={strokeColor}
      railColor="var(--pc-segment-track)"
      size={['100%', heightPx]}
      className="m-0 leading-none block"
    />
  );
}

/**
 * High-contrast opaque Content Layer card backed by Ant Design Card.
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
  const hasHeader = Boolean(title || subtitle || action);
  return (
    <Card
      variant="outlined"
      className={`pc-card pc-antd-card-surface ${className}`}
      title={
        hasHeader ? (
          <div className="whitespace-normal">
            {title && <h2 className="pc-section-title m-0">{title}</h2>}
            {subtitle && (
              <p className="text-[13px] font-normal pc-text-muted mt-0.5 mb-0">{subtitle}</p>
            )}
          </div>
        ) : undefined
      }
      extra={action}
      styles={{
        header: hasHeader ? { padding: '20px 20px 0 20px', borderBottom: 0 } : undefined,
        body: { padding: hasHeader ? '16px 20px 20px 20px' : '20px' },
      }}
    >
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

/**
 * Strongly-typed Segmented Control backed by Ant Design Segmented.
 */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'middle',
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  size?: 'small' | 'middle' | 'large';
}) {
  return (
    <Segmented<T>
      size={size}
      value={value}
      onChange={onChange}
      options={options}
      className="max-w-full overflow-x-auto"
    />
  );
}

/**
 * Switch toggle backed by Ant Design Switch with accessible label.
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
    <Switch
      size="small"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      aria-label={label}
    />
  );
}
