import { useEffect } from 'react';
import { ChevronRight, HardDrive, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { ProgressBar, SectionCard } from '@/components/ui/Primitives';
import { HoverTooltip } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { TrimResult } from '@/types';

export function DashboardPage() {
  const drives = useDiskStore((s) => s.drives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);
  const setSelectedDrive = useDiskStore((s) => s.setSelectedDrive);
  const startScan = useDiskStore((s) => s.startScan);

  const snapshot = useMemoryStore((s) => s.snapshot);
  const cleanableBytes = useAppStore((s) => s.cleanableBytes);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  useEffect(() => {
    if (drives.length === 0) fetchDrives();
  }, [drives.length, fetchDrives]);

  const sys = snapshot?.system;
  const topApp = snapshot?.apps.find((a) => !a.isProtected) ?? snapshot?.apps[0];
  const risingApps = (snapshot?.apps ?? []).filter(
    (a) => !a.isProtected && a.trendDelta5m >= 50 * 1024 * 1024
  );

  const tightestDrive = [...drives].sort((a, b) => b.usagePercent - a.usagePercent)[0];

  const handleQuickTrim = async () => {
    try {
      const res = await ipcInvoke<TrimResult>('trim_all_memory');
      pushToast(
        `一键整理完成：修剪 ${res.trimmedCount} 个进程，释放 ${formatBytes(res.freedBytes)}`,
        'safe'
      );
      refreshAuditLogs();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleInspectDrive = (mountPoint: string) => {
    setSelectedDrive(mountPoint);
    setActiveModule('disk');
    startScan(mountPoint).catch((err) => pushToast(formatIpcError(err), 'danger'));
  };

  return (
    <div className="space-y-5">
      {/* Header matching reference screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">系统健康总览</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 tabular">
            {sys ? `${formatBytes(sys.totalPhysical, 2)} 物理内存` : '正在采集系统状态'} ·{' '}
            {drives.length} 个已挂载磁盘分区
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveModule('cleaner')}
            className="px-4 py-2 rounded-lg text-[13px] pc-btn-primary flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            智能清理向导{cleanableBytes > 0 ? ` (${formatBytes(cleanableBytes)})` : ''}
          </button>
          <HoverTooltip content={GLOSSARY.trimMemory} placement="bottom">
            <button
              type="button"
              onClick={handleQuickTrim}
              className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost"
            >
              一键整理内存
            </button>
          </HoverTooltip>
        </div>
      </div>

      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Memory KPI */}
        <div className="rounded-2xl pc-card p-5 space-y-3">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>实时内存占用</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                (sys?.usagePercent ?? 0) >= 85
                  ? 'pc-badge-danger'
                  : (sys?.usagePercent ?? 0) >= 70
                    ? 'pc-badge-caution'
                    : 'pc-badge-safe'
              }`}
            >
              {(sys?.usagePercent ?? 0) >= 85
                ? '偏紧'
                : (sys?.usagePercent ?? 0) >= 70
                  ? '偏高'
                  : '充裕'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="pc-kpi-value font-mono">
              {sys ? `${sys.usagePercent.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[13px] pc-text-sec tabular">
              {sys ? `${formatBytes(sys.usedPhysical)} / ${formatBytes(sys.totalPhysical, 0)}` : ''}
            </span>
          </div>
          <ProgressBar percent={sys?.usagePercent ?? 0} />
          <div className="text-[13px] pc-text-sec flex justify-between gap-2">
            <span className="truncate">
              {topApp
                ? `头号大户：${topApp.displayName} (${formatBytes(topApp.privateWorkingSet)})`
                : '采集进程中...'}
            </span>
            <button
              type="button"
              onClick={() => setActiveModule('memory')}
              className="pc-link hover:underline shrink-0 font-medium inline-flex items-center"
            >
              管理
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Tightest Drive KPI */}
        <div className="rounded-2xl pc-card p-5 space-y-3">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>最紧张分区 ({tightestDrive?.mountPoint ?? '—'})</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                (tightestDrive?.usagePercent ?? 0) >= 85
                  ? 'pc-badge-danger'
                  : (tightestDrive?.usagePercent ?? 0) >= 70
                    ? 'pc-badge-caution'
                    : 'pc-badge-safe'
              }`}
            >
              {(tightestDrive?.usagePercent ?? 0) >= 85
                ? '紧张'
                : (tightestDrive?.usagePercent ?? 0) >= 70
                  ? '注意'
                  : '健康'}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="pc-kpi-value font-mono">
              {tightestDrive ? `${tightestDrive.usagePercent.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[13px] pc-text-sec tabular">
              {tightestDrive
                ? `仅剩 ${formatBytes(tightestDrive.availableBytes)} / ${formatBytes(tightestDrive.totalBytes, 0)}`
                : ''}
            </span>
          </div>
          <ProgressBar percent={tightestDrive?.usagePercent ?? 0} />
          <div className="text-[13px] pc-text-sec flex justify-between gap-2">
            <span className="truncate">
              {tightestDrive ? `${tightestDrive.label} (${tightestDrive.fsType})` : '读取磁盘中'}
            </span>
            {tightestDrive && (
              <button
                type="button"
                onClick={() => handleInspectDrive(tightestDrive.mountPoint)}
                className="pc-link hover:underline shrink-0 font-medium inline-flex items-center"
              >
                深度分析
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Safe Cleanable KPI */}
        <div className="rounded-2xl pc-card p-5 space-y-3">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>安全可清理缓存</span>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium pc-badge-safe">回收站保护</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="pc-kpi-value font-mono" style={{ color: 'var(--pc-safe)' }}>
              {cleanableBytes > 0 ? formatBytes(cleanableBytes) : '待检测'}
            </span>
          </div>
          <p className="text-[13px] pc-text-sec leading-relaxed">
            覆盖系统临时目录、开发包缓存、浏览器静态缓存、回收站，及按需管理员深度清理。
          </p>
          <div className="text-[13px] flex justify-end">
            <button
              type="button"
              onClick={() => setActiveModule('cleaner')}
              className="pc-link hover:underline font-medium inline-flex items-center"
            >
              打开清理中心
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Drives Grid */}
      <SectionCard
        title="各磁盘分区状态"
        subtitle="点击任意分区卡片立即开始空间占比与大户归因分析"
        action={
          <button
            type="button"
            onClick={fetchDrives}
            className="px-3 py-1.5 rounded-lg pc-btn-ghost text-[13px] flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            刷新分区
          </button>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {drives.map((d) => (
            <button
              key={d.mountPoint}
              type="button"
              onClick={() => handleInspectDrive(d.mountPoint)}
              className="text-left rounded-xl pc-elevated p-4 space-y-2.5 hover:border-[var(--pc-brand-soft-border)] transition"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-md pc-badge-brand font-mono text-[13px] font-semibold">
                    {d.mountPoint.replace('\\', '')}
                  </span>
                  <span className="text-[14px] font-medium truncate">
                    {d.label} ({d.fsType})
                  </span>
                </div>
                <span
                  className="text-[13px] font-mono font-semibold tabular shrink-0"
                  style={{
                    color:
                      d.usagePercent >= 85
                        ? 'var(--pc-danger)'
                        : d.usagePercent >= 70
                          ? 'var(--pc-caution)'
                          : 'var(--pc-brand-text)',
                  }}
                >
                  {d.usagePercent.toFixed(1)}%
                </span>
              </div>
              <ProgressBar percent={d.usagePercent} />
              <div className="flex justify-between text-[13px] pc-text-sec tabular">
                <span>已用 {formatBytes(d.usedBytes)}</span>
                <span>可用 {formatBytes(d.availableBytes)}</span>
              </div>
            </button>
          ))}
          {drives.length === 0 && (
            <div className="col-span-full py-6 text-center text-xs pc-text-muted flex flex-col items-center gap-2">
              <HardDrive className="w-6 h-6" />
              <span>正在枚举本机 Windows 分区...</span>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Live Optimization Insights */}
      {risingApps.length > 0 && (
        <SectionCard title="实时内存上涨提醒" subtitle="检测到近 5 分钟内私有工作集增长超过 50 MB 的软件">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {risingApps.slice(0, 4).map((app) => (
              <div
                key={app.groupKey}
                className="flex items-center justify-between gap-3 p-3 rounded-xl pc-elevated"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-medium text-sm flex items-center gap-2">
                    <span className="truncate">{app.displayName}</span>
                    <span className="px-1.5 py-0.5 rounded pc-badge-caution inline-flex items-center gap-1 tabular shrink-0">
                      <TrendingUp className="w-3 h-3" />+{formatBytes(app.trendDelta5m, 0)}
                    </span>
                  </div>
                  <div className="pc-text-sec tabular">
                    当前 {app.processCount} 个进程共占 {formatBytes(app.privateWorkingSet)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModule('memory')}
                  className="px-2.5 py-1.5 rounded-lg pc-btn-ghost shrink-0"
                >
                  去管控
                </button>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
