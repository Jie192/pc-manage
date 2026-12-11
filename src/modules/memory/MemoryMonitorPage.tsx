import { Fragment, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Leaf,
  Pause,
  Play,
  Search,
  Sparkles,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { MemoryLineChart } from '@/modules/memory/MemoryLineChart';
import { SegmentedTabs } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { AppMemoryGroup, EcoModeResult, TrimResult } from '@/types';

type SortKey = 'name' | 'memory' | 'trend';

function priorityLabelToValue(label: string): string {
  switch (label) {
    case '低':
      return 'idle';
    case '低于正常':
      return 'below_normal';
    case '高于正常':
      return 'above_normal';
    case '高':
    case '实时':
      return 'high';
    default:
      return 'normal';
  }
}

export function MemoryMonitorPage() {
  const { snapshot, history, paused, togglePaused } = useMemoryStore();
  const pushToast = useAppStore((s) => s.pushToast);
  const requestConfirm = useAppStore((s) => s.requestConfirm);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'growing' | 'eco' | 'protected'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('memory');
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [trimmingAll, setTrimmingAll] = useState(false);
  const [ecoBusyKey, setEcoBusyKey] = useState<string | null>(null);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name');
    }
  };

  const filteredApps = useMemo(() => {
    const apps = snapshot?.apps ?? [];
    const q = search.trim().toLowerCase();
    const list = apps.filter((a) => {
      if (q && !a.displayName.toLowerCase().includes(q) && !a.exeName.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'growing' && a.trendDelta5m < 50 * 1024 * 1024) return false;
      if (filter === 'eco' && !a.isEcoMode) return false;
      if (filter === 'protected' && !a.isProtected) return false;
      return true;
    });

    const dir = sortAsc ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'name') return a.displayName.localeCompare(b.displayName, 'zh-CN') * dir;
      if (sortKey === 'trend') return (a.trendDelta5m - b.trendDelta5m) * dir;
      return (a.privateWorkingSet - b.privateWorkingSet) * dir;
    });
  }, [snapshot?.apps, search, filter, sortKey, sortAsc]);

  const handleTrimAll = async () => {
    setTrimmingAll(true);
    try {
      const res = await ipcInvoke<TrimResult>('trim_all_memory');
      pushToast(
        `全局工作集整理完成：修剪 ${res.trimmedCount} 个进程，释放 ${formatBytes(res.freedBytes)}（已跳过 ${res.skippedProtected} 个系统保护/白名单进程）`,
        'safe'
      );
      refreshAuditLogs();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setTrimmingAll(false);
    }
  };

  const handleTrimApp = async (app: AppMemoryGroup) => {
    try {
      const res = await ipcInvoke<TrimResult>('trim_process_group', {
        targetLabel: app.displayName,
        processes: app.processes.map((p) => [p.pid, p.name]),
      });
      pushToast(
        `已整理 ${app.displayName} 工作集（${res.trimmedCount} 进程）：释放 ${formatBytes(res.freedBytes)}`,
        'safe'
      );
      refreshAuditLogs();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleTrimSinglePid = async (pid: number, name: string) => {
    try {
      const res = await ipcInvoke<TrimResult>('trim_process_group', {
        targetLabel: `${name} (PID ${pid})`,
        processes: [[pid, name]],
      });
      pushToast(`PID ${pid} 修剪完成：释放 ${formatBytes(res.freedBytes)}`, 'safe');
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleToggleEco = async (app: AppMemoryGroup) => {
    const next = !app.isEcoMode;
    setEcoBusyKey(app.groupKey);
    try {
      const res = await ipcInvoke<EcoModeResult>('toggle_process_eco_mode', {
        processes: app.processes.map((p) => [p.pid, p.name]),
        enabled: next,
      });
      pushToast(
        `${app.displayName} 能效模式已${res.enabled ? '开启' : '关闭'}（已应用到 ${res.updatedCount}/${res.totalCount} 个进程）`,
        res.enabled ? 'safe' : 'brand'
      );
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setEcoBusyKey(null);
    }
  };

  const handlePriorityChange = async (app: AppMemoryGroup, level: string) => {
    try {
      await ipcInvoke<number>('change_process_priority', {
        processes: app.processes.map((p) => [p.pid, p.name]),
        level,
      });
      pushToast(`已更新 ${app.displayName} 进程优先级`, 'brand');
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleKillApp = (app: AppMemoryGroup) => {
    requestConfirm({
      title: `确认结束 ${app.displayName} 全部进程？`,
      description: `即将强制结束 ${app.displayName}（${app.exeName}）共 ${app.processCount} 个进程，当前占用 ${formatBytes(app.privateWorkingSet)}。\n未保存的数据可能会丢失，请确认后继续。`,
      confirmLabel: '结束进程树',
      destructive: true,
      onConfirm: async () => {
        try {
          const count = await ipcInvoke<number>('kill_process_group', {
            targetLabel: app.displayName,
            processes: app.processes.map((p) => [p.pid, p.name]),
          });
          pushToast(`已结束 ${app.displayName} 共 ${count} 个进程`, 'caution');
          refreshAuditLogs();
        } catch (err) {
          pushToast(formatIpcError(err), 'danger');
        }
      },
    });
  };

  const SortIndicator = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return null;
    return sortAsc ? (
      <ArrowUp className="w-3.5 h-3.5 ml-1 inline" style={{ color: 'var(--pc-brand-text)' }} />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 ml-1 inline" style={{ color: 'var(--pc-brand-text)' }} />
    );
  };

  const sys = snapshot?.system;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4 overflow-hidden">
      {/* Header Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">实时内存监控与软件管控</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 flex items-center flex-wrap gap-x-1">
            <span>私有工作集口径对齐任务管理器</span>
            <TermHelp content={GLOSSARY.privateWorkingSet} label="私有工作集" placement="bottom" />
            <span>· 点击表头可排序，点击行可展开子进程</span>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <HoverTooltip content={GLOSSARY.trimMemory} placement="bottom">
            <button
              type="button"
              disabled={trimmingAll}
              onClick={handleTrimAll}
              className="px-4 py-2 rounded-lg text-[13px] pc-btn-primary flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              {trimmingAll ? '整理中...' : '一键整理全部工作集'}
            </button>
          </HoverTooltip>
          <button
            type="button"
            onClick={togglePaused}
            className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost flex items-center gap-1.5"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? '恢复采样' : '暂停采样'}
          </button>
        </div>
      </div>

      {/* Telemetry Row: Live Activity Chart + 4 Metric Cells */}
      <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl pc-card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="font-semibold text-[15px]">物理内存与已提交内存趋势 (1 Hz)</span>
            <div className="flex items-center gap-4 pc-text-sec">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--pc-chart-1)' }} />
                物理已用
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--pc-chart-2)' }} />
                已提交 Commit
                <TermHelp content={GLOSSARY.commitMemory} label="已提交内存" />
              </span>
            </div>
          </div>
          <MemoryLineChart history={history} />
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl pc-card p-4 flex flex-col justify-between">
            <span className="text-[13px] pc-text-sec">物理已用</span>
            <div className="text-xl font-bold font-mono tabular">
              {sys ? formatBytes(sys.usedPhysical) : '—'}
            </div>
            <span className="text-xs pc-text-muted tabular">
              {sys ? `${sys.usagePercent.toFixed(1)}% / ${formatBytes(sys.totalPhysical, 0)}` : '采样中'}
            </span>
          </div>
          <div className="rounded-2xl pc-card p-4 flex flex-col justify-between">
            <span className="text-[13px] pc-text-sec inline-flex items-center">
              当前可用
              <TermHelp content={GLOSSARY.standbyCache} label="Standby 缓存" />
            </span>
            <div className="text-xl font-bold font-mono tabular" style={{ color: 'var(--pc-safe)' }}>
              {sys ? formatBytes(sys.availablePhysical) : '—'}
            </div>
            <span className="text-xs pc-text-muted">含 Standby 缓存</span>
          </div>
          <div className="rounded-2xl pc-card p-4 flex flex-col justify-between">
            <span className="text-[13px] pc-text-sec inline-flex items-center">
              已提交内存
              <TermHelp content={GLOSSARY.commitMemory} label="已提交内存" />
            </span>
            <div className="text-xl font-bold font-mono tabular">
              {sys ? formatBytes(sys.commitTotal) : '—'}
            </div>
            <span className="text-xs pc-text-muted tabular">
              上限 {sys ? formatBytes(sys.commitLimit, 0) : '—'}
            </span>
          </div>
          <div className="rounded-2xl pc-card p-4 flex flex-col justify-between">
            <span className="text-[13px] pc-text-sec inline-flex items-center">
              内核缓冲池
              <TermHelp content={GLOSSARY.kernelPool} label="内核缓冲池" />
            </span>
            <div className="text-xl font-bold font-mono tabular">
              {sys ? formatBytes(sys.kernelPaged + sys.kernelNonpaged) : '—'}
            </div>
            <span className="text-xs pc-text-muted tabular">
              {sys ? `分页 ${formatBytes(sys.kernelPaged, 1)}` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Viewport-fitted Grouped Process Table Card */}
      <div className="flex-1 min-h-[240px] rounded-2xl pc-card p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 pc-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索软件名称或进程..."
                className="pl-9 pr-3 py-1.5 rounded-[10px] text-[13px] pc-elevated outline-none w-56 min-h-[34px]"
              />
            </div>
            <SegmentedTabs
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `全部 (${snapshot?.apps.length ?? 0})` },
                { value: 'growing', label: '持续上涨' },
                { value: 'eco', label: '已开能效' },
                { value: 'protected', label: '系统保护' },
              ]}
            />
          </div>
          <span className="text-xs pc-text-muted tabular">共显示 {filteredApps.length} 个应用</span>
        </div>

        {/* Scrollable inner table with alternating rows & sortable headers */}
        <div className="flex-1 min-h-0 overflow-auto rounded-xl">
          <table className="w-full text-[14px] text-left border-collapse">
            <thead
              className="text-[13px] pc-text-sec border-b pc-divider sticky top-0 z-10"
              style={{ background: 'var(--pc-bg-card)' }}
            >
              <tr>
                <th className="py-2.5 px-3 font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center hover:text-[var(--pc-text)]"
                  >
                    应用程序
                    <SortIndicator col="name" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('memory')}
                    className="inline-flex items-center hover:text-[var(--pc-text)]"
                  >
                    私有工作集
                    <SortIndicator col="memory" />
                  </button>
                  <TermHelp content={GLOSSARY.privateWorkingSet} label="私有工作集" placement="bottom" />
                </th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('trend')}
                    className="inline-flex items-center hover:text-[var(--pc-text)]"
                  >
                    5 分钟趋势
                    <SortIndicator col="trend" />
                  </button>
                </th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                  <span className="inline-flex items-center">
                    优先级
                    <TermHelp content={GLOSSARY.processPriority} label="进程优先级" placement="bottom" />
                  </span>
                </th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                  <span className="inline-flex items-center">
                    管控操作
                    <TermHelp content={`${GLOSSARY.trimMemory}\n${GLOSSARY.ecoMode}`} label="管控操作" placement="bottom" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y pc-divider pc-table-striped">
              {filteredApps.map((app) => {
                const expanded = expandedKeys.has(app.groupKey);
                const ecoBusy = ecoBusyKey === app.groupKey;
                return (
                  <Fragment key={app.groupKey}>
                    <tr
                      onClick={() => toggleExpand(app.groupKey)}
                      className="cursor-pointer pc-row-hover transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <span className="pc-text-muted">
                            {expanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium flex items-center gap-2">
                              <span className="truncate max-w-[230px]">{app.displayName}</span>
                              <span className="text-xs px-2 py-0.5 rounded-full pc-elevated pc-text-sec tabular">
                                {app.processCount} 进程
                              </span>
                            </div>
                            <div className="text-xs font-mono pc-text-muted truncate max-w-[260px]">
                              {app.exeName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold tabular whitespace-nowrap">
                        {formatBytes(app.privateWorkingSet)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-[13px]">
                        {app.trendDelta5m >= 50 * 1024 * 1024 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full pc-badge-caution tabular text-xs font-medium">
                            <TrendingUp className="w-3.5 h-3.5" />+{formatBytes(app.trendDelta5m, 0)}
                          </span>
                        ) : app.trendDelta5m <= -20 * 1024 * 1024 ? (
                          <span className="tabular font-medium" style={{ color: 'var(--pc-safe)' }}>
                            {formatBytes(app.trendDelta5m, 0)}
                          </span>
                        ) : (
                          <span className="pc-text-muted">稳定</span>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap text-[13px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {app.isProtected ? (
                          <span className="px-2 py-0.5 rounded-full pc-badge-danger text-xs font-medium">
                            系统受保护
                          </span>
                        ) : (
                          <select
                            aria-label={`${app.displayName} 优先级`}
                            value={priorityLabelToValue(app.priority)}
                            onChange={(e) => handlePriorityChange(app, e.target.value)}
                            className="px-2.5 py-1 rounded-[8px] pc-elevated text-[13px] outline-none min-h-[30px]"
                          >
                            <option value="idle">低 (空闲)</option>
                            <option value="below_normal">低于正常</option>
                            <option value="normal">正常</option>
                            <option value="above_normal">高于正常</option>
                            <option value="high">高</option>
                          </select>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5 text-[13px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {app.isProtected ? (
                          <span className="pc-text-muted text-[13px]">禁止操作</span>
                        ) : (
                          <>
                            <HoverTooltip content={GLOSSARY.trimMemory}>
                              <button
                                type="button"
                                onClick={() => handleTrimApp(app)}
                                className="px-2.5 py-1.5 rounded-[8px] pc-btn-ghost min-h-[30px]"
                              >
                                修剪内存
                              </button>
                            </HoverTooltip>
                            <HoverTooltip content={GLOSSARY.ecoMode}>
                              <button
                                type="button"
                                disabled={ecoBusy}
                                aria-pressed={app.isEcoMode}
                                onClick={() => handleToggleEco(app)}
                                className={`px-2.5 py-1.5 rounded-[8px] inline-flex items-center gap-1.5 min-h-[30px] transition ${
                                  app.isEcoMode
                                    ? 'pc-badge-safe font-semibold'
                                    : 'pc-btn-ghost pc-text-sec'
                                }`}
                              >
                                <Leaf className="w-3.5 h-3.5" />
                                <span>{app.isEcoMode ? '能效: 开' : '能效: 关'}</span>
                              </button>
                            </HoverTooltip>
                            <button
                              type="button"
                              onClick={() => handleKillApp(app)}
                              className="px-2.5 py-1.5 rounded-[8px] pc-badge-danger inline-flex items-center gap-1 hover:opacity-85 font-medium min-h-[30px]"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              结束
                            </button>
                          </>
                        )}
                      </td>
                    </tr>

                    {expanded &&
                      app.processes.map((proc) => (
                        <tr key={proc.pid} style={{ background: 'var(--pc-bg-elevated)' }} className="text-[13px]">
                          <td className="py-2 pl-10 pr-3 font-mono pc-text-sec">
                            PID {proc.pid} · {proc.name}
                          </td>
                          <td className="py-2 px-3 font-mono tabular pc-text-sec">
                            {formatBytes(proc.privateWorkingSet)}
                          </td>
                          <td className="py-2 px-3 pc-text-muted tabular">
                            提交 {formatBytes(proc.commitBytes)}
                          </td>
                          <td className="py-2 px-3 pc-text-muted">{proc.priority}</td>
                          <td className="py-2 px-3 text-right">
                            {proc.isProtected ? (
                              <span className="pc-text-muted">受保护</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleTrimSinglePid(proc.pid, proc.name)}
                                className="pc-link hover:underline font-medium"
                              >
                                单独修剪
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
