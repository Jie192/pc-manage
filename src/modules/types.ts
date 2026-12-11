import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Plugin-style feature module contract.
 * Set `fullHeight: true` for viewport-fitted monitors (e.g. Memory Monitor) that manage
 * their own internal table scrolling without triggering an outer window scrollbar.
 */
export interface FeatureModule {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  section: 'primary' | 'system';
  fullHeight?: boolean;
  component: ComponentType;
}
