import {
  Activity,
  BellRing,
  HardDrive,
  LayoutDashboard,
  Settings,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { FeatureModule } from '@/modules/types';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { DiskExplorerPage } from '@/modules/disk/DiskExplorerPage';
import { CleanerPage } from '@/modules/cleaner/CleanerPage';
import { MemoryMonitorPage } from '@/modules/memory/MemoryMonitorPage';
import { MemoryRulesPage } from '@/modules/rules/MemoryRulesPage';
import { ToolboxPage } from '@/modules/toolbox/ToolboxPage';
import { SettingsPage } from '@/modules/settings/SettingsPage';

/**
 * Central extensible registry of all application feature modules.
 * To add a new feature in the future (e.g., Startup Apps, Network Monitor, Hardware Temps):
 * 1. Create a self-contained folder under `src/modules/<feature>/`
 * 2. Append one entry to `FEATURE_MODULES` below.
 * Navigation, active highlighting, mobile bar, and routing wire up automatically.
 */
export const FEATURE_MODULES: FeatureModule[] = [
  {
    id: 'dashboard',
    label: '系统总览',
    shortLabel: '总览',
    description: '各盘水位、实时内存与优化洞察',
    icon: LayoutDashboard,
    section: 'primary',
    component: DashboardPage,
  },
  {
    id: 'disk',
    label: '磁盘空间分析',
    shortLabel: '磁盘',
    description: '各盘文件管理、空间大户归因与 Treemap 下钻',
    icon: HardDrive,
    section: 'primary',
    component: DiskExplorerPage,
  },
  {
    id: 'cleaner',
    label: '智能与深度清理',
    shortLabel: '清理',
    description: '安全缓存清理、深度系统清理与 BLAKE3 查重',
    icon: Sparkles,
    section: 'primary',
    component: CleanerPage,
  },
  {
    id: 'memory',
    label: '实时内存监控',
    shortLabel: '内存',
    description: '1Hz 内存趋势曲线、应用聚合与进程管控',
    icon: Activity,
    section: 'primary',
    fullHeight: true,
    component: MemoryMonitorPage,
  },
  {
    id: 'rules',
    label: '自动化规则',
    shortLabel: '规则',
    description: '内存超阈值提醒与冷却保护自动修剪',
    icon: BellRing,
    section: 'primary',
    component: MemoryRulesPage,
  },
  {
    id: 'toolbox',
    label: '实用工具箱',
    shortLabel: '工具箱',
    description: '本机 IP 与代理、Hosts 快捷入口、环境变量体检与系统摘要',
    icon: Wrench,
    section: 'primary',
    component: ToolboxPage,
  },
  {
    id: 'settings',
    label: '设置与白名单',
    shortLabel: '设置',
    description: '外观三态切换、白名单与权限管理',
    icon: Settings,
    section: 'system',
    component: SettingsPage,
  },
];

export function getModuleById(id: string): FeatureModule {
  return FEATURE_MODULES.find((m) => m.id === id) ?? FEATURE_MODULES[0];
}
