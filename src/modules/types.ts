import type { ComponentType, CSSProperties } from 'react';

export type IconComponent = ComponentType<{
  className?: string;
  style?: CSSProperties;
}>;

/**
 * Plugin-style feature module contract.
 * Every page uses `PageLayout` to pin its header at the top and scope scrolling to its body.
 */
export interface FeatureModule {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: IconComponent;
  section: 'primary' | 'system';
  component: ComponentType;
}
