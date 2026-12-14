import { useMemo, useState } from 'react';
import { Button, Segmented, Tag } from 'antd';
import {
  CheckCircleOutlined,
  CompressOutlined,
  LockOutlined,
  RightOutlined,
  RiseOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { AppMemoryGroup, EcoModeResult, TrimResult } from '@/types';

type ResourceTab = 'memory' | 'cpu' | 'rising';

const RISING_THRESHOLD_BYTES = 50 * 1024 * 1024;
const MAX_ROWS = 6;

export function TopResourcesPanel() {
  const snapshot = useMemoryStore((s) => s.snapshot);
  const enabledRuleCount = useMemoryStore((s) => s.enabledRuleCount);
  const backToMonitor = useMemoryStore((s) => s.backToMonitor);
  const openRules = useMemoryStore((s) => s.openRules);

  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [tab, setTab] = useState<ResourceTab>('memory');
  const [busyTrimKey, setBusyTrimKey] = useState<string | null>(null);
  const [busyEcoKey, setBusyEcoKey] = useState<string | null>(null);

  const apps = snapshot?.apps ?? [];
  const sys = snapshot?.system;

  const risingApps = useMemo(
    () =>
      apps
        .filter((a) => !a.isProtected && a.trendDelta5m >= RISING_THRESHOLD_BYTES)
        .sort((a, b) => b.trendDelta5m - a.trendDelta5m),
    [apps]
  );

  const displayedApps = useMemo(() => {
    if (tab === 'rising') {
      return risingApps.slice(0, MAX_ROWS);
    }
    if (tab === 'cpu') {
      return [...apps]
        .filter((a) => !a.isProtected)
        .sort((a, b) => b.cpuPercent - a.cpuPercent || b.privateWorkingSet - a.privateWorkingSet)
        .slice(0, MAX_ROWS);
    }
    // Default: top RAM consumers (prioritize user apps so actions are immediately useful)
    const userApps = apps.filter((a) => !a.isProtected);
    const pool = userApps.length >= 3 ? userApps : apps;
    return [...pool]
      .sort((a, b) => b.privateWorkingSet - a.privateWorkingSet)
      .slice(0, MAX_ROWS);
  }, [apps, risingApps, tab]);

  const maxBarValue = useMemo(() => {
    if (displayedApps.length === 0) return 1;
    if (tab === 'cpu') {
      return Math.max(10, ...displayedApps.map((a) => a.cpuPercent));
    }
    if (tab === 'rising') {
      return Math.max(RISING_THRESHOLD_BYTES, ...displayedApps.map((a) => a.trendDelta5m));
    }
    return Math.max(1, ...displayedApps.map((a) => a.privateWorkingSet));
  }, [displayedApps, tab]);

  const handleOpenMonitor = () => {
    backToMonitor();
    setActiveModule('memory');
  };

  const handleOpenRules = () => {
    openRules();
    setActiveModule('memory');
  };

  const handleTrimApp = async (app: AppMemoryGroup) => {
    if (busyTrimKey) return;
    setBusyTrimKey(app.groupKey);
    try {
      const res = await ipcInvoke<TrimResult>('trim_process_group', {
        targetLabel: app.displayName,
        processes: app.processes.map((p) => [p.pid, p.name]),
      });
      pushToast(
        `已修剪 ${app.displayName}（${res.trimmedCount} 进程）：释放 ${formatBytes(res.freedBytes)}`,
        'safe'
      );
      refreshAuditLogs();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setBusyTrimKey(null);
    }
  };

  const handleToggleEco = async (app: AppMemoryGroup) => {
    if (busyEcoKey) return;
    const next = !app.isEcoMode;
    setBusyEcoKey(app.groupKey);
    try {
      const res = await ipcInvoke<EcoModeResult>('toggle_process_eco_mode', {
        processes: app.processes.map((p) => [p.pid, p.name]),
        enabled: next,
      });
      pushToast(
        `${app.displayName} 能效模式已${res.enabled ? '开启' : '关闭'}（${res.updatedCount}/${res.totalCount} 进程）`,
        res.enabled ? 'safe' : 'brand'
      );
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setBusyEcoKey(null);
    }
  };

  return (
    <article className="rounded-2xl pc-card p-4 flex flex-col justify-between gap-3 min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="pc-section-title m-0">实时资源占用</h2>
          <span className="text-xs pc-text-muted tabular">
            {apps.length > 0
              ? tab === 'rising'
                ? `${risingApps.length} 项上涨 / ${apps.length}`
                : `Top ${Math.min(MAX_ROWS, apps.length)} / ${apps.length}`
              : '采样中'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented<ResourceTab>
            size="small"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'memory', label: '内存排行' },
              { value: 'cpu', label: 'CPU 排行' },
              {
                value: 'rising',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <span>5m 上涨</span>
                    {risingApps.length > 0 && (
                      <span
                        className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono font-semibold"
                        style={{
                          background: 'var(--pc-caution-bg)',
                          color: 'var(--pc-caution)',
                        }}
                      >
                        {risingApps.length}
                      </span>
                    )}
                  </span>
                ),
              },
            ]}
          />

          <Button
            type="link"
            size="small"
            onClick={handleOpenMonitor}
            icon={<RightOutlined />}
            iconPlacement="end"
            className="px-1 font-medium shrink-0"
          >
            全部进程
          </Button>
        </div>
      </header>

      {/* Live App Rows */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          displayedApps.length > 0 ? 'justify-start' : 'justify-center'
        }`}
      >
        {displayedApps.length > 0 ? (
          <ul className="divide-y pc-divider list-none m-0 p-0">
            {displayedApps.map((app, index) => {
              const rawBarVal =
                tab === 'cpu'
                  ? app.cpuPercent
                  : tab === 'rising'
                    ? app.trendDelta5m
                    : app.privateWorkingSet;
              const barPct = Math.max(3, Math.min(100, (rawBarVal / maxBarValue) * 100));
              const isHighCpu = app.cpuPercent >= 25;
              const isRising = app.trendDelta5m >= RISING_THRESHOLD_BYTES;
              const barColor =
                tab === 'rising'
                  ? 'var(--pc-caution)'
                  : tab === 'cpu'
                    ? isHighCpu
                      ? 'var(--pc-danger)'
                      : app.cpuPercent >= 10
                        ? 'var(--pc-caution)'
                        : 'var(--pc-chart-1)'
                    : 'var(--pc-chart-1)';

              return (
                <li
                  key={app.groupKey}
                  className="py-2 first:pt-0.5 last:pb-0.5 flex items-center gap-3 min-w-0"
                >
                  {/* Rank */}
                  <span className="w-5 text-[11px] font-mono pc-text-muted tabular text-center shrink-0">
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  {/* Name + Inline Proportion Bar */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-[13px] font-medium truncate"
                        title={app.exePath ?? app.exeName}
                      >
                        {app.displayName}
                      </span>
                      <span className="text-[11px] pc-text-muted tabular shrink-0">
                        {app.processCount}进程
                      </span>
                      {app.isEcoMode && (
                        <Tag
                          variant="outlined"
                          className="m-0 rounded text-[10px] px-1 leading-[16px] shrink-0"
                          style={{
                            color: 'var(--pc-safe)',
                            backgroundColor: 'var(--pc-safe-bg)',
                            borderColor: 'var(--pc-safe-border)',
                          }}
                        >
                          能效
                        </Tag>
                      )}
                      {isRising && (
                        <Tag
                          variant="outlined"
                          className="m-0 rounded text-[10px] font-mono tabular px-1 leading-[16px] shrink-0"
                          style={{
                            color: 'var(--pc-caution)',
                            backgroundColor: 'var(--pc-caution-bg)',
                            borderColor: 'var(--pc-caution-border)',
                          }}
                        >
                          <RiseOutlined className="mr-0.5" />+{formatBytes(app.trendDelta5m, 0)}
                        </Tag>
                      )}
                    </div>

                    {/* Visual proportion bar */}
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ background: 'var(--pc-segment-track)' }}
                    >
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${barPct.toFixed(1)}%`,
                          background: barColor,
                        }}
                      />
                    </div>
                  </div>

                  {/* Dual Live Metrics (RAM + CPU) */}
                  <div className="w-[104px] text-right shrink-0 tabular">
                    {tab === 'cpu' ? (
                      <>
                        <div
                          className="text-[13px] font-mono font-semibold leading-tight"
                          style={{
                            color: isHighCpu
                              ? 'var(--pc-danger)'
                              : app.cpuPercent >= 10
                                ? 'var(--pc-caution)'
                                : 'var(--pc-text)',
                          }}
                        >
                          {app.cpuPercent.toFixed(1)}%
                        </div>
                        <div className="text-[11px] font-mono pc-text-muted leading-tight mt-0.5">
                          {formatBytes(app.privateWorkingSet, 1)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[13px] font-mono font-semibold leading-tight">
                          {formatBytes(app.privateWorkingSet, 1)}
                        </div>
                        <div className="text-[11px] font-mono pc-text-muted leading-tight mt-0.5">
                          CPU {app.cpuPercent.toFixed(1)}%
                        </div>
                      </>
                    )}
                  </div>

                  {/* Direct Controls */}
                  <div className="flex items-center gap-1 shrink-0">
                    {app.isProtected ? (
                      <span className="inline-flex items-center gap-1 text-[11px] pc-text-muted px-2">
                        <LockOutlined />
                        保护
                      </span>
                    ) : (
                      <>
                        <HoverTooltip content={GLOSSARY.trimMemory}>
                          <Button
                            size="small"
                            loading={busyTrimKey === app.groupKey}
                            icon={<CompressOutlined />}
                            aria-label={`修剪 ${app.displayName} 内存`}
                            onClick={() => handleTrimApp(app)}
                          >
                            修剪
                          </Button>
                        </HoverTooltip>
                        <HoverTooltip content={GLOSSARY.ecoMode}>
                          <Button
                            size="small"
                            loading={busyEcoKey === app.groupKey}
                            icon={<ThunderboltOutlined />}
                            aria-label={`${app.isEcoMode ? '关闭' : '开启'} ${app.displayName} 能效模式`}
                            onClick={() => handleToggleEco(app)}
                            style={
                              app.isEcoMode
                                ? {
                                    color: 'var(--pc-safe)',
                                    backgroundColor: 'var(--pc-safe-bg)',
                                    borderColor: 'var(--pc-safe-border)',
                                  }
                                : undefined
                            }
                          />
                        </HoverTooltip>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : tab === 'rising' ? (
          <div className="rounded-xl pc-elevated p-4 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 text-[18px]"
              style={{ background: 'var(--pc-safe-bg)', color: 'var(--pc-safe)' }}
            >
              <CheckCircleOutlined />
            </span>
            <div className="min-w-0 space-y-0.5">
              <div className="text-[13px] font-medium">近 5 分钟无异常内存上涨</div>
              <p className="text-xs pc-text-sec m-0 leading-relaxed">
                所有应用私有工作集增幅均低于 50 MB。你可切回{' '}
                <button
                  type="button"
                  onClick={() => setTab('memory')}
                  className="pc-link hover:underline font-medium"
                >
                  内存排行
                </button>{' '}
                直接管理常驻大户，或配置{' '}
                <button
                  type="button"
                  onClick={handleOpenRules}
                  className="pc-link hover:underline font-medium"
                >
                  自动管控规则
                </button>
                。
              </p>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-xs pc-text-muted">
            正在采集实时进程与资源数据…
          </div>
        )}
      </div>

      <footer className="pt-2.5 border-t pc-divider flex flex-wrap items-center justify-between gap-2 text-xs pc-text-muted">
        <div className="inline-flex items-center gap-1.5 flex-wrap tabular">
          <span className="inline-flex items-center">
            内核池
            <TermHelp content={GLOSSARY.kernelPool} label="内核缓冲池" />
          </span>
          <span className="font-mono">
            分页 {sys ? formatBytes(sys.kernelPaged, 0) : '—'} · 非分页{' '}
            {sys ? formatBytes(sys.kernelNonpaged, 0) : '—'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleOpenRules}
          className="pc-link hover:underline font-medium inline-flex items-center gap-1 tabular"
        >
          <span>自动规则：{enabledRuleCount} 条运行中</span>
          <RightOutlined className="text-[10px]" />
        </button>
      </footer>
    </article>
  );
}
