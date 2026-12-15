import { useEffect, useMemo, useState } from 'react';
import { Button, Popover, Tag } from 'antd';
import {
  AlertOutlined,
  CheckCircleOutlined,
  ClearOutlined,
  DownOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
  HddOutlined,
  RightOutlined,
  RiseOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { PageLayout } from '@/components/Layout/PageLayout';
import { HoverTooltip } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { useStorageStore } from '@/modules/storage/useStorageStore';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useNetworkTelemetryStore } from '@/modules/dashboard/useNetworkTelemetryStore';
import { VitalsCockpit } from '@/modules/dashboard/VitalsCockpit';
import { TopResourcesPanel } from '@/modules/dashboard/TopResourcesPanel';
import { StorageDrivesPanel } from '@/modules/dashboard/StorageDrivesPanel';
import { QuickOpsAndActivityRow } from '@/modules/dashboard/QuickOpsAndActivityRow';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import { formatBytes, formatDuration } from '@/utils/format';
import type { TrimResult } from '@/types';

const RISING_THRESHOLD_BYTES = 50 * 1024 * 1024;
const CLEANABLE_HINT_THRESHOLD = 100 * 1024 * 1024;

interface HealthInsight {
  id: string;
  severity: 'danger' | 'caution' | 'safe';
  icon: React.ReactNode;
  text: string;
  actionLabel: string;
  onAction: () => void;
}

export function DashboardPage() {
  const drives = useDiskStore((s) => s.drives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);
  const setSelectedDrive = useDiskStore((s) => s.setSelectedDrive);
  const startScan = useDiskStore((s) => s.startScan);

  const snapshot = useMemoryStore((s) => s.snapshot);
  const backToMonitor = useMemoryStore((s) => s.backToMonitor);

  const netSnapshot = useNetworkTelemetryStore((s) => s.snapshot);

  const sysSummary = useToolboxStore((s) => s.sysSummary);
  const network = useToolboxStore((s) => s.network);
  const loadSysSummary = useToolboxStore((s) => s.loadSysSummary);
  const loadNetwork = useToolboxStore((s) => s.loadNetwork);
  const openToolboxTool = useToolboxStore((s) => s.openTool);

  const openStorageSubView = useStorageStore((s) => s.openSubView);

  const cleanableBytes = useAppStore((s) => s.cleanableBytes);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [trimmingAll, setTrimmingAll] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);

  useEffect(() => {
    if (drives.length === 0) fetchDrives();
    if (isTauriRuntime()) {
      if (!sysSummary) loadSysSummary(true);
      if (!network) loadNetwork(true);
    }
  }, [drives.length, fetchDrives, sysSummary, loadSysSummary, network, loadNetwork]);

  const sys = snapshot?.system;
  const cpu = snapshot?.cpu;

  const handleQuickTrimAll = async () => {
    if (trimmingAll) return;
    setTrimmingAll(true);
    try {
      const res = await ipcInvoke<TrimResult>('trim_all_memory');
      pushToast(
        `已修剪 ${res.trimmedCount} 个进程，释放 ${formatBytes(res.freedBytes)}`,
        'safe'
      );
      refreshAuditLogs();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setTrimmingAll(false);
    }
  };

  const handleOpenSmartClean = () => {
    openStorageSubView('smart-clean');
    setActiveModule('storage');
  };

  const insights = useMemo<HealthInsight[]>(() => {
    const items: HealthInsight[] = [];

    // 1. Tight disk drive warning
    const tightest = [...drives].sort((a, b) => b.usagePercent - a.usagePercent)[0];
    if (tightest && tightest.usagePercent >= 80) {
      const driveLetter = tightest.mountPoint.replace('\\', '');
      items.push({
        id: `drive-${driveLetter}`,
        severity: tightest.usagePercent >= 85 ? 'danger' : 'caution',
        icon: <HddOutlined />,
        text: `${driveLetter} 盘空间紧张 (${tightest.usagePercent.toFixed(1)}%，仅剩 ${formatBytes(tightest.availableBytes, 1)})`,
        actionLabel: '深度分析',
        onAction: () => {
          setSelectedDrive(tightest.mountPoint);
          openStorageSubView('disk');
          setActiveModule('storage');
          startScan(tightest.mountPoint).catch((err) => pushToast(formatIpcError(err), 'danger'));
        },
      });
    }

    // 2. High memory pressure
    if (sys && sys.usagePercent >= 75) {
      items.push({
        id: 'mem-pressure',
        severity: sys.usagePercent >= 85 ? 'danger' : 'caution',
        icon: <ThunderboltOutlined />,
        text: `物理内存占用偏高 (${sys.usagePercent.toFixed(1)}%，可用 ${formatBytes(sys.availablePhysical, 1)})`,
        actionLabel: '整理内存',
        onAction: handleQuickTrimAll,
      });
    }

    // 3. Sustained rising memory apps
    const rising = (snapshot?.apps ?? []).filter(
      (a) => !a.isProtected && a.trendDelta5m >= RISING_THRESHOLD_BYTES
    );
    if (rising.length > 0) {
      const topRising = [...rising].sort((a, b) => b.trendDelta5m - a.trendDelta5m)[0];
      items.push({
        id: 'mem-rising',
        severity: 'caution',
        icon: <RiseOutlined />,
        text:
          rising.length === 1
            ? `${topRising.displayName} 近 5m 上涨 +${formatBytes(topRising.trendDelta5m, 0)}`
            : `${rising.length} 个软件近 5m 内存上涨（最高 ${topRising.displayName} +${formatBytes(topRising.trendDelta5m, 0)}）`,
        actionLabel: '查看进程',
        onAction: () => {
          backToMonitor();
          setActiveModule('memory');
        },
      });
    }

    // 4. High CPU load
    if (cpu && cpu.usagePercent >= 80) {
      items.push({
        id: 'cpu-busy',
        severity: 'danger',
        icon: <AlertOutlined />,
        text: `CPU 当前持续繁忙 (${cpu.usagePercent.toFixed(1)}%)`,
        actionLabel: '进程管控',
        onAction: () => {
          backToMonitor();
          setActiveModule('memory');
        },
      });
    }

    // 5. System proxy active notice
    const proxy = netSnapshot?.proxy ?? network?.proxy;
    if (proxy?.enabled || proxy?.autoConfigUrl) {
      items.push({
        id: 'proxy-active',
        severity: 'caution',
        icon: <GlobalOutlined />,
        text: `系统代理已开启 (${proxy.enabled && proxy.server ? proxy.server : 'PAC'})`,
        actionLabel: '网络排查',
        onAction: () => {
          openToolboxTool('network');
          setActiveModule('toolbox');
        },
      });
    }

    // 6. Reclaimable safe cache
    if (cleanableBytes >= CLEANABLE_HINT_THRESHOLD) {
      items.push({
        id: 'cleanable-cache',
        severity: 'safe',
        icon: <ClearOutlined />,
        text: `检测到 ${formatBytes(cleanableBytes)} 安全可清理缓存`,
        actionLabel: '去清理',
        onAction: handleOpenSmartClean,
      });
    }

    return items;
  }, [
    drives,
    sys,
    snapshot?.apps,
    cpu,
    netSnapshot?.proxy,
    network?.proxy,
    cleanableBytes,
    setSelectedDrive,
    openStorageSubView,
    setActiveModule,
    startScan,
    pushToast,
    backToMonitor,
    openToolboxTool,
  ]);

  const dangerCount = insights.filter((i) => i.severity === 'danger').length;
  const cautionCount = insights.filter((i) => i.severity === 'caution').length;

  useEffect(() => {
    if (insights.length === 0 && insightsOpen) {
      setInsightsOpen(false);
    }
  }, [insights.length, insightsOpen]);

  const healthBadge =
    dangerCount > 0
      ? {
          icon: <ExclamationCircleOutlined />,
          label: `${insights.length} 项需关注`,
          color: 'var(--pc-danger)',
          bg: 'var(--pc-danger-bg)',
          border: 'var(--pc-danger-border)',
        }
      : cautionCount > 0
        ? {
            icon: <AlertOutlined />,
            label: `${insights.length} 项提醒`,
            color: 'var(--pc-caution)',
            bg: 'var(--pc-caution-bg)',
            border: 'var(--pc-caution-border)',
          }
        : insights.length > 0
          ? {
              icon: <CheckCircleOutlined />,
              label: `${insights.length} 项建议`,
              color: 'var(--pc-safe)',
              bg: 'var(--pc-safe-bg)',
              border: 'var(--pc-safe-border)',
            }
          : {
              icon: <CheckCircleOutlined />,
              label: '运行良好',
              color: 'var(--pc-safe)',
              bg: 'var(--pc-safe-bg)',
              border: 'var(--pc-safe-border)',
            };

  const insightsPopoverContent = (
    <div className="w-[340px] max-w-[calc(100vw-48px)] space-y-1.5">
      {insights.length > 0 ? (
        insights.map((item) => {
          const palette =
            item.severity === 'danger'
              ? {
                  color: 'var(--pc-danger)',
                  bg: 'var(--pc-danger-bg)',
                  border: 'var(--pc-danger-border)',
                }
              : item.severity === 'caution'
                ? {
                    color: 'var(--pc-caution)',
                    bg: 'var(--pc-caution-bg)',
                    border: 'var(--pc-caution-border)',
                  }
                : {
                    color: 'var(--pc-safe)',
                    bg: 'var(--pc-safe-bg)',
                    border: 'var(--pc-safe-border)',
                  };
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setInsightsOpen(false);
                item.onAction();
              }}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-xs text-left transition hover:brightness-95 dark:hover:brightness-110"
              style={{
                background: palette.bg,
                borderColor: palette.border,
                color: 'var(--pc-text)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span style={{ color: palette.color }} className="shrink-0">
                  {item.icon}
                </span>
                <span className="truncate tabular" title={item.text}>
                  {item.text}
                </span>
              </div>
              <span
                className="inline-flex items-center gap-0.5 font-semibold shrink-0"
                style={{ color: palette.color }}
              >
                <span>{item.actionLabel}</span>
                <RightOutlined className="text-[10px]" />
              </span>
            </button>
          );
        })
      ) : (
        <div className="py-2 text-center text-xs pc-text-muted">当前运行良好，暂无提醒</div>
      )}
    </div>
  );

  const subtitleParts = useMemo(() => {
    const parts: string[] = [];
    if (sysSummary?.hostname) parts.push(sysSummary.hostname);
    if (sysSummary?.osName) {
      parts.push(
        `${sysSummary.osName}${sysSummary.displayVersion ? ` ${sysSummary.displayVersion}` : ''}`
      );
    }
    if (sysSummary && sysSummary.uptimeSeconds > 0) {
      parts.push(`已运行 ${formatDuration(sysSummary.uptimeSeconds)}`);
    }
    if (cpu) {
      parts.push(`${cpu.physicalCores}核${cpu.logicalProcessors}线程`);
    }
    if (sys) {
      parts.push(`${formatBytes(sys.totalPhysical, 0)} 内存`);
    }
    if (parts.length === 0) {
      parts.push('正在加载系统信息…');
    }
    return parts;
  }, [sysSummary, cpu, sys]);

  return (
    <PageLayout
      bodyClassName="pc-dashboard-scope space-y-3.5"
      header={
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="pc-page-title m-0 shrink-0">系统总览</h1>
              {insights.length > 0 ? (
                <Popover
                  open={insightsOpen}
                  onOpenChange={setInsightsOpen}
                  trigger="click"
                  placement="bottomLeft"
                  arrow={false}
                  content={insightsPopoverContent}
                  styles={{ container: { padding: 10 } }}
                >
                  <button
                    type="button"
                    aria-label="查看当前系统提醒"
                    aria-expanded={insightsOpen}
                    className="inline-flex items-center gap-1.5 rounded-full border text-xs font-medium px-2.5 py-0.5 leading-[18px] whitespace-nowrap transition hover:brightness-95 dark:hover:brightness-110 shrink-0"
                    style={{
                      color: healthBadge.color,
                      backgroundColor: healthBadge.bg,
                      borderColor: healthBadge.border,
                    }}
                  >
                    {healthBadge.icon}
                    <span className="tabular">{healthBadge.label}</span>
                    <DownOutlined
                      className={`text-[9px] transition-transform duration-150 ${
                        insightsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </Popover>
              ) : (
                <Tag
                  variant="outlined"
                  icon={healthBadge.icon}
                  className="m-0 rounded-full text-xs font-medium px-2.5 py-0.5 leading-[18px] whitespace-nowrap shrink-0"
                  style={{
                    color: healthBadge.color,
                    backgroundColor: healthBadge.bg,
                    borderColor: healthBadge.border,
                  }}
                >
                  {healthBadge.label}
                </Tag>
              )}
            </div>
            <p className="text-[12.5px] pc-text-sec mt-0.5 mb-0 truncate tabular">
              {subtitleParts.join(' · ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <HoverTooltip content={GLOSSARY.trimMemory} placement="bottom">
              <Button
                loading={trimmingAll}
                icon={<ThunderboltOutlined />}
                onClick={handleQuickTrimAll}
              >
                {trimmingAll ? '整理中…' : '整理内存'}
              </Button>
            </HoverTooltip>

            <Button type="primary" icon={<ClearOutlined />} onClick={handleOpenSmartClean}>
              智能清理{cleanableBytes > 0 ? ` · ${formatBytes(cleanableBytes, 0)}` : ''}
            </Button>
          </div>
        </header>
      }
    >
      {/* Row 1: 4-Column Subgrid Live Vitals Cockpit (CPU · Memory · Network · Storage) */}
      <VitalsCockpit />

      {/* Row 2: Operational Split (Top Resource Consumers 7fr + Storage Partitions 5fr) */}
      <section aria-label="资源排行与磁盘分区" className="pc-bento-main">
        <TopResourcesPanel />
        <StorageDrivesPanel />
      </section>

      {/* Row 3: Network Quick Ops + Recent Audit Activity & Hardware Summary */}
      <QuickOpsAndActivityRow />
    </PageLayout>
  );
}
