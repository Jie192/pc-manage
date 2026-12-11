import type { ComponentType } from 'react';
import {
  Cpu,
  FileCode2,
  FolderCog,
  Network,
  type LucideIcon,
} from 'lucide-react';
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
  icon: LucideIcon;
  accentBg: string;
  accentColor: string;
  keywords: string[];
  component: ComponentType;
}

/**
 * Central extensible registry of all Toolbox utilities.
 * To add a new mini-tool in the future (e.g., Port Lookup, Ping/DNS Test, Startup Apps):
 * 1. Create a panel component under `src/modules/toolbox/`
 * 2. Append one entry to `TOOLBOX_TOOLS` below.
 * The Hub card grid, category filter, search, breadcrumb header, and back navigation wire up automatically.
 */
export const TOOLBOX_TOOLS: ToolboxToolDef[] = [
  {
    id: 'network',
    title: '网络与 IP 信息',
    description: '查看本机各网卡 IPv4/IPv6、网关、DNS 与 MAC，排查系统代理，按需查询公网 IP 及刷新 DNS。',
    category: 'network',
    categoryLabel: '网络',
    icon: Network,
    accentBg: 'var(--pc-brand-soft-bg)',
    accentColor: 'var(--pc-brand-text)',
    keywords: ['ip', 'ipv4', 'ipv6', '网卡', '公网', '代理', 'proxy', 'dns', 'mac', '网关'],
    component: NetworkPanel,
  },
  {
    id: 'hosts',
    title: 'Hosts 文件快捷入口',
    description: '一键以管理员或只读方式打开系统 hosts 文件、定位所在目录，修改后可立即刷新 DNS 缓存。',
    category: 'network',
    categoryLabel: '网络',
    icon: FileCode2,
    accentBg: 'var(--pc-info-bg)',
    accentColor: 'var(--pc-info)',
    keywords: ['hosts', 'host', '域名', '解析', '记事本', 'etc', 'dns'],
    component: HostsPanel,
  },
  {
    id: 'env',
    title: '环境变量与 PATH 体检',
    description: '分离检索用户与系统环境变量，将 PATH 逐行拆分并高亮失效或重复目录，支持一键定位。',
    category: 'system',
    categoryLabel: '系统',
    icon: FolderCog,
    accentBg: 'var(--pc-safe-bg)',
    accentColor: 'var(--pc-safe)',
    keywords: ['env', 'path', '环境变量', '系统变量', '用户变量', '体检'],
    component: EnvPathPanel,
  },
  {
    id: 'sysinfo',
    title: '系统与硬件摘要',
    description: '快速查看 Windows 版本/Build、CPU、显卡、主板、内存与持续运行时长，支持一键复制配置报告。',
    category: 'system',
    categoryLabel: '系统',
    icon: Cpu,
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
