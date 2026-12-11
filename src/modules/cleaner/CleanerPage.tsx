import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CopyCheck,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { ProgressBar, RiskBadge, SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { CleanCandidate, RiskLevel } from '@/types';

export function CleanerPage() {
  const {
    activeTab: tab,
    setActiveTab: setTab,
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
  const runtime = useAppStore((s) => s.runtime);
  const drives = useDiskStore((s) => s.drives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);

  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (candidates.length === 0 && !loadingSmart && !cleaning) {
      loadSmartTargets();
    }
    if (!deepStatus) {
      loadDeepStatus();
    }
    if (drives.length === 0) fetchDrives();
  }, []);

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
    try {
      await ipcInvoke('request_admin_relaunch');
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">智能清理与深度系统清理</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 flex items-center flex-wrap gap-x-1">
            <span>默认移入 Windows 回收站，受系统关键路径黑名单与用户白名单双重保护</span>
            <TermHelp content={GLOSSARY.whitelist} label="安全白名单" placement="bottom" />
          </p>
        </div>
        {tab === 'smart' && (
          <div className="flex items-center gap-3.5">
            <div className="text-right">
              <div className="text-xs pc-text-sec">已勾选预计释放</div>
              <div className="text-base font-bold font-mono tabular leading-tight" style={{ color: 'var(--pc-safe)' }}>
                {formatBytes(selectedBytes)}
              </div>
            </div>
            <button
              type="button"
              disabled={cleaning || checkedIds.length === 0}
              onClick={handleRunSmartClean}
              className="px-4 py-2 rounded-lg text-[13px] pc-btn-primary flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              {cleaning ? '清理中...' : '开始安全清理'}
            </button>
          </div>
        )}
      </div>

      {/* Live Global Cleaning Progress Card (visible across all cleaner tabs and preserved across route switches!) */}
      {cleaning && cleanProgress && (
        <div
          className="rounded-xl pc-card p-4 space-y-2.5 text-xs"
          style={{ borderColor: 'var(--pc-brand-soft-border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <RefreshCw className="w-4 h-4 animate-spin" style={{ color: 'var(--pc-brand)' }} />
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
              <button
                type="button"
                onClick={cancelSmartClean}
                className="px-2.5 py-1 rounded-md pc-badge-danger inline-flex items-center gap-1 font-medium"
              >
                <Square className="w-3 h-3" />
                取消
              </button>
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

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'smart', label: '智能清理建议 (安全)' },
            { value: 'deep', label: '深度系统清理 (需管理员)' },
            { value: 'dedup', label: '重复文件查重 (BLAKE3)' },
          ]}
        />
        {tab === 'smart' && (
          <button
            type="button"
            disabled={loadingSmart || cleaning}
            onClick={loadSmartTargets}
            className="px-3 py-1.5 rounded-lg text-xs pc-btn-ghost flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSmart ? 'animate-spin' : ''}`} />
            重新检测
          </button>
        )}
      </div>

      {/* Tab 1: Smart Safe Cleaner */}
      {tab === 'smart' && (
        <div className="space-y-3">
          {loadingSmart && candidates.length === 0 ? (
            <SectionCard>
              <div className="py-10 text-center text-xs pc-text-sec">正在扫描常见安全缓存与临时目录...</div>
            </SectionCard>
          ) : (
            candidates.map((item) => {
              const isExpanded = expandedCards.has(item.id);
              const isAged = item.id === 'aged-installers';
              const canExpand = item.id !== 'recycle-bin' && item.paths.length > 0;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl pc-card p-4.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-start gap-3 flex-1 min-w-[240px] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={cleaning}
                        checked={checkedSet.has(item.id)}
                        onChange={() => toggleCandidate(item.id)}
                        className="mt-1 w-4 h-4"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[15px]">{item.name}</span>
                          <RiskBadge risk={item.riskLevel as RiskLevel} />
                          <span className="text-[13px] pc-text-muted tabular">
                            {isAged && checkedSet.has(item.id)
                              ? `已选 ${agedSelectedPaths.length}/${item.fileCount} 个文件`
                              : `${item.fileCount.toLocaleString()} 个文件`}
                          </span>
                        </div>
                        <p className="text-[13px] pc-text-sec">{item.description}</p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-xs font-mono pc-text-muted truncate max-w-xl"
                            title={item.paths.join('\n')}
                          >
                            {item.paths[0]}
                            {item.paths.length > 1 ? ` 等 ${item.paths.length} 个位置` : ''}
                          </span>
                          {canExpand && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                toggleExpandCard(item.id);
                              }}
                              className="text-xs pc-link hover:underline inline-flex items-center gap-0.5 shrink-0"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  收起明细
                                </>
                              ) : (
                                <>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                  {isAged ? '展开逐项核对' : `查看全部 (${item.paths.length})`}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </label>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-lg font-bold font-mono tabular">
                        {formatBytes(item.sizeBytes)}
                      </span>
                      {item.id !== 'recycle-bin' && item.paths.length > 0 && (
                        <HoverTooltip content={`将该项全部 ${item.paths.length} 个路径加入保护白名单`}>
                          <button
                            type="button"
                            disabled={cleaning}
                            onClick={() => handleWhitelistCandidate(item)}
                            className="px-3 py-1.5 rounded-lg pc-btn-ghost text-[13px] flex items-center gap-1.5"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            白名单
                          </button>
                        </HoverTooltip>
                      )}
                    </div>
                  </div>

                  {isExpanded && canExpand && (
                    <div className="rounded-xl pc-elevated p-3 space-y-1.5 max-h-52 overflow-y-auto text-xs font-mono">
                      {isAged
                        ? item.paths.map((p) => (
                            <label key={p} className="flex items-center gap-2 cursor-pointer py-0.5">
                              <input
                                type="checkbox"
                                disabled={cleaning}
                                checked={agedSelectedSet.has(p)}
                                onChange={() => toggleAgedPath(p)}
                              />
                              <span className="truncate" title={p}>
                                {p}
                              </span>
                            </label>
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
      )}

      {/* Tab 2: Deep System Cleaner */}
      {tab === 'deep' && (
        <div className="space-y-4">
          {!(runtime.isElevated || deepStatus?.isElevated) ? (
            <div className="rounded-xl pc-badge-caution p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  深度系统清理严格调用 Windows 官方命令（DISM / powercfg / wuauserv），当前为标准用户权限，执行前需按需申请管理员权限。
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestAdmin}
                className="px-3 py-1.5 rounded-lg border border-current font-semibold whitespace-nowrap"
              >
                以管理员重启授权 (UAC)
              </button>
            </div>
          ) : (
            <div className="rounded-xl pc-badge-safe p-3 text-xs flex items-center gap-2">
              <Shield className="w-4 h-4 shrink-0" />
              <span>当前已处于管理员权限模式，可安全执行以下官方系统级回收操作。</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px] inline-flex items-center">
                    休眠文件 (hiberfil.sys)
                    <TermHelp content={GLOSSARY.hibernation} label="休眠文件" />
                  </span>
                  <span className="font-mono text-[13px] tabular font-semibold" style={{ color: 'var(--pc-caution)' }}>
                    {formatBytes(deepStatus?.hiberfilBytes ?? 0)}
                  </span>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed">
                  台式机通常不需要休眠功能。关闭后立即释放 C 盘数 GB 空间，且支持随时一键重新开启，完全可逆。
                </p>
              </div>
              <button
                type="button"
                disabled={deepBusy !== null}
                onClick={() =>
                  handleDeepAction(
                    deepStatus?.hibernationEnabled ? 'disable_hibernation' : 'enable_hibernation',
                    deepStatus?.hibernationEnabled ? '确认关闭 Windows 休眠功能？' : '确认重新开启休眠功能？',
                    deepStatus?.hibernationEnabled
                      ? '将调用官方 powercfg /h off 删除 C:\\hiberfil.sys 并释放空间（快速启动也会一并关闭，随时可恢复）。'
                      : '将调用官方 powercfg /h on 恢复 Windows 休眠支持。'
                  )
                }
                className="w-full py-2 rounded-lg pc-btn-ghost text-[13px] font-medium"
              >
                {deepBusy?.includes('hibernation')
                  ? '执行中...'
                  : deepStatus?.hibernationEnabled
                    ? '关闭休眠并释放空间'
                    : '重新开启休眠功能'}
              </button>
            </div>

            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px] inline-flex items-center">
                    WinSxS 组件存储
                    <TermHelp content={GLOSSARY.winsxs} label="WinSxS 组件存储" />
                  </span>
                  <span className="px-2 py-0.5 rounded-md pc-badge-brand text-xs">DISM 官方</span>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed">
                  调用 <code>Dism.exe /Online /Cleanup-Image /StartComponentCleanup</code> 安全回收已被新版本替代的旧系统组件，绝不破坏系统完整性。
                </p>
              </div>
              <button
                type="button"
                disabled={deepBusy !== null}
                onClick={() =>
                  handleDeepAction(
                    'winsxs_cleanup',
                    '确认运行 DISM WinSxS 组件清理？',
                    '该操作会调用 Windows 官方 DISM 工具清理过期的更新组件，耗时约 1-3 分钟，期间请勿强制关闭软件。'
                  )
                }
                className="w-full py-2 rounded-lg pc-btn-ghost text-[13px] font-medium"
              >
                {deepBusy === 'winsxs_cleanup' ? 'DISM 运行中（请稍候）...' : '运行 DISM 安全清理'}
              </button>
            </div>

            <div className="rounded-2xl pc-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[15px]">Windows 更新下载缓存</span>
                  <span className="font-mono text-[13px] tabular font-semibold" style={{ color: 'var(--pc-safe)' }}>
                    {formatBytes(deepStatus?.windowsUpdateCacheBytes ?? 0)}
                  </span>
                </div>
                <p className="text-[13px] pc-text-sec leading-relaxed">
                  安全暂停 <code>wuauserv</code> 服务，清理 <code>SoftwareDistribution\Download</code> 残留安装包后自动重启服务。
                </p>
              </div>
              <button
                type="button"
                disabled={deepBusy !== null}
                onClick={() =>
                  handleDeepAction(
                    'clean_windows_update',
                    '确认清理 Windows 更新下载缓存？',
                    '将临时停止 Windows Update 服务、清理已下载的更新缓存目录，随后自动恢复服务。'
                  )
                }
                className="w-full py-2 rounded-lg pc-btn-ghost text-[13px] font-medium"
              >
                {deepBusy === 'clean_windows_update' ? '清理中...' : '清理更新缓存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: BLAKE3 Duplicate Finder */}
      {tab === 'dedup' && (
        <div className="space-y-4">
          <SectionCard
            title="三阶段极速重复文件查重"
            subtitle="自动跳过系统目录、Program Files、AppData、开发依赖与硬链接 · 默认不预选删除，每组强制至少保留 1 份"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={dedupRoot}
                onChange={(e) => setDedupRoot(e.target.value)}
                placeholder="输入个人文件目录，例如 D:\Downloads 或 D:\Photos"
                className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg pc-elevated font-mono outline-none"
              />
              <label className="inline-flex items-center gap-1.5 pc-text-sec">
                <span>最小体积</span>
                <input
                  type="number"
                  min={1}
                  max={1024}
                  value={dedupMinMb}
                  onChange={(e) => setDedupMinMb(Number(e.target.value) || 1)}
                  className="w-16 px-2 py-1.5 rounded-lg pc-elevated font-mono text-center"
                />
                <span>MB</span>
              </label>
              <button
                type="button"
                disabled={dedupBusy}
                onClick={runDedupScan}
                className="px-3.5 py-1.5 rounded-lg pc-btn-primary flex items-center gap-1.5"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                {dedupBusy ? '查重扫描中...' : '开始查重'}
              </button>
            </div>
          </SectionCard>

          {dedupResult && (
            <SectionCard
              title={`查重结果：${dedupResult.totalGroups} 组完全一致文件`}
              subtitle={`共扫描 ${dedupResult.scannedFiles.toLocaleString()} 文件 · 预计可释放 ${formatBytes(dedupResult.totalReclaimableBytes)}`}
              action={
                dedupResult.groups.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={
                        dedupSelectedPaths.length > 0
                          ? clearDedupSelection
                          : selectRecommendedDuplicates
                      }
                      className="px-2.5 py-1.5 rounded-lg text-xs pc-btn-ghost font-medium"
                    >
                      {dedupSelectedPaths.length > 0 ? '清空勾选' : '勾选建议清理副本'}
                    </button>
                    <button
                      type="button"
                      disabled={dedupSelectedPaths.length === 0}
                      onClick={handleTrashDedupSelected}
                      className="px-3 py-1.5 rounded-lg text-xs pc-badge-danger font-medium flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      清理选中副本 ({dedupSelectedPaths.length})
                    </button>
                  </div>
                )
              }
            >
              {dedupResult.groups.length === 0 ? (
                <div className="py-8 text-center text-xs pc-text-sec">
                  太棒了！在该目录下未发现大于 {dedupMinMb} MB 的重复文件。
                </div>
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {dedupResult.groups.map((g) => (
                    <div key={g.hash} className="rounded-xl pc-elevated p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono pc-text-muted">BLAKE3: {g.hash.slice(0, 16)}…</span>
                        <span className="font-mono font-semibold tabular" style={{ color: 'var(--pc-caution)' }}>
                          每份 {formatBytes(g.sizeBytes)} · 可省 {formatBytes(g.reclaimableBytes)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {g.files.map((f) => (
                          <div key={f.path} className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={dedupSelectedSet.has(f.path)}
                                onChange={() => toggleDedupPath(f.path)}
                              />
                              <span className="font-mono truncate" title={f.path}>
                                {f.path}
                              </span>
                            </label>
                            {f.recommendedKeep ? (
                              <span className="px-1.5 py-0.5 rounded pc-badge-info shrink-0">建议保留</span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded pc-badge-safe shrink-0">多余副本</span>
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
