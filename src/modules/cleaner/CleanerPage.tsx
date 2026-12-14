import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Empty, Input, InputNumber, Space, Spin, Tag } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  ExportOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { ProgressBar, RiskBadge, SectionCard } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
import { useStorageStore } from '@/modules/storage/useStorageStore';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { CleanCandidate, RiskLevel } from '@/types';

export type CleanerViewMode = 'clean' | 'smart' | 'deep' | 'dedup';

export function CleanerPage({ mode }: { mode: CleanerViewMode }) {
  const {
    candidates,
    checkedIds,
    agedSelectedPaths,
    loadingSmart,
    cleaning,
    cleanProgress,
    deepStatus,
    deepBusyAction: deepBusy,
    dedupRoot,
    dedupMinMb,
    dedupBusy,
    dedupResult,
    dedupSelectedPaths,
    loadSmartTargets,
    toggleCandidate,
    toggleAgedPath,
    runSmartClean,
    cancelSmartClean,
    loadDeepStatus,
    runDeepAction,
    setDedupRoot,
    setDedupMinMb,
    toggleDedupPath,
    selectRecommendedDuplicates,
    clearDedupSelection,
    runDedupScan,
    trashSelectedDuplicates,
  } = useCleanerStore();

  const pushToast = useAppStore((s) => s.pushToast);
  const requestConfirm = useAppStore((s) => s.requestConfirm);
  const addWhitelistBatch = useAppStore((s) => s.addWhitelistBatch);
  const relaunchAsAdmin = useAppStore((s) => s.relaunchAsAdmin);
  const runtime = useAppStore((s) => s.runtime);
  const drives = useDiskStore((s) => s.drives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);
  const deepCleanExpanded = useStorageStore((s) => s.deepCleanExpanded);
  const setDeepCleanExpanded = useStorageStore((s) => s.setDeepCleanExpanded);

  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());
  const deepSectionRef = useRef<HTMLDivElement | null>(null);

  const showSmart = mode === 'clean' || mode === 'smart';
  const showDeep = mode === 'clean' || mode === 'deep';

  useEffect(() => {
    if (showSmart && candidates.length === 0 && !loadingSmart && !cleaning) {
      loadSmartTargets();
    }
    if (showDeep && !deepStatus) {
      loadDeepStatus();
    }
    if (drives.length === 0) fetchDrives();
  }, [mode, showSmart, showDeep]);

  useEffect(() => {
    if (mode === 'clean' && deepCleanExpanded && deepSectionRef.current) {
      deepSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [mode, deepCleanExpanded]);

  // Safe default for dedup: use the user's Downloads/Documents directory instead of C:\ drive root
  useEffect(() => {
    if (!dedupRoot && runtime.defaultDedupDir) {
      setDedupRoot(runtime.defaultDedupDir);
    }
  }, [runtime.defaultDedupDir, dedupRoot, setDedupRoot]);

  const checkedSet = new Set(checkedIds);
  const agedSelectedSet = new Set(agedSelectedPaths);
  const dedupSelectedSet = new Set(dedupSelectedPaths);

  const toggleExpandCard = (id: string) => {
    setExpandedCards((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedBytes = candidates
    .filter((c) => checkedSet.has(c.id))
    .reduce((acc, c) => acc + c.sizeBytes, 0);

  const handleWhitelistCandidate = async (item: CleanCandidate) => {
    try {
      await addWhitelistBatch('path', item.paths, item.name);
      await loadSmartTargets();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleRunSmartClean = () => {
    if (checkedIds.length === 0) {
      pushToast('请先勾选至少一项清理内容', 'caution');
      return;
    }
    const includesRecycleBin = checkedSet.has('recycle-bin');
    const includesAged = checkedSet.has('aged-installers');
    if (includesAged && agedSelectedPaths.length === 0) {
      pushToast('请至少保留勾选 1 个安装包文件，或取消勾选安装包清理项', 'caution');
      return;
    }
    requestConfirm({
      title: '确认执行智能安全清理？',
      description: `共勾选 ${checkedIds.length} 项，预计释放约 ${formatBytes(selectedBytes)}。\n${
        includesRecycleBin
          ? '• 将先永久清空此前已存在于回收站的旧文件（不可恢复）。\n• 本次清理的其他缓存/文件会随后移入回收站，仍可随时还原。'
          : '所有清理项都将默认移入 Windows 回收站（可随时还原），并自动跳过占用、软链接与受保护文件。'
      }${includesAged ? `\n• 下载目录安装包将仅清理已选中的 ${agedSelectedPaths.length} 个文件。` : ''}`,
      confirmLabel: '开始清理',
      destructive: includesRecycleBin || includesAged,
      onConfirm: () => runSmartClean([...checkedIds]),
    });
  };

  const handleRequestAdmin = async () => {
    await relaunchAsAdmin({
      activeModule: 'storage',
      storageTab: 'clean',
      deepCleanExpanded: true,
    });
  };

  const handlePickDedupFolder = async () => {
    try {
      const picked = await ipcInvoke<string | null>('pick_folder', {
        title: '选择要查重的文件夹',
        initialDir: dedupRoot.trim() || undefined,
      });
      if (picked) {
        setDedupRoot(picked);
      }
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleDeepAction = (action: string, title: string, desc: string) => {
    if (!runtime.isElevated && !deepStatus?.isElevated) {
      pushToast('该操作需要管理员权限，请先点击「以管理员重启」授权', 'caution');
      return;
    }
    requestConfirm({
      title,
      description: desc,
      confirmLabel: '确认执行',
      destructive: action !== 'enable_hibernation',
      onConfirm: () => runDeepAction(action),
    });
  };

  const handleTrashDedupSelected = () => {
    if (dedupSelectedPaths.length === 0) {
      pushToast('请先勾选要移除的重复副本', 'caution');
      return;
    }
    requestConfirm({
      title: '确认清理选中的重复文件副本？',
      description: `即将把 ${dedupSelectedPaths.length} 个重复副本移入 Windows 回收站，每组均已确认至少保留 1 份原件。`,
      confirmLabel: '移入回收站',
      destructive: true,
      onConfirm: () => trashSelectedDuplicates(),
    });
  };

  return (
    <div className="space-y-5">
      {/* Live Global Cleaning Progress Card */}
      {cleaning && cleanProgress && (
        <div
          className="rounded-xl pc-card p-4 space-y-2.5 text-xs"
          style={{ borderColor: 'var(--pc-brand-soft-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Spin size="small" />
              <span>正在清理：{cleanProgress.currentCategory}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular font-semibold" style={{ color: 'var(--pc-safe)' }}>
                已释放 {formatBytes(cleanProgress.freedBytes)}
              </span>
              <span className="font-mono tabular pc-text-sec">
                {cleanProgress.totalItems > 0
                  ? `${cleanProgress.processedItems}/${cleanProgress.totalItems} 项 (${cleanProgress.percent.toFixed(0)}%)`
                  : '准备中...'}
              </span>
              <Button size="small" danger icon={<StopOutlined />} onClick={cancelSmartClean}>
                取消
              </Button>
            </div>
          </div>
          <ProgressBar percent={cleanProgress.percent} tone="brand" heightClass="h-2" />
          {cleanProgress.currentPath && (
            <div className="font-mono pc-text-muted truncate" title={cleanProgress.currentPath}>
              {cleanProgress.currentPath}
            </div>
          )}
        </div>
      )}

      {/* Mode 1: Smart Safe Cleaner */}
      {showSmart && (
        <div className="space-y-4">
          <div className="rounded-2xl pc-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <span className="text-[13px] pc-text-sec">已勾选预计释放</span>
              <span
                className="text-xl font-bold font-mono tabular"
                style={{ color: 'var(--pc-safe)' }}
              >
                {formatBytes(selectedBytes)}
              </span>
              <span className="text-xs pc-text-muted tabular">
                （已选 {checkedIds.length} / {candidates.length} 项）
              </span>
            </div>
            <Space wrap size={8}>
              <Button
                loading={loadingSmart}
                disabled={cleaning}
                icon={<ReloadOutlined />}
                onClick={loadSmartTargets}
              >
                重新检测
              </Button>
              <Button
                type="primary"
                loading={cleaning}
                disabled={checkedIds.length === 0}
                icon={<ClearOutlined />}
                onClick={handleRunSmartClean}
              >
                {cleaning ? '清理中...' : '开始安全清理'}
              </Button>
            </Space>
          </div>

          <div className="space-y-3">
            {loadingSmart && candidates.length === 0 ? (
              <SectionCard>
                <div className="py-10 flex flex-col items-center gap-2.5 text-xs pc-text-sec">
                  <Spin />
                  <span>正在扫描常见安全缓存与临时目录...</span>
                </div>
              </SectionCard>
            ) : candidates.length === 0 ? (
              <SectionCard>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="暂无可展示的清理建议，点击右上角「重新检测」开始扫描"
                />
              </SectionCard>
            ) : (
              candidates.map((item) => {
                const isExpanded = expandedCards.has(item.id);
                const isAged = item.id === 'aged-installers';
                const canExpand = item.id !== 'recycle-bin' && item.paths.length > 0;
                return (
                  <div key={item.id} className="rounded-2xl pc-card p-4.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                        <Checkbox
                          disabled={cleaning}
                          checked={checkedSet.has(item.id)}
                          onChange={() => toggleCandidate(item.id)}
                          className="mt-0.5"
                        />
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              onClick={() => !cleaning && toggleCandidate(item.id)}
                              className="font-semibold text-[15px] cursor-pointer"
                            >
                              {item.name}
                            </span>
                            <RiskBadge risk={item.riskLevel as RiskLevel} />
                            <span className="text-[13px] pc-text-muted tabular">
                              {isAged && checkedSet.has(item.id)
                                ? `已选 ${agedSelectedPaths.length}/${item.fileCount} 个文件`
                                : `${item.fileCount.toLocaleString()} 个文件`}
                            </span>
                          </div>
                          <p className="text-[13px] pc-text-sec m-0">{item.description}</p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="text-xs font-mono pc-text-muted truncate max-w-xl"
                              title={item.paths.join('\n')}
                            >
                              {item.paths[0]}
                              {item.paths.length > 1 ? ` 等 ${item.paths.length} 个位置` : ''}
                            </span>
                            {canExpand && (
                              <Button
                                type="link"
                                size="small"
                                onClick={() => toggleExpandCard(item.id)}
                                icon={isExpanded ? <DownOutlined /> : <RightOutlined />}
                                className="px-0 h-auto text-xs shrink-0"
                              >
                                {isExpanded
                                  ? '收起明细'
                                  : isAged
                                    ? '展开逐项核对'
                                    : `查看全部 (${item.paths.length})`}
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-lg font-bold font-mono tabular">
                          {formatBytes(item.sizeBytes)}
                        </span>
                        {item.id !== 'recycle-bin' && item.paths.length > 0 && (
                          <HoverTooltip content={`将该项全部 ${item.paths.length} 个路径加入保护白名单`}>
                            <Button
                              size="small"
                              disabled={cleaning}
                              icon={<SafetyOutlined />}
                              onClick={() => handleWhitelistCandidate(item)}
                            >
                              白名单
                            </Button>
                          </HoverTooltip>
                        )}
                      </div>
                    </div>

                    {isExpanded && canExpand && (
                      <div className="rounded-xl pc-elevated p-3 space-y-1.5 max-h-52 overflow-y-auto text-xs font-mono">
                        {isAged
                          ? item.paths.map((p) => (
                              <div key={p} className="py-0.5">
                                <Checkbox
                                  disabled={cleaning}
                                  checked={agedSelectedSet.has(p)}
                                  onChange={() => toggleAgedPath(p)}
                                  className="max-w-full"
                                >
                                  <span className="font-mono text-xs break-all" title={p}>
                                    {p}
                                  </span>
                                </Checkbox>
                              </div>
                            ))
                          : item.paths.map((p) => (
                              <div key={p} className="pc-text-sec truncate py-0.5" title={p}>
                                {p}
                              </div>
                            ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Mode 2: Deep System Cleaner (integrated collapsible section in unified 'clean' mode) */}
      {showDeep && (
        <div ref={deepSectionRef} className="space-y-4">
          {mode === 'clean' && (
            <button
              type="button"
              onClick={() => setDeepCleanExpanded(!deepCleanExpanded)}
              className="w-full rounded-2xl pc-card px-5 py-4 text-left flex flex-wrap items-center justify-between gap-3 hover:border-[var(--pc-border-strong)] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 text-[16px]"
                  style={{ background: 'var(--pc-caution-bg)', color: 'var(--pc-caution)' }}
                >
                  <SafetyCertificateOutlined />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[15px]">进阶系统回收（官方命令）</span>
                    <Tag
                      variant="outlined"
                      className="m-0 rounded-full text-xs"
                      style={
                        runtime.isElevated || deepStatus?.isElevated
                          ? {
                              color: 'var(--pc-safe)',
                              backgroundColor: 'var(--pc-safe-bg)',
                              borderColor: 'var(--pc-safe-border)',
                            }
                          : {
                              color: 'var(--pc-caution)',
                              backgroundColor: 'var(--pc-caution-bg)',
                              borderColor: 'var(--pc-caution-border)',
                            }
                      }
                    >
                      {runtime.isElevated || deepStatus?.isElevated ? '管理员已授权' : '按需管理员'}
                    </Tag>
                  </div>
                  <p className="text-xs pc-text-sec mt-0.5 mb-0 tabular truncate">
                    休眠文件 ({formatBytes(deepStatus?.hiberfilBytes ?? 0)}) · DISM WinSxS 精简 · Windows 更新缓存 ({formatBytes(deepStatus?.windowsUpdateCacheBytes ?? 0)})
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium pc-link shrink-0">
                <span>{deepCleanExpanded ? '收起' : '展开管理'}</span>
                {deepCleanExpanded ? <DownOutlined /> : <RightOutlined />}
              </span>
            </button>
          )}

          {(mode === 'deep' || deepCleanExpanded) && (
          <>
          {!(runtime.isElevated || deepStatus?.isElevated) ? (
            <Alert
              type="warning"
              showIcon
              title="深度系统清理严格调用 Windows 官方命令（DISM / powercfg / wuauserv），当前为标准用户权限，执行前需按需申请管理员权限。"
              action={
                <Button size="small" onClick={handleRequestAdmin}>
                  以管理员重启授权 (UAC)
                </Button>
              }
            />
          ) : (
            <Alert
              type="success"
              showIcon
              icon={<SafetyCertificateOutlined />}
              title="当前已处于管理员权限模式，可安全执行以下官方系统级回收操作。"
            />
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px] inline-flex items-center">
                    休眠文件 (hiberfil.sys)
                    <TermHelp content={GLOSSARY.hibernation} label="休眠文件" />
                  </span>
                  <span
                    className="font-mono text-[13px] tabular font-semibold"
                    style={{ color: 'var(--pc-caution)' }}
                  >
                    {formatBytes(deepStatus?.hiberfilBytes ?? 0)}
                  </span>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed m-0">
                  台式机通常不需要休眠功能。关闭后立即释放 C 盘数 GB 空间，且支持随时一键重新开启，完全可逆。
                </p>
              </div>
              <Button
                block
                loading={Boolean(deepBusy?.includes('hibernation'))}
                disabled={deepBusy !== null && !deepBusy.includes('hibernation')}
                onClick={() =>
                  handleDeepAction(
                    deepStatus?.hibernationEnabled ? 'disable_hibernation' : 'enable_hibernation',
                    deepStatus?.hibernationEnabled
                      ? '确认关闭 Windows 休眠功能？'
                      : '确认重新开启休眠功能？',
                    deepStatus?.hibernationEnabled
                      ? '将调用官方 powercfg /h off 删除 C:\\hiberfil.sys 并释放空间（快速启动也会一并关闭，随时可恢复）。'
                      : '将调用官方 powercfg /h on 恢复 Windows 休眠支持。'
                  )
                }
              >
                {deepBusy?.includes('hibernation')
                  ? '执行中...'
                  : deepStatus?.hibernationEnabled
                    ? '关闭休眠并释放空间'
                    : '重新开启休眠功能'}
              </Button>
            </div>

            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px] inline-flex items-center">
                    WinSxS 组件存储
                    <TermHelp content={GLOSSARY.winsxs} label="WinSxS 组件存储" />
                  </span>
                  <Tag
                    variant="outlined"
                    className="m-0 rounded-md text-xs"
                    style={{
                      color: 'var(--pc-brand-text)',
                      backgroundColor: 'var(--pc-brand-soft-bg)',
                      borderColor: 'var(--pc-brand-soft-border)',
                    }}
                  >
                    DISM 官方
                  </Tag>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed m-0">
                  调用 <code>Dism.exe /Online /Cleanup-Image /StartComponentCleanup</code> 安全回收已被新版本替代的旧系统组件，绝不破坏系统完整性。
                </p>
              </div>
              <Button
                block
                loading={deepBusy === 'winsxs_cleanup'}
                disabled={deepBusy !== null && deepBusy !== 'winsxs_cleanup'}
                onClick={() =>
                  handleDeepAction(
                    'winsxs_cleanup',
                    '确认运行 DISM WinSxS 组件清理？',
                    '该操作会调用 Windows 官方 DISM 工具清理过期的更新组件，耗时约 1-3 分钟，期间请勿强制关闭软件。'
                  )
                }
              >
                {deepBusy === 'winsxs_cleanup' ? 'DISM 运行中（请稍候）...' : '运行 DISM 安全清理'}
              </Button>
            </div>

            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px]">Windows 更新缓存</span>
                  <span
                    className="font-mono text-[13px] tabular font-semibold"
                    style={{ color: 'var(--pc-safe)' }}
                  >
                    {formatBytes(deepStatus?.windowsUpdateCacheBytes ?? 0)}
                  </span>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed m-0">
                  为避免启停系统更新服务引发安全软件误报，请点击直达 Windows 官方「存储感知 / 临时文件」安全清理更新残留。
                </p>
              </div>
              <Button
                block
                icon={<ExportOutlined />}
                onClick={async () => {
                  try {
                    await ipcInvoke('open_windows_settings', { uri: 'ms-settings:storagesense' });
                  } catch (err) {
                    pushToast(formatIpcError(err), 'caution');
                  }
                }}
              >
                打开 Windows 存储感知
              </Button>
            </div>
          </div>
          </>
          )}
        </div>
      )}

      {/* Mode 3: BLAKE3 Duplicate Finder */}
      {mode === 'dedup' && (
        <div className="space-y-4">
          <SectionCard
            title="三阶段极速重复文件查重"
            subtitle="自动跳过系统目录、Program Files、AppData、开发依赖与硬链接 · 默认不预选删除，每组强制至少保留 1 份"
          >
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <Input
                allowClear
                value={dedupRoot}
                onChange={(e) => setDedupRoot(e.target.value)}
                onPressEnter={() => !dedupBusy && runDedupScan()}
                placeholder="输入个人文件目录，例如 D:\Downloads 或 D:\Photos"
                className="flex-1 min-w-[220px] font-mono"
              />
              <Button
                disabled={dedupBusy}
                icon={<FolderOpenOutlined />}
                onClick={handlePickDedupFolder}
              >
                浏览…
              </Button>
              <Space size={6} className="pc-text-sec">
                <span>最小体积</span>
                <InputNumber
                  min={1}
                  max={1024}
                  value={dedupMinMb}
                  onChange={(v) => setDedupMinMb(Number(v) || 1)}
                  suffix="MB"
                  className="w-24 font-mono"
                />
              </Space>
              <Button
                type="primary"
                loading={dedupBusy}
                icon={<CopyOutlined />}
                onClick={runDedupScan}
              >
                {dedupBusy ? '查重扫描中...' : '开始查重'}
              </Button>
            </div>
          </SectionCard>

          {dedupResult && (
            <SectionCard
              title={`查重结果：${dedupResult.totalGroups} 组完全一致文件`}
              subtitle={`共扫描 ${dedupResult.scannedFiles.toLocaleString()} 文件 · 预计可释放 ${formatBytes(dedupResult.totalReclaimableBytes)}`}
              action={
                dedupResult.groups.length > 0 && (
                  <Space size={8}>
                    <Button
                      size="small"
                      onClick={
                        dedupSelectedPaths.length > 0
                          ? clearDedupSelection
                          : selectRecommendedDuplicates
                      }
                    >
                      {dedupSelectedPaths.length > 0 ? '清空勾选' : '勾选建议清理副本'}
                    </Button>
                    <Button
                      size="small"
                      danger
                      disabled={dedupSelectedPaths.length === 0}
                      icon={<DeleteOutlined />}
                      onClick={handleTrashDedupSelected}
                    >
                      清理选中副本 ({dedupSelectedPaths.length})
                    </Button>
                  </Space>
                )
              }
            >
              {dedupResult.groups.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={`太棒了！在该目录下未发现大于 ${dedupMinMb} MB 的重复文件。`}
                />
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {dedupResult.groups.map((g) => (
                    <div key={g.hash} className="rounded-xl pc-elevated p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono pc-text-muted">
                          BLAKE3: {g.hash.slice(0, 16)}…
                        </span>
                        <span
                          className="font-mono font-semibold tabular"
                          style={{ color: 'var(--pc-caution)' }}
                        >
                          每份 {formatBytes(g.sizeBytes)} · 可省 {formatBytes(g.reclaimableBytes)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {g.files.map((f) => (
                          <div key={f.path} className="flex items-center justify-between gap-2">
                            <Checkbox
                              checked={dedupSelectedSet.has(f.path)}
                              onChange={() => toggleDedupPath(f.path)}
                              className="min-w-0 flex-1"
                            >
                              <span className="font-mono text-xs break-all" title={f.path}>
                                {f.path}
                              </span>
                            </Checkbox>
                            {f.recommendedKeep ? (
                              <Tag
                                variant="outlined"
                                className="m-0 rounded text-xs shrink-0"
                                style={{
                                  color: 'var(--pc-info)',
                                  backgroundColor: 'var(--pc-info-bg)',
                                  borderColor: 'var(--pc-info-border)',
                                }}
                              >
                                建议保留
                              </Tag>
                            ) : (
                              <Tag
                                variant="outlined"
                                className="m-0 rounded text-xs shrink-0"
                                style={{
                                  color: 'var(--pc-safe)',
                                  backgroundColor: 'var(--pc-safe-bg)',
                                  borderColor: 'var(--pc-safe-border)',
                                }}
                              >
                                多余副本
                              </Tag>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}
