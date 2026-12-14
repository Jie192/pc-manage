import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Breadcrumb, Button, Empty, Input, Segmented, Space, Spin, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowLeftOutlined,
  CopyOutlined,
  DeleteOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  HddOutlined,
  ReloadOutlined,
  SafetyOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useStorageStore } from '@/modules/storage/useStorageStore';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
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

export function DiskExplorerPage({ embedded = false }: { embedded?: boolean }) {
  const {
    drives,
    selectedDrive,
    customPath,
    scanning,
    progress,
    summary,
    breadcrumbs,
    children,
    snapshotDirty,
    fetchDrives,
    setSelectedDrive,
    setCustomPath,
    startScan,
    cancelScan,
    clearScan,
    navigateToNode,
    markItemRemovedLocally,
  } = useDiskStore();

  const openStorageSubView = useStorageStore((s) => s.openSubView);
  const setDedupRoot = useCleanerStore((s) => s.setDedupRoot);
  const pushToast = useAppStore((s) => s.pushToast);
  const requestConfirm = useAppStore((s) => s.requestConfirm);
  const addWhitelist = useAppStore((s) => s.addWhitelist);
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

  const handlePickFolder = async () => {
    try {
      const picked = await ipcInvoke<string | null>('pick_folder', {
        title: '选择要分析的文件夹',
        initialDir: customPath.trim() || selectedDrive || undefined,
      });
      if (picked) {
        setCustomPath(picked);
      }
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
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
            markItemRemovedLocally(item.path);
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

  const largeFileColumns = useMemo<ColumnsType<DiskNodeItem>>(
    () => [
      {
        title: '文件路径',
        dataIndex: 'path',
        key: 'path',
        render: (path: string) => (
          <span className="font-mono text-[13px] break-all">{path}</span>
        ),
      },
      {
        title: '归因分类',
        key: 'category',
        width: 136,
        render: (_, f) => (
          <Tag className="m-0 rounded-md">{f.tag || f.category}</Tag>
        ),
      },
      {
        title: '体积',
        dataIndex: 'sizeBytes',
        key: 'sizeBytes',
        width: 112,
        sorter: (a, b) => a.sizeBytes - b.sizeBytes,
        defaultSortOrder: 'descend',
        render: (size: number) => (
          <span className="font-mono font-semibold tabular whitespace-nowrap">
            {formatBytes(size)}
          </span>
        ),
      },
      {
        title: '最后修改',
        dataIndex: 'modifiedTs',
        key: 'modifiedTs',
        width: 116,
        sorter: (a, b) => a.modifiedTs - b.modifiedTs,
        render: (ts: number) => (
          <span className="pc-text-muted whitespace-nowrap">{formatRelativeTime(ts)}</span>
        ),
      },
      {
        title: '操作',
        key: 'actions',
        width: 148,
        align: 'right',
        render: (_, f) => (
          <Space size={6}>
            <Button size="small" onClick={() => handleReveal(f.path)}>
              定位
            </Button>
            <Button
              size="small"
              danger={!f.isProtected}
              disabled={f.isProtected}
              onClick={() => handleTrashItem(f)}
            >
              {f.isProtected ? '受保护' : '回收站'}
            </Button>
          </Space>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drives, summary]
  );

  const driveOptions = useMemo(
    () =>
      drives.map((d) => ({
        value: d.mountPoint,
        label: (
          <span className="font-mono tabular">
            {d.mountPoint.replace('\\', '')} {d.usagePercent.toFixed(0)}%
          </span>
        ),
      })),
    [drives]
  );

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!embedded ? (
          <div>
            <h1 className="pc-page-title">磁盘空间分析与文件管理</h1>
            <p className="text-[13px] pc-text-sec mt-0.5 flex items-center flex-wrap gap-x-1">
              <span>自动跳过 Windows 目录联接点与 OneDrive 云端占位文件</span>
              <TermHelp content={GLOSSARY.reparseAndCloud} label="目录联接点与云端占位" placement="bottom" />
              <span>，直观标识主要空间大户</span>
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            {drives.length > 0 && (
              <Segmented
                value={customPath.trim() ? '' : selectedDrive}
                onChange={(val) => {
                  if (typeof val === 'string' && val) {
                    setCustomPath('');
                    setSelectedDrive(val);
                  }
                }}
                options={driveOptions}
              />
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          {!embedded && drives.length > 0 && (
            <Segmented
              value={customPath.trim() ? '' : selectedDrive}
              onChange={(val) => {
                if (typeof val === 'string' && val) {
                  setCustomPath('');
                  setSelectedDrive(val);
                }
              }}
              options={driveOptions}
            />
          )}
          {scanning ? (
            <Button danger icon={<StopOutlined />} onClick={cancelScan}>
              取消扫描
            </Button>
          ) : (
            <>
              {summary && (
                <Button
                  onClick={() => {
                    clearScan().then(() => pushToast('已释放磁盘扫描缓存内存', 'safe'));
                  }}
                >
                  释放扫描缓存
                </Button>
              )}
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={() => handleStartScan()}
              >
                开始分析
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Custom directory quick input */}
      <div className="rounded-xl pc-card p-3.5 flex flex-wrap items-center gap-2.5 text-[13px]">
        <Input
          allowClear
          prefix={<FolderOutlined className="pc-text-muted" />}
          value={customPath}
          onChange={(e) => setCustomPath(e.target.value)}
          onPressEnter={() => !scanning && handleStartScan(customPath.trim() || selectedDrive)}
          placeholder={`留空默认扫描选中分区 (${selectedDrive || 'C:\\'})，或输入任意目录路径如 C:\\Users\\YourName`}
          className="flex-1 min-w-[220px] font-mono"
        />
        <Button
          disabled={scanning}
          icon={<FolderOpenOutlined />}
          onClick={handlePickFolder}
        >
          浏览…
        </Button>
        <Button
          disabled={scanning}
          onClick={() => handleStartScan(customPath.trim() || selectedDrive)}
        >
          定向扫描
        </Button>
      </div>

      {/* Streaming Progress Banner */}
      {scanning && progress && (
        <div
          className="rounded-xl pc-card p-4 space-y-2 text-xs"
          style={{ borderColor: 'var(--pc-brand-soft-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium flex items-center gap-2">
              <Spin size="small" />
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
          <div className="py-8">
            <Empty
              image={<HddOutlined className="text-[40px] pc-text-muted" />}
              styles={{ image: { height: 48 } }}
              description={
                <div className="space-y-1.5 mt-2">
                  <div className="text-sm font-medium text-[var(--pc-text)]">
                    选择一个磁盘分区或目录开始空间分析
                  </div>
                  <p className="text-xs pc-text-sec max-w-md mx-auto">
                    扫描完成后将自动归因「主要占空间的是什么」（如 node_modules、微信文件、WinSxS、休眠文件、大型镜像等），并支持 Treemap 逐层下钻与安全回收站清理。
                  </p>
                </div>
              }
            >
              <Button onClick={() => handleStartScan()}>
                扫描当前选中分区 ({selectedDrive || 'C:\\'})
              </Button>
            </Empty>
          </div>
        </SectionCard>
      )}

      {/* Non-intrusive notice when items were deleted without forcing full re-scan */}
      {summary && snapshotDirty && !scanning && (
        <div
          className="rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: 'var(--pc-info-bg)',
            borderColor: 'var(--pc-info-border)',
          }}
        >
          <span className="pc-text-sec">
            已从当前列表移除刚删除的项目（避免耗时全盘重扫）；如需更新全盘统计与 Treemap 占比，可按需刷新。
          </span>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => handleStartScan(summary.rootPath)}
          >
            重新分析 {summary.rootPath}
          </Button>
        </div>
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
                <h2 className="pc-section-title m-0">主要空间大户归因</h2>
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
                      <p className="text-xs pc-text-sec leading-relaxed m-0">{ins.explanation}</p>
                      <p className="text-xs pc-text-muted leading-relaxed m-0">建议：{ins.suggestion}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t pc-divider text-xs">
                      {ins.paths[0] ? (
                        <Button
                          type="link"
                          size="small"
                          onClick={() => handleReveal(ins.paths[0])}
                          className="px-0 h-auto truncate max-w-[160px]"
                          title={ins.paths[0]}
                        >
                          打开所在目录
                        </Button>
                      ) : (
                        <span />
                      )}
                      {ins.requiresAdmin || ins.riskLevel === 'safe' ? (
                        <Button
                          type="link"
                          size="small"
                          onClick={() =>
                            openStorageSubView(ins.requiresAdmin ? 'deep-clean' : 'smart-clean')
                          }
                          className="px-0 h-auto font-medium shrink-0"
                        >
                          {ins.requiresAdmin ? '前往深度清理 →' : '前往智能清理 →'}
                        </Button>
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
              <div className="flex items-center gap-2 flex-wrap">
                {parentBreadcrumb && (
                  <Button
                    size="small"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigateToNode(parentBreadcrumb.id)}
                  >
                    上一级
                  </Button>
                )}
                <Breadcrumb
                  items={breadcrumbs.map((bc, idx) => {
                    const isLast = idx === breadcrumbs.length - 1;
                    return {
                      key: String(bc.id),
                      title: isLast ? (
                        <Tag
                          variant="outlined"
                          className="m-0 font-mono text-xs font-semibold rounded-md"
                          style={{
                            color: 'var(--pc-brand-text)',
                            backgroundColor: 'var(--pc-brand-soft-bg)',
                            borderColor: 'var(--pc-brand-soft-border)',
                          }}
                        >
                          {bc.name}
                        </Tag>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigateToNode(bc.id)}
                          className="font-mono text-xs px-1.5 py-0.5 rounded pc-elevated hover:opacity-85"
                        >
                          {bc.name}
                        </button>
                      ),
                    };
                  })}
                />
                {breadcrumbs.length > 0 && (
                  <HoverTooltip content="将当前浏览目录直接带入「重复文件查重」">
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() => {
                        const currentDir = breadcrumbs[breadcrumbs.length - 1]?.path;
                        if (currentDir) {
                          setDedupRoot(currentDir);
                          openStorageSubView('dedup');
                        }
                      }}
                    >
                      目录查重
                    </Button>
                  </HoverTooltip>
                )}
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
                                <Button
                                  size="small"
                                  icon={<FolderOpenOutlined />}
                                  aria-label="定位打开"
                                  onClick={() => handleReveal(item.path)}
                                />
                              </HoverTooltip>
                              <HoverTooltip content={GLOSSARY.whitelist}>
                                <Button
                                  size="small"
                                  icon={<SafetyOutlined />}
                                  aria-label="加入白名单"
                                  onClick={() => addWhitelist('path', item.path, item.name)}
                                />
                              </HoverTooltip>
                              <HoverTooltip
                                content={
                                  item.isProtected
                                    ? '系统关键路径受保护，禁止删除'
                                    : '安全移入 Windows 回收站'
                                }
                              >
                                <Button
                                  size="small"
                                  danger={!item.isProtected}
                                  disabled={item.isProtected}
                                  icon={<DeleteOutlined />}
                                  aria-label="移入回收站"
                                  onClick={() => handleTrashItem(item)}
                                />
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
              <Table<DiskNodeItem>
                rowKey="id"
                size="small"
                columns={largeFileColumns}
                dataSource={summary.largeFiles}
                pagination={false}
                scroll={{ y: 420, x: 760 }}
                className="pc-antd-table-striped"
              />
            )}

            {subView === 'categories' && (
              <div className="space-y-3">
                {/* Stacked bar */}
                <div
                  className="w-full h-3.5 rounded-full overflow-hidden flex"
                  style={{ background: 'var(--pc-bg-elevated)' }}
                >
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
