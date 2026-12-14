import type { CSSProperties, ReactNode } from 'react';
import { Tooltip } from 'antd';
import type { TooltipPlacement } from 'antd/es/tooltip';
import { QuestionCircleOutlined } from '@ant-design/icons';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  placement?: TooltipPlacement;
  className?: string;
  style?: CSSProperties;
}

/**
 * Compact floating Liquid Glass tooltip backed by Ant Design Tooltip.
 */
export function HoverTooltip({
  content,
  children,
  placement = 'top',
  className,
  style,
}: TooltipProps) {
  const trigger =
    className || style ? (
      <span className={`inline-flex items-center ${className ?? ''}`} style={style}>
        {children}
      </span>
    ) : (
      children
    );

  return (
    <Tooltip
      title={<span className="whitespace-pre-line">{content}</span>}
      placement={placement}
      mouseEnterDelay={0.12}
      destroyOnHidden
    >
      {trigger}
    </Tooltip>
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
  placement?: TooltipPlacement;
}) {
  return (
    <HoverTooltip content={content} placement={placement}>
      <span
        tabIndex={0}
        role="button"
        aria-label={label ? `解释：${label}` : '名词解释'}
        className="inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] cursor-help ml-1 align-middle transition-colors text-[13px]"
      >
        <QuestionCircleOutlined />
      </span>
    </HoverTooltip>
  );
}
