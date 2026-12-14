import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Input, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BellOutlined,
  ClearOutlined,
  CloseCircleOutlined,
  LineChartOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  RiseOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useMemoryStore, type MemorySubView } from '@/modules/memory/useMemoryStore';
import { MemoryLineChart } from '@/modules/memory/MemoryLineChart';
import { PageLayout } from '@/components/Layout/PageLayout';
import { SegmentedTabs } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { AppMemoryGroup, EcoModeResult, ProcessMemoryItem, TrimResult } from '@/types';

const PRIORITY_OPTIONS = [
  { value: 'idle', label: '低 (空闲)' },
  { value: 'below_normal', label: '低于正常' },
  { value: 'normal', label: '正常' },
  { value: 'above_normal', label: '高于正常' },
  { value: 'high', label: '高' },
];

const FIXED_COL_SUM = 78 + 124 + 110 + 116 + 246; // cpu + memory + trend + priority + actions
const MIN_NAME_COL_WIDTH = 196;
const MIN_TABLE_WIDTH = FIXED_COL_SUM + MIN_NAME_COL_WIDTH;

type MemoryTableRow =
  | {
      rowKey: string;
      kind: 'app';
      app: AppMemoryGroup;
      displayName: string;
      cpuPercent: number;
      privateWorkingSet: number;
      trendDelta5m: number;
      children?: MemoryTableRow[];
    }
  | {
      rowKey: string;
      kind: 'proc';
      app: AppMemoryGroup;
      proc: ProcessMemoryItem;
      displayName: string;
      cpuPercent: number;
      privateWorkingSet: number;
      trendDelta5m: number;
    };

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
  const { snapshot, history, cpuHistory, paused, togglePaused, openRules, backToMonitor, enabledRuleCount } = useMemoryStore();
  const pushToast = useAppStore((s) => s.pushToast);
  const requestConfirm = useAppStore((s) => s.requestConfirm);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [chartMode, setChartMode] = useState<'memory' | 'cpu'>('memory');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'growing' | 'eco' | 'protected'>('all');
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [trimmingAll, setTrimmingAll] = useState(false);
  const [ecoBusyKey, setEcoBusyKey] = useState<string | null>(null);

  // Measure flex table viewport width & height for Antd VirtualTable (requires numeric scroll.x & scroll.y)
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [tableSize, setTableSize] = useState<{ x: number; y: number }>({
    x: MIN_TABLE_WIDTH,
    y: 320,
  });

  useLayoutEffect(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const nextX = Math.max(MIN_TABLE_WIDTH, Math.floor(el.clientWidth));
      const nextY = Math.max(160, Math.floor(el.clientHeight - 40));
      setTableSize((prev) =>
        prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const filteredApps = useMemo(() => {
    const apps = snapshot?.apps ?? [];
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (q && !a.displayName.toLowerCase().includes(q) && !a.exeName.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'growing' && a.trendDelta5m < 50 * 1024 * 1024) return false;
      if (filter === 'eco' && !a.isEcoMode) return false;
      if (filter === 'protected' && !a.isProtected) return false;
      return true;
    });
  }, [snapshot?.apps, search, filter]);

  // Tree data so VirtualTable flattens BOTH parent apps and expanded child processes into one virtual list
  const treeData = useMemo<MemoryTableRow[]>(
    () =>
      filteredApps.map((app) => ({
        rowKey: app.groupKey,
        kind: 'app',
        app,
        displayName: app.displayName,
        cpuPercent: app.cpuPercent ?? 0,
        privateWorkingSet: app.privateWorkingSet,
        trendDelta5m: app.trendDelta5m,
        children:
          app.processes.length > 0
            ? app.processes.map((proc) => ({
                rowKey: `${app.groupKey}::pid-${proc.pid}`,
                kind: 'proc',
                app,
                proc,
                displayName: proc.name,
                cpuPercent: proc.cpuPercent ?? 0,
                privateWorkingSet: proc.privateWorkingSet,
                trendDelta5m: 0,
              }))
            : undefined,
      })),
    [filteredApps]
  );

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

  const handleTrimApp = useCallback(
    async (app: AppMemoryGroup) => {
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
    },
    [pushToast, refreshAuditLogs]
  );

  const handleTrimSinglePid = useCallback(
    async (pid: number, name: string) => {
      try {
        const res = await ipcInvoke<TrimResult>('trim_process_group', {
          targetLabel: `${name} (PID ${pid})`,
          processes: [[pid, name]],
        });
        pushToast(`PID ${pid} 修剪完成：释放 ${formatBytes(res.freedBytes)}`, 'safe');
      } catch (err) {
        pushToast(formatIpcError(err), 'danger');
      }
    },
    [pushToast]
  );

  const handleToggleEco = useCallback(
    async (app: AppMemoryGroup) => {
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
    },
    [pushToast]
  );

  const handlePriorityChange = useCallback(
    async (app: AppMemoryGroup, level: string) => {
      try {
        await ipcInvoke<number>('change_process_priority', {
          processes: app.processes.map((p) => [p.pid, p.name]),
          level,
        });
        pushToast(`已更新 ${app.displayName} 进程优先级`, 'brand');
      } catch (err) {
        pushToast(formatIpcError(err), 'danger');
      }
    },
    [pushToast]
  );

  const handleKillApp = useCallback(
    (app: AppMemoryGroup) => {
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
    },
    [pushToast, refreshAuditLogs, requestConfirm]
  );

  const nameColWidth = Math.max(MIN_NAME_COL_WIDTH, tableSize.x - FIXED_COL_SUM);

  const columns = useMemo<ColumnsType<MemoryTableRow>>(
    () => [
      {
        title: '应用程序',
        dataIndex: 'displayName',
        key: 'displayName',
        width: nameColWidth,
        sorter: (a, b) => a.displayName.localeCompare(b.displayName, 'zh-CN'),
        render: (_, row) => {
          if (row.kind === 'proc') {
            return (
              <span className="font-mono text-[13px] pc-text-sec truncate flex-1 min-w-0">
                PID {row.proc.pid} · {row.proc.name}
              </span>
            );
          }
          const { app } = row;
          return (
            <div className="min-w-0 flex-1">
              <div className="font-medium flex items-center gap-2">
                <span className="truncate">{app.displayName}</span>
                <Tag className="m-0 rounded-full text-[11px] leading-[18px] tabular shrink-0">
                  {app.processCount} 进程
                </Tag>
              </div>
              <div className="text-xs font-mono pc-text-muted truncate">{app.exeName}</div>
            </div>
          );
        },
      },
      {
        title: 'CPU',
        dataIndex: 'cpuPercent',
        key: 'cpuPercent',
        width: 78,
        sorter: (a, b) => a.cpuPercent - b.cpuPercent,
        render: (val: number, row) => (
          <span
            className={`font-mono tabular whitespace-nowrap ${
              row.kind === 'proc' ? 'text-xs' : 'text-[13px] font-medium'
            }`}
            style={{
              color:
                val >= 25
                  ? 'var(--pc-danger)'
                  : val >= 10
                    ? 'var(--pc-caution)'
                    : val >= 0.5
                      ? 'var(--pc-text)'
                      : 'var(--pc-text-muted)',
            }}
          >
            {val.toFixed(1)}%
          </span>
        ),
      },
      {
        title: (
          <span className="inline-flex items-center">
            私有工作集
            <TermHelp content={GLOSSARY.privateWorkingSet} label="私有工作集" placement="bottom" />
          </span>
        ),
        dataIndex: 'privateWorkingSet',
        key: 'privateWorkingSet',
        width: 124,
        sorter: (a, b) => a.privateWorkingSet - b.privateWorkingSet,
        defaultSortOrder: 'descend',
        render: (val: number, row) => (
          <span
            className={`font-mono tabular whitespace-nowrap ${
              row.kind === 'proc' ? 'text-[13px] pc-text-sec' : 'font-semibold'
            }`}
          >
            {formatBytes(val)}
          </span>
        ),
      },
      {
        title: '5 分钟趋势',
        dataIndex: 'trendDelta5m',
        key: 'trendDelta5m',
        width: 110,
        sorter: (a, b) => a.trendDelta5m - b.trendDelta5m,
        render: (delta: number, row) => {
          if (row.kind === 'proc') {
            return (
              <span className="pc-text-muted tabular text-xs whitespace-nowrap">
                提交 {formatBytes(row.proc.commitBytes)}
              </span>
            );
          }
          return delta >= 50 * 1024 * 1024 ? (
            <Tag
              variant="outlined"
              icon={<RiseOutlined />}
              className="m-0 rounded-full text-xs font-medium tabular"
              style={{
                color: 'var(--pc-caution)',
                backgroundColor: 'var(--pc-caution-bg)',
                borderColor: 'var(--pc-caution-border)',
              }}
            >
              +{formatBytes(delta, 0)}
            </Tag>
          ) : delta <= -20 * 1024 * 1024 ? (
            <span className="tabular font-medium text-[13px]" style={{ color: 'var(--pc-safe)' }}>
              {formatBytes(delta, 0)}
            </span>
          ) : (
            <span className="pc-text-muted text-[13px]">稳定</span>
          );
        },
      },
      {
        title: (
          <span className="inline-flex items-center">
            优先级
            <TermHelp content={GLOSSARY.processPriority} label="进程优先级" placement="bottom" />
          </span>
        ),
        key: 'priority',
        width: 116,
        render: (_, row) => {
          if (row.kind === 'proc') {
            return <span className="pc-text-muted text-xs">{row.proc.priority}</span>;
          }
          const { app } = row;
          return (
            <div onClick={(e) => e.stopPropagation()}>
              {app.isProtected ? (
                <Tag
                  variant="outlined"
                  className="m-0 rounded-full text-xs font-medium"
                  style={{
                    color: 'var(--pc-danger)',
                    backgroundColor: 'var(--pc-danger-bg)',
                    borderColor: 'var(--pc-danger-border)',
                  }}
                >
                  系统受保护
                </Tag>
              ) : (
                <Select
                  size="small"
                  aria-label={`${app.displayName} 优先级`}
                  value={priorityLabelToValue(app.priority)}
                  onChange={(val) => handlePriorityChange(app, val)}
                  options={PRIORITY_OPTIONS}
                  popupMatchSelectWidth={false}
                  className="w-[96px]"
                />
              )}
            </div>
          );
        },
      },
      {
        title: (
          <span className="inline-flex items-center">
            管控操作
            <TermHelp
              content={`${GLOSSARY.trimMemory}\n${GLOSSARY.ecoMode}`}
              label="管控操作"
              placement="bottom"
            />
          </span>
        ),
        key: 'actions',
        width: 246,
        align: 'right',
        render: (_, row) => {
          if (row.kind === 'proc') {
            return (
              <div
                className="w-full flex items-center justify-end"
                onClick={(e) => e.stopPropagation()}
              >
                {row.proc.isProtected ? (
                  <span className="pc-text-muted text-xs">受保护</span>
                ) : (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => handleTrimSinglePid(row.proc.pid, row.proc.name)}
                    className="px-0 h-auto text-xs"
                  >
                    单独修剪
                  </Button>
                )}
              </div>
            );
          }

          const { app } = row;
          const ecoBusy = ecoBusyKey === app.groupKey;
          return (
            <div
              className="w-full flex items-center justify-end"
              onClick={(e) => e.stopPropagation()}
            >
              {app.isProtected ? (
                <span className="pc-text-muted text-[13px]">禁止操作</span>
              ) : (
                <Space size={6}>
                  <HoverTooltip content={GLOSSARY.trimMemory}>
                    <Button size="small" onClick={() => handleTrimApp(app)}>
                      修剪内存
                    </Button>
                  </HoverTooltip>
                  <HoverTooltip content={GLOSSARY.ecoMode}>
                    <Button
                      size="small"
                      loading={ecoBusy}
                      icon={<ThunderboltOutlined />}
                      onClick={() => handleToggleEco(app)}
                      style={
                        app.isEcoMode
                          ? {
                              color: 'var(--pc-safe)',
                              backgroundColor: 'var(--pc-safe-bg)',
                              borderColor: 'var(--pc-safe-border)',
                              fontWeight: 600,
                            }
                          : undefined
                      }
                    >
                      {app.isEcoMode ? '能效: 开' : '能效: 关'}
                    </Button>
                  </HoverTooltip>
                  <Button
                    size="small"
                    danger
                    icon={<CloseCircleOutlined />}
                    onClick={() => handleKillApp(app)}
                  >
                    结束
                  </Button>
                </Space>
              )}
            </div>
          );
        },
      },
    ],
    [
      ecoBusyKey,
      handleKillApp,
      handlePriorityChange,
      handleToggleEco,
      handleTrimApp,
      handleTrimSinglePid,
      nameColWidth,
    ]
  );

  const sys = snapshot?.system;
  const cpu = snapshot?.cpu;

  return (
    <PageLayout
      scrollBody={false}
      bodyClassName="gap-4"
      header={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="pc-page-title m-0">进程与性能</h1>
            <p className="text-[13px] pc-text-sec mt-0.5 mb-0 flex items-center flex-wrap gap-x-1">
              <span>CPU 与私有工作集口径对齐任务管理器</span>
              <TermHelp content={GLOSSARY.privateWorkingSet} label="私有工作集" placement="bottom" />
              <span>· 点击表头排序，点击行展开子进程</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedTabs<MemorySubView>
              value="monitor"
              onChange={(next) => (next === 'rules' ? openRules() : backToMonitor())}
              options={[
                {
                  value: 'monitor',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <LineChartOutlined />
                      <span>实时监控</span>
                    </span>
                  ),
                },
                {
                  value: 'rules',
                  label: (
                    <span className="inline-flex items-center gap-1.5 tabular">
                      <BellOutlined />
                      <span>自动化规则{enabledRuleCount > 0 ? ` (${enabledRuleCount})` : ''}</span>
                    </span>
                  ),
                },
              ]}
            />
            <Button
              icon={paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
              onClick={togglePaused}
            >
              {paused ? '恢复采样' : '暂停采样'}
            </Button>
            <HoverTooltip content={GLOSSARY.trimMemory} placement="bottom">
              <Button
                type="primary"
                loading={trimmingAll}
                icon={<ClearOutlined />}
                onClick={handleTrimAll}
              >
                {trimmingAll ? '整理中...' : '一键整理全部工作集'}
              </Button>
            </HoverTooltip>
          </div>
        </div>
      }
    >

      {/* Telemetry Row: Live Activity Chart (Memory / CPU switchable) + 4 Metric Cells */}
      <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl pc-card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-semibold text-[15px]">
                {chartMode === 'cpu' ? 'CPU 实时负载趋势 (1 Hz)' : '物理内存与已提交趋势 (1 Hz)'}
              </span>
              <SegmentedTabs<'memory' | 'cpu'>
                size="small"
                value={chartMode}
                onChange={setChartMode}
                options={[
                  { value: 'memory', label: '内存趋势' },
                  { value: 'cpu', label: 'CPU 趋势' },
                ]}
              />
            </div>
            {chartMode === 'memory' ? (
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
            ) : (
              <div className="flex items-center gap-2 pc-text-sec tabular">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--pc-chart-3)' }} />
                  CPU 总占用
                </span>
                {cpu && (
                  <span className="text-xs pc-text-muted">
                    {cpu.physicalCores}核{cpu.logicalProcessors}线程
                  </span>
                )}
              </div>
            )}
          </div>
          <MemoryLineChart history={history} cpuHistory={cpuHistory} mode={chartMode} />
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl pc-card p-4 flex flex-col justify-between">
            <span className="text-[13px] pc-text-sec">CPU 负载</span>
            <div
              className="text-xl font-bold font-mono tabular"
              style={{
                color:
                  (cpu?.usagePercent ?? 0) >= 80
                    ? 'var(--pc-danger)'
                    : (cpu?.usagePercent ?? 0) >= 50
                      ? 'var(--pc-caution)'
                      : 'var(--pc-text)',
              }}
            >
              {cpu ? `${cpu.usagePercent.toFixed(1)}%` : '—'}
            </div>
            <span className="text-xs pc-text-muted tabular truncate" title={cpu?.cpuName}>
              {cpu ? `${cpu.physicalCores}C / ${cpu.logicalProcessors}T` : '采样中'}
            </span>
          </div>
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
              已提交 / 内核池
              <TermHelp content={GLOSSARY.commitMemory} label="已提交内存" />
            </span>
            <div className="text-xl font-bold font-mono tabular">
              {sys ? formatBytes(sys.commitTotal) : '—'}
            </div>
            <span className="text-xs pc-text-muted tabular truncate">
              {sys
                ? `内核池 ${formatBytes(sys.kernelPaged + sys.kernelNonpaged, 1)}`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Viewport-fitted Virtualized Grouped Process Table (Ant Design Virtual Table) */}
      <div className="flex-1 min-h-[240px] rounded-2xl pc-card p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Input
              allowClear
              prefix={<SearchOutlined className="pc-text-muted" />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索软件名称或进程..."
              className="w-56"
            />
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

        <div ref={tableWrapRef} className="flex-1 min-h-0 overflow-hidden rounded-xl">
          <Table<MemoryTableRow>
            virtual
            rowKey="rowKey"
            size="small"
            columns={columns}
            dataSource={treeData}
            pagination={false}
            scroll={{ x: tableSize.x, y: tableSize.y }}
            rowClassName={(record) => (record.kind === 'proc' ? 'pc-mem-child-row' : '')}
            className="pc-antd-flex-table pc-antd-table-striped"
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="没有匹配的应用进程"
                />
              ),
            }}
            expandable={{
              expandedRowKeys: expandedKeys,
              expandRowByClick: true,
              indentSize: 16,
              rowExpandable: (record) => record.kind === 'app' && Boolean(record.children?.length),
              onExpandedRowsChange: (keys) => setExpandedKeys(keys.map(String)),
            }}
          />
        </div>
      </div>
    </PageLayout>
  );
}
