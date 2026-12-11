import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  FolderSearch,
} from 'lucide-react';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { TreemapView } from '@/modules/disk/TreemapView';
import { prepareTreemapNodes } from '@/modules/disk/squarify';
import { RiskBadge, SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes, formatRelativeTime } from '@/utils/format';
import type { CleanExecutionResult, DiskNodeItem, RiskLevel } from '@/types';

const CAT_COLORS = [
  'var(--pc-chart-1)',
  'var(--pc-chart-2)',
  'var(--pc-chart-3)',
  'var(--pc-chart-4)',
  'var(--pc-chart-5)',
  'var(--pc-chart-6)',
];

export function DiskExplorerPage() {
  const {
    drives,
    selectedDrive,
    customPath,
    scanning,
    progress,
    summary,
    breadcrumbs,
    children,
    fetchDrives,
    setSelectedDrive,
    setCustomPath,
    startScan,
    cancelScan,
    clearScan,
    navigateToNode,
  } = useDiskStore();

  const pushToast = useAppStore((s) => s.pushToast);
  const requestConfirm = useAppStore((s) => s.requestConfirm);
  const addWhitelist = useAppStore((s) => s.addWhitelist);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [subView, setSubView] = useState<'treemap' | 'largefiles' | 'categories'>('treemap');
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null);
  const listParentRef = useRef<HTMLDivElement>(null);

  const { colorById } = useMemo(() => prepareTreemapNodes(children), [children]);
  const parentBreadcrumb =
    breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;

  useEffect(() => {
    setHoveredNodeId(null);
  }, [children]);

  useEffect(() => {
    if (drives.length === 0) {
      fetchDrives();
    }
  }, [drives.length, fetchDrives]);

  const rowVirtualizer = useVirtualizer({
    count: children.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 56,
    overscan: 8,
  });

  const handleStartScan = async (target?: string) => {
    const root = (target ?? customPath.trim()) || selectedDrive;
    if (!root) {
      pushToast('请先选择一个磁盘分区或输入要分析的目录路径', 'caution');
      return;
    }
    try {
      await startScan(root);
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleReveal = async (path: string) => {
    try {
      await ipcInvoke('reveal_in_explorer', { path });
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleTrashItem = (item: DiskNodeItem) => {
    if (item.isProtected) {
      pushToast('该路径受系统关键路径保护，禁止删除', 'danger');
      return;
    }
    const lowerPath = item.path.toLowerCase();
    const matchedDrive = drives.find((d) => lowerPath.startsWith(d.mountPoint.toLowerCase()));
    const isNonLocalDrive = matchedDrive ? matchedDrive.driveKind !== '本地磁盘' : item.path.startsWith('\\\\');
    const isVeryLarge = item.sizeBytes >= 4 * 1024 * 1024 * 1024;
    const extraWarning = isNonLocalDrive
      ? '\n\n⚠️ 注意：该项位于非本地磁盘（移动盘/网络盘等），Windows 回收站可能不支持，操作可能失败或直接永久删除，请谨慎确认！'
      : isVeryLarge
        ? '\n\n⚠️ 注意：该项体积超过 4 GB，若超出当前分区回收站容量上限，Windows 可能无法移入回收站或直接永久删除，请谨慎确认！'
        : '';

    requestConfirm({
      title: '确认移入 Windows 回收站？',
      description: `即将把以下项目移入回收站（常规本地文件可从回收站还原）：\n${item.path}\n占用空间：${formatBytes(item.sizeBytes)}${extraWarning}`,
      confirmLabel: '移入回收站',
      destructive: true,
      onConfirm: async () => {
        try {
          const res = await ipcInvoke<CleanExecutionResult>('trash_paths', {
            paths: [item.path],
          });
          if (res.cleanedItems > 0) {
            pushToast(`已移入回收站，释放 ${formatBytes(res.freedBytes)}`, 'safe');
            refreshAuditLogs();
            fetchDrives();
            if (summary) {
              startScan(summary.rootPath).catch(() => {});
            }
          } else if (res.skippedProtected > 0) {
            pushToast('该路径位于系统保护或白名单中，已跳过', 'caution');
          } else {
            pushToast(res.errors[0] || '文件可能被占用，未能移入回收站', 'caution');
          }
        } catch (err) {
          pushToast(formatIpcError(err), 'danger');
        }
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">磁盘空间分析与文件管理</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 flex items-center flex-wrap gap-x-1">
            <span>自动跳过 Windows 目录联接点与 OneDrive 云端占位文件</span>
            <TermHelp content={GLOSSARY.reparseAndCloud} label="目录联接点与云端占位" placement="bottom" />
            <span>，直观标识主要空间大户</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {drives.length > 0 && (
            <div className="pc-segmented-track inline-flex gap-0.5 text-[13px]">
              {drives.map((d) => (
                <button
                  key={d.mountPoint}
                  type="button"
                  aria-pressed={d.mountPoint === selectedDrive && !customPath.trim()}
                  data-selected={String(d.mountPoint === selectedDrive && !customPath.trim())}
                  onClick={() => {
                    setCustomPath('');
                    setSelectedDrive(d.mountPoint);
                  }}
                  className="pc-seg-btn px-3 py-1.5 rounded-[7.5px] font-mono min-h-[30px]"
                >
                  {d.mountPoint.replace('\\', '')} {d.usagePercent.toFixed(0)}%
                </button>
              ))}
            </div>
          )}
          {scanning ? (
            <button
              type="button"
              onClick={cancelScan}
              className="px-3.5 py-2 rounded-lg text-[13px] pc-badge-danger flex items-center gap-1.5 font-medium"
            >
              <Square className="w-3.5 h-3.5" />
              取消扫描
            </button>
          ) : (
            <>
              {summary && (
                <button
                  type="button"
                  onClick={() => {
                    clearScan().then(() => pushToast('已释放磁盘扫描缓存内存', 'safe'));
                  }}
                  className="px-3 py-2 rounded-lg text-[13px] pc-btn-ghost"
                >
                  释放扫描缓存
                </button>
              )}
              <button
                type="button"
                onClick={() => handleStartScan()}
                className="px-4 py-2 rounded-lg text-[13px] pc-btn-primary flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                开始分析
              </button>
            </>
          )}
        </div>
      </div>

      {/* Custom directory quick input */}
      <div className="rounded-xl pc-card p-3.5 flex flex-wrap items-center gap-2.5 text-[13px]">
        <FolderSearch className="w-4 h-4 pc-text-muted shrink-0" />
        <input
          type="text"
          value={customPath}
          onChange={(e) => setCustomPath(e.target.value)}
          placeholder={`留空默认扫描选中分区 (${selectedDrive || 'C:\\'})，或输入任意目录路径如 C:\\Users\\dell`}
          className="flex-1 min-w-[220px] bg-transparent outline-none text-[13px] font-mono"
        />
        {customPath && (
          <button
            type="button"
            onClick={() => setCustomPath('')}
            className="pc-text-muted hover:text-[var(--pc-text)] px-2 py-1"
          >
            清空
          </button>
        )}
        <button
          type="button"
          disabled={scanning}
          onClick={() => handleStartScan(customPath.trim() || selectedDrive)}
          className="px-3.5 py-1.5 rounded-lg pc-btn-ghost text-[13px]"
        >
          定向扫描
        </button>
      </div>

      {/* Streaming Progress Banner */}
      {scanning && progress && (
        <div className="rounded-xl pc-card p-4 space-y-2 text-xs" style={{ borderColor: 'var(--pc-brand-soft-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--pc-brand)' }} />
              正在扫描 {progress.rootPath}
            </span>
            <span className="font-mono tabular pc-text-sec">
              已扫描 {progress.scannedFiles.toLocaleString()} 文件 · {formatBytes(progress.scannedBytes)}
              {progress.skippedReparse > 0 && ` · 跳过联接点 ${progress.skippedReparse}`}
              {progress.skippedCloud > 0 && ` · 云端占位 ${progress.skippedCloud}`}
            </span>
          </div>
          <div className="pc-text-muted font-mono truncate">{progress.currentPath}</div>
        </div>
      )}

      {/* Empty State before first scan */}
      {!summary && !scanning && (
        <SectionCard>
          <div className="py-12 text-center space-y-3">
            <HardDrive className="w-10 h-10 mx-auto pc-text-muted" />
            <div className="space-y-1">
              <div className="text-sm font-medium">选择一个磁盘分区或目录开始空间分析</div>
              <p className="text-xs pc-text-sec max-w-md mx-auto">
                扫描完成后将自动归因「主要占空间的是什么」（如 node_modules、微信文件、WinSxS、休眠文件、大型镜像等），并支持 Treemap 逐层下钻与安全回收站清理。
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleStartScan()}
              className="px-4 py-2 rounded-lg text-xs pc-btn-ghost"
            >
              扫描当前选中分区 ({selectedDrive || 'C:\\'})
            </button>
          </div>
        </SectionCard>
      )}

      {/* Results Area */}
      {summary && (
        <>
          {/* Signature macOS Storage-style Proportional Category Bar */}
          {summary.categories.length > 0 && (
            <div className="rounded-2xl pc-card p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="pc-section-title">{summary.rootPath} 空间构成</span>
                  <span className="font-mono font-bold text-base tabular">
                    {formatBytes(summary.totalBytes)}
                  </span>
                </div>
                <span className="text-xs pc-text-muted tabular">
                  {summary.totalFiles.toLocaleString()} 文件 · 耗时 {(summary.durationMs / 1000).toFixed(2)}s
                </span>
              </div>
              <div
                className="w-full h-3.5 rounded-full overflow-hidden flex gap-0.5 p-0.5"
                style={{ background: 'var(--pc-segment-track)' }}
              >
                {summary.categories.slice(0, 6).map((cat, idx) => (
                  <HoverTooltip
                    key={cat.category}
                    className="h-full"
                    style={{
                      width: `${Math.max(2, cat.sharePercent)}%`,
                      minWidth: '8px',
                    }}
                    content={`${cat.label}：${formatBytes(cat.sizeBytes)}（占 ${cat.sharePercent.toFixed(1)}%，${cat.fileCount.toLocaleString()} 文件）`}
                  >
                    <div
                      className="w-full h-full rounded-full transition-all"
                      style={{
                        background: CAT_COLORS[idx % CAT_COLORS.length],
                      }}
                    />
                  </HoverTooltip>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs pc-text-sec">
                {summary.categories.slice(0, 6).map((cat, idx) => (
                  <span key={cat.category} className="inline-flex items-center gap-1.5 tabular">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: CAT_COLORS[idx % CAT_COLORS.length] }}
                    />
                    <span>{cat.label}</span>
                    <span className="font-mono pc-text-muted">{formatBytes(cat.sizeBytes)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Space Attribution Insights */}
          {summary.insights.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="pc-section-title">主要空间大户归因</h2>
                <span className="text-xs pc-text-muted">点击打开目录或前往清理向导</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {summary.insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-2xl pc-card p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm truncate" title={ins.title}>
                          {ins.title}
                        </span>
                        <RiskBadge risk={ins.riskLevel as RiskLevel} />
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-lg font-bold font-mono tabular">
                          {formatBytes(ins.totalBytes)}
                        </span>
                        <span className="text-xs pc-text-muted tabular">
                          占已扫描 {ins.sharePercent.toFixed(1)}%
                        </span>
                      </div>
                      <p className="text-xs pc-text-sec leading-relaxed">{ins.explanation}</p>
                      <p className="text-xs pc-text-muted leading-relaxed">建议：{ins.suggestion}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t pc-divider text-xs">
                      {ins.paths[0] ? (
                        <button
                          type="button"
                          onClick={() => handleReveal(ins.paths[0])}
                          className="pc-link hover:underline truncate max-w-[160px]"
                          title={ins.paths[0]}
                        >
                          打开所在目录
                        </button>
                      ) : (
                        <span />
                      )}
                      {ins.requiresAdmin || ins.riskLevel === 'safe' ? (
                        <button
                          type="button"
                          onClick={() => setActiveModule('cleaner')}
                          className="pc-link hover:underline font-medium shrink-0"
                        >
                          前往清理向导 →
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Explorer Panel */}
          <div className="rounded-2xl pc-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pc-divider pb-3">
              {/* Breadcrumbs + Back Up One Level */}
              <div className="flex items-center gap-1.5 text-xs flex-wrap">
                {parentBreadcrumb && (
                  <button
                    type="button"
                    onClick={() => navigateToNode(parentBreadcrumb.id)}
                    className="px-2 py-1 rounded-md pc-btn-ghost inline-flex items-center gap-1 mr-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    上一级
                  </button>
                )}
                {breadcrumbs.map((bc, idx) => (
                  <span key={bc.id} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <span className="pc-text-muted">/</span>}
                    <button
                      type="button"
                      onClick={() => navigateToNode(bc.id)}
                      className={`px-2 py-0.5 rounded font-mono hover:opacity-85 ${
                        idx === breadcrumbs.length - 1 ? 'pc-badge-brand font-semibold' : 'pc-elevated'
                      }`}
                    >
                      {bc.name}
                    </button>
                  </span>
                ))}
              </div>

              <SegmentedTabs
                value={subView}
                onChange={setSubView}
                options={[
                  { value: 'treemap', label: '空间树图 + 目录明细' },
                  { value: 'largefiles', label: `大文件 Top 榜 (${summary.largeFiles.length})` },
                  { value: 'categories', label: '文件类型占比' },
                ]}
              />
            </div>

            {subView === 'treemap' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-2">
                  <div className="text-xs pc-text-sec flex flex-wrap items-center justify-between gap-2">
                    <span>Squarified 矩形树图（面积按真实空间切分，点击目录逐层下钻）</span>
                    <span className="tabular pc-text-muted">共 {children.length} 项</span>
                  </div>
                  <TreemapView
                    items={children}
                    hoveredId={hoveredNodeId}
                    onHoverChange={setHoveredNodeId}
                    onDrillDown={(item) => {
                      if (item.isDir) {
                        navigateToNode(item.id);
                      } else {
                        handleReveal(item.path);
                      }
                    }}
                  />
                </div>

                {/* Virtualized Directory List */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="text-xs pc-text-sec flex justify-between">
                    <span>当前层级明细（悬停与左侧树图联动）</span>
                    <span>快捷操作</span>
                  </div>
                  <div
                    ref={listParentRef}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className="h-[380px] overflow-y-auto rounded-xl pc-elevated"
                  >
                    <div
                      style={{
                        height: `${rowVirtualizer.getTotalSize()}px`,
                        position: 'relative',
                        width: '100%',
                      }}
                    >
                      {rowVirtualizer.getVirtualItems().map((vRow) => {
                        const item = children[vRow.index];
                        if (!item) return null;
                        const isLinked = hoveredNodeId === item.id;
                        const dotColor =
                          colorById.get(item.id) ??
                          (item.isDir ? 'var(--pc-brand)' : 'var(--pc-text-muted)');
                        return (
                          <div
                            key={item.id}
                            onMouseEnter={() => setHoveredNodeId(item.id)}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              height: `${vRow.size}px`,
                              transform: `translateY(${vRow.start}px)`,
                              background: isLinked ? 'var(--pc-brand-soft-bg)' : undefined,
                            }}
                            className="px-3 flex items-center justify-between gap-2 text-xs border-b pc-divider pc-row-hover transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                item.isDir ? navigateToNode(item.id) : handleReveal(item.path)
                              }
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="font-medium truncate flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ background: dotColor }}
                                />
                                <span className="truncate" title={item.path}>
                                  {item.name}
                                </span>
                                {item.isProtected && <RiskBadge risk="protected" />}
                              </div>
                              <div className="pc-text-sec mt-0.5 tabular truncate">
                                {formatBytes(item.sizeBytes)} ({item.sharePercent.toFixed(1)}%)
                                {item.tag ? ` · ${item.tag}` : ''}
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <HoverTooltip content="在 Windows 资源管理器中定位打开">
                                <button
                                  type="button"
                                  onClick={() => handleReveal(item.path)}
                                  className="p-1.5 rounded-md pc-btn-ghost"
                                >
                                  <FolderOpen className="w-4 h-4" />
                                </button>
                              </HoverTooltip>
                              <HoverTooltip content={GLOSSARY.whitelist}>
                                <button
                                  type="button"
                                  onClick={() => addWhitelist('path', item.path, item.name)}
                                  className="p-1.5 rounded-md pc-btn-ghost"
                                >
                                  <Shield className="w-4 h-4" />
                                </button>
                              </HoverTooltip>
                              <HoverTooltip content={item.isProtected ? '系统关键路径受保护，禁止删除' : '安全移入 Windows 回收站'}>
                                <button
                                  type="button"
                                  disabled={item.isProtected}
                                  onClick={() => handleTrashItem(item)}
                                  className="p-1.5 rounded-md pc-btn-ghost"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </HoverTooltip>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {subView === 'largefiles' && (
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-[14px] text-left">
                  <thead className="text-[13px] pc-text-sec border-b pc-divider sticky top-0" style={{ background: 'var(--pc-bg-card)' }}>
                    <tr>
                      <th className="py-2 pr-3 font-medium">文件路径</th>
                      <th className="py-2 px-3 font-medium">归因分类</th>
                      <th className="py-2 px-3 font-medium">体积</th>
                      <th className="py-2 px-3 font-medium">最后修改</th>
                      <th className="py-2 pl-3 font-medium text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y pc-divider">
                    {summary.largeFiles.map((f) => (
                      <tr key={f.id} className="pc-row-hover">
                        <td className="py-2.5 pr-3 font-mono break-all max-w-md">{f.path}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded pc-elevated">{f.tag || f.category}</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold tabular whitespace-nowrap">
                          {formatBytes(f.sizeBytes)}
                        </td>
                        <td className="py-2.5 px-3 pc-text-muted whitespace-nowrap">
                          {formatRelativeTime(f.modifiedTs)}
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => handleReveal(f.path)}
                            className="px-2 py-1 rounded-md pc-btn-ghost"
                          >
                            定位
                          </button>
                          <button
                            type="button"
                            disabled={f.isProtected}
                            onClick={() => handleTrashItem(f)}
                            className="px-2 py-1 rounded-md pc-btn-ghost"
                          >
                            {f.isProtected ? '受保护' : '回收站'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {subView === 'categories' && (
              <div className="space-y-3">
                {/* Stacked bar */}
                <div className="w-full h-3.5 rounded-full overflow-hidden flex" style={{ background: 'var(--pc-bg-elevated)' }}>
                  {summary.categories.map((cat, idx) => (
                    <div
                      key={cat.category}
                      title={`${cat.label}: ${formatBytes(cat.sizeBytes)} (${cat.sharePercent.toFixed(1)}%)`}
                      style={{
                        width: `${Math.max(1, cat.sharePercent)}%`,
                        background: CAT_COLORS[idx % CAT_COLORS.length],
                      }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {summary.categories.map((cat, idx) => (
                    <div key={cat.category} className="rounded-xl pc-elevated p-3 space-y-1">
                      <div className="flex items-center gap-2 font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: CAT_COLORS[idx % CAT_COLORS.length] }}
                        />
                        <span>{cat.label}</span>
                      </div>
                      <div className="text-base font-bold font-mono tabular">
                        {formatBytes(cat.sizeBytes)}
                      </div>
                      <div className="pc-text-muted tabular">
                        占比 {cat.sharePercent.toFixed(1)}% · {cat.fileCount.toLocaleString()} 文件
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
