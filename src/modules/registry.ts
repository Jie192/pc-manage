import {
  DashboardOutlined,
  HddOutlined,
  LineChartOutlined,
  SettingOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import type { FeatureModule } from '@/modules/types';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { StoragePage } from '@/modules/storage/StoragePage';
import { MemoryPage } from '@/modules/memory/MemoryPage';
import { ToolboxPage } from '@/modules/toolbox/ToolboxPage';
import { SettingsPage } from '@/modules/settings/SettingsPage';

/**
 * Central extensible registry of all top-level application feature modules (5 domains).
 * Domain sub-features (e.g., Disk Explorer / Smart Clean / Deep Clean / Dedup under Storage,
 * Automation Rules under Memory, and mini-tools under Toolbox) are navigated inside each
 * domain's hub/sub-view flow without nested tabs.
 */
export const FEATURE_MODULES: FeatureModule[] = [
  {
    id: 'dashboard',
    label: '系统总览',
    shortLabel: '总览',
    description: '硬件负载、磁盘状态与快捷操作',
    icon: DashboardOutlined,
    section: 'primary',
    component: DashboardPage,
  },
  {
    id: 'memory',
    label: '进程与性能',
    shortLabel: '性能',
    description: '实时性能监控、进程管理与自动规则',
    icon: LineChartOutlined,
    section: 'primary',
    component: MemoryPage,
  },
  {
    id: 'storage',
    label: '存储管理',
    shortLabel: '存储',
    description: '磁盘分析、垃圾清理与重复文件查重',
    icon: HddOutlined,
    section: 'primary',
    component: StoragePage,
  },
  {
    id: 'toolbox',
    label: '实用工具箱',
    shortLabel: '工具箱',
    description: '网络诊断、Hosts、环境变量与系统信息',
    icon: ToolOutlined,
    section: 'primary',
    component: ToolboxPage,
  },
  {
    id: 'settings',
    label: '设置与安全',
    shortLabel: '设置',
    description: '常规设置、外观、白名单与操作日志',
    icon: SettingOutlined,
    section: 'system',
    component: SettingsPage,
  },
];

export function getModuleById(id: string): FeatureModule {
  return FEATURE_MODULES.find((m) => m.id === id) ?? FEATURE_MODULES[0];
}
