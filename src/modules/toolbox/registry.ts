import type { ComponentType } from 'react';
import {
  ControlOutlined,
  DesktopOutlined,
  FileTextOutlined,
  GlobalOutlined,
} from '@ant-design/icons';
import type { IconComponent } from '@/modules/types';
import { EnvPathPanel } from '@/modules/toolbox/EnvPathPanel';
import { HostsPanel } from '@/modules/toolbox/HostsPanel';
import { NetworkPanel } from '@/modules/toolbox/NetworkPanel';
import { SystemInfoPanel } from '@/modules/toolbox/SystemInfoPanel';

export type ToolboxCategory = 'all' | 'network' | 'system';

export type ToolboxToolId = 'network' | 'hosts' | 'env' | 'sysinfo';

export interface ToolboxToolDef {
  id: ToolboxToolId;
  title: string;
  description: string;
  category: Exclude<ToolboxCategory, 'all'>;
  categoryLabel: string;
  icon: IconComponent;
  accentBg: string;
  accentColor: string;
  keywords: string[];
  component: ComponentType;
}

/**
 * Central extensible registry of all Toolbox utilities.
 */
export const TOOLBOX_TOOLS: ToolboxToolDef[] = [
  {
    id: 'network',
    title: '网络与 IP 信息',
    description: '查看本机网卡 IP、网关、DNS、实时网速与系统代理',
    category: 'network',
    categoryLabel: '网络',
    icon: GlobalOutlined,
    accentBg: 'var(--pc-brand-soft-bg)',
    accentColor: 'var(--pc-brand-text)',
    keywords: ['ip', 'ipv4', 'ipv6', '网卡', '代理', 'proxy', 'dns', 'mac', '网关'],
    component: NetworkPanel,
  },
  {
    id: 'hosts',
    title: 'Hosts 文件快捷入口',
    description: '快捷打开系统 hosts 文件、定位目录并刷新 DNS 缓存',
    category: 'network',
    categoryLabel: '网络',
    icon: FileTextOutlined,
    accentBg: 'var(--pc-info-bg)',
    accentColor: 'var(--pc-info)',
    keywords: ['hosts', 'host', '域名', '解析', '记事本', 'etc', 'dns'],
    component: HostsPanel,
  },
  {
    id: 'env',
    title: '环境变量与 PATH 体检',
    description: '查看用户与系统环境变量，检测 PATH 失效或重复目录',
    category: 'system',
    categoryLabel: '系统',
    icon: ControlOutlined,
    accentBg: 'var(--pc-safe-bg)',
    accentColor: 'var(--pc-safe)',
    keywords: ['env', 'path', '环境变量', '系统变量', '用户变量', '体检'],
    component: EnvPathPanel,
  },
  {
    id: 'sysinfo',
    title: '系统与硬件摘要',
    description: '查看系统版本、硬件规格与运行时长',
    category: 'system',
    categoryLabel: '系统',
    icon: DesktopOutlined,
    accentBg: 'var(--pc-caution-bg)',
    accentColor: 'var(--pc-caution)',
    keywords: ['系统', '硬件', '配置', 'cpu', 'gpu', '显卡', '主板', '版本', 'build', '开机'],
    component: SystemInfoPanel,
  },
];

export function getToolboxToolById(id: ToolboxToolId | null): ToolboxToolDef | null {
  if (!id) return null;
  return TOOLBOX_TOOLS.find((t) => t.id === id) ?? null;
}
