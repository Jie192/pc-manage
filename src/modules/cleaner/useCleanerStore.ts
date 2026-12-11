import { create } from 'zustand';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { formatBytes } from '@/utils/format';
import type {
  CleanCandidate,
  CleanerProgress,
  CleanExecutionResult,
  DedupResult,
  DeepCleanActionResult,
  DeepCleanStatus,
} from '@/types';

interface CleanerStore {
  activeTab: 'smart' | 'deep' | 'dedup';
  setActiveTab: (tab: 'smart' | 'deep' | 'dedup') => void;

  // Smart clean
  candidates: CleanCandidate[];
  checkedIds: string[];
  agedSelectedPaths: string[];
  loadingSmart: boolean;
  cleaning: boolean;
  cleanProgress: CleanerProgress | null;

  // Deep clean
  deepStatus: DeepCleanStatus | null;
  deepBusyAction: string | null;

  // Dedup
  dedupRoot: string;
  dedupMinMb: number;
  dedupBusy: boolean;
  dedupResult: DedupResult | null;
  dedupSelectedPaths: string[];

  loadSmartTargets: () => Promise<void>;
  toggleCandidate: (id: string) => void;
  toggleAgedPath: (path: string) => void;
  setCleanProgress: (p: CleanerProgress | null) => void;
  runSmartClean: (ids: string[]) => Promise<void>;
  cancelSmartClean: () => Promise<void>;

  loadDeepStatus: () => Promise<void>;
  runDeepAction: (action: string) => Promise<void>;

  setDedupRoot: (root: string) => void;
  setDedupMinMb: (mb: number) => void;
  toggleDedupPath: (path: string) => void;
  selectRecommendedDuplicates: () => void;
  clearDedupSelection: () => void;
  runDedupScan: () => Promise<void>;
  trashSelectedDuplicates: () => Promise<void>;
}

export const useCleanerStore = create<CleanerStore>((set, get) => ({
  activeTab: 'smart',
  setActiveTab: (activeTab) => set({ activeTab }),

  candidates: [],
  checkedIds: [],
  agedSelectedPaths: [],
  loadingSmart: false,
  cleaning: false,
  cleanProgress: null,

  deepStatus: null,
  deepBusyAction: null,

  dedupRoot: '',
  dedupMinMb: 5,
  dedupBusy: false,
  dedupResult: null,
  dedupSelectedPaths: [],

  loadSmartTargets: async () => {
    if (!isTauriRuntime()) return;
    set({ loadingSmart: true });
    try {
      const list = await ipcInvoke<CleanCandidate[]>('scan_cleaner_targets');
      const defaults = list
        .filter((c) => c.defaultChecked && c.sizeBytes > 0)
        .map((c) => c.id);
      const aged = list.find((c) => c.id === 'aged-installers');
      set({
        candidates: list,
        checkedIds: defaults,
        agedSelectedPaths: aged ? [...aged.paths] : [],
      });

      const safeSum = list
        .filter((c) => c.riskLevel === 'safe')
        .reduce((acc, cur) => acc + cur.sizeBytes, 0);
      useAppStore.getState().setCleanableBytes(safeSum);
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    } finally {
      set({ loadingSmart: false });
    }
  },

  toggleCandidate: (id) => {
    set((s) => {
      const exists = s.checkedIds.includes(id);
      const nextChecked = exists ? s.checkedIds.filter((x) => x !== id) : [...s.checkedIds, id];
      // If user re-enables aged-installers when all individual items were unchecked, re-select all of them
      if (!exists && id === 'aged-installers' && s.agedSelectedPaths.length === 0) {
        const aged = s.candidates.find((c) => c.id === 'aged-installers');
        return {
          checkedIds: nextChecked,
          agedSelectedPaths: aged ? [...aged.paths] : [],
        };
      }
      return { checkedIds: nextChecked };
    });
  },

  toggleAgedPath: (path) => {
    set((s) => {
      const exists = s.agedSelectedPaths.includes(path);
      const nextAged = exists
        ? s.agedSelectedPaths.filter((p) => p !== path)
        : [...s.agedSelectedPaths, path];
      let nextChecked = s.checkedIds;
      if (nextAged.length === 0) {
        nextChecked = s.checkedIds.filter((id) => id !== 'aged-installers');
      } else if (!exists && !s.checkedIds.includes('aged-installers')) {
        nextChecked = [...s.checkedIds, 'aged-installers'];
      }
      return {
        agedSelectedPaths: nextAged,
        checkedIds: nextChecked,
      };
    });
  },

  setCleanProgress: (cleanProgress) => set({ cleanProgress }),

  runSmartClean: async (ids) => {
    if (get().cleaning) return;
    const explicitPaths: Record<string, string[]> = {};
    if (ids.includes('aged-installers')) {
      explicitPaths['aged-installers'] = [...get().agedSelectedPaths];
    }

    set({
      cleaning: true,
      cleanProgress: {
        currentCategory: '准备清理任务',
        currentPath: '正在汇总待清理文件...',
        processedItems: 0,
        totalItems: 0,
        freedBytes: 0,
        percent: 1,
      },
    });
    try {
      const res = await ipcInvoke<CleanExecutionResult>('run_smart_clean', {
        candidateIds: ids,
        explicitPaths: Object.keys(explicitPaths).length > 0 ? explicitPaths : null,
      });
      useAppStore.getState().pushToast(
        `${res.cancelled ? '已取消清理' : '清理完成'}！已处理 ${res.cleanedItems} 项，释放 ${formatBytes(res.freedBytes)}${
          res.skippedLocked > 0 ? `（跳过 ${res.skippedLocked} 个正在占用文件）` : ''
        }`,
        res.cancelled ? 'caution' : 'safe'
      );
      await Promise.all([
        get().loadSmartTargets(),
        useAppStore.getState().refreshAuditLogs(),
        useDiskStore.getState().fetchDrives(),
      ]);
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    } finally {
      set({ cleaning: false, cleanProgress: null });
    }
  },

  cancelSmartClean: async () => {
    await ipcInvoke('cancel_smart_clean').catch(() => {});
  },

  loadDeepStatus: async () => {
    if (!isTauriRuntime()) return;
    try {
      const deepStatus = await ipcInvoke<DeepCleanStatus>('fetch_deep_clean_status');
      set({ deepStatus });
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    }
  },

  runDeepAction: async (action) => {
    set({ deepBusyAction: action });
    try {
      const res = await ipcInvoke<DeepCleanActionResult>('run_deep_clean_action', { action });
      useAppStore.getState().pushToast(
        `${res.message}${res.freedBytes > 0 ? `，已释放 ${formatBytes(res.freedBytes)}` : ''}`,
        'safe'
      );
      await Promise.all([
        get().loadDeepStatus(),
        useAppStore.getState().refreshAuditLogs(),
        useDiskStore.getState().fetchDrives(),
      ]);
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    } finally {
      set({ deepBusyAction: null });
    }
  },

  setDedupRoot: (dedupRoot) => set({ dedupRoot }),
  setDedupMinMb: (dedupMinMb) => set({ dedupMinMb: Math.max(1, dedupMinMb) }),

  toggleDedupPath: (path) => {
    const state = get();
    const exists = state.dedupSelectedPaths.includes(path);
    if (!exists && state.dedupResult) {
      // Guard: never allow selecting ALL copies inside the same duplicate group
      const group = state.dedupResult.groups.find((g) => g.files.some((f) => f.path === path));
      if (group) {
        const selectedSet = new Set(state.dedupSelectedPaths);
        selectedSet.add(path);
        const allSelected = group.files.every((f) => selectedSet.has(f.path));
        if (allSelected) {
          useAppStore
            .getState()
            .pushToast('每组重复文件至少需保留 1 份，已阻止全选删除', 'caution');
          return;
        }
      }
    }
    set((s) => ({
      dedupSelectedPaths: exists
        ? s.dedupSelectedPaths.filter((p) => p !== path)
        : [...s.dedupSelectedPaths, path],
    }));
  },

  selectRecommendedDuplicates: () => {
    const res = get().dedupResult;
    if (!res) return;
    const picked: string[] = [];
    for (const g of res.groups) {
      if (g.files.length < 2) continue;
      const keepIdx = g.files.findIndex((f) => f.recommendedKeep);
      const safeKeepIdx = keepIdx >= 0 ? keepIdx : 0;
      g.files.forEach((f, idx) => {
        if (idx !== safeKeepIdx) picked.push(f.path);
      });
    }
    set({ dedupSelectedPaths: picked });
  },

  clearDedupSelection: () => set({ dedupSelectedPaths: [] }),

  runDedupScan: async () => {
    const root = get().dedupRoot.trim();
    if (!root) {
      useAppStore.getState().pushToast('请输入要查重的个人目录路径（如 D:\\Downloads）', 'caution');
      return;
    }
    set({ dedupBusy: true });
    try {
      const res = await ipcInvoke<DedupResult>('scan_duplicate_files', {
        rootPath: root,
        minSizeMb: get().dedupMinMb,
      });
      // Safety: NEVER auto-pre-select files for deletion; let the user inspect & choose deliberately
      set({ dedupResult: res, dedupSelectedPaths: [] });
      useAppStore.getState().pushToast(
        `查重完成：扫描 ${res.scannedFiles.toLocaleString()} 文件，发现 ${res.totalGroups} 组重复（请核对后手动勾选要清理的副本）`,
        'brand'
      );
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    } finally {
      set({ dedupBusy: false });
    }
  },

  trashSelectedDuplicates: async () => {
    const { dedupSelectedPaths: paths, dedupResult } = get();
    if (paths.length === 0) return;

    // Final safety check: guarantee at least 1 copy remains unselected in every group
    if (dedupResult) {
      const selectedSet = new Set(paths);
      const badGroup = dedupResult.groups.find((g) => g.files.every((f) => selectedSet.has(f.path)));
      if (badGroup) {
        useAppStore
          .getState()
          .pushToast('检测到有重复组被全部勾选，已取消操作（每组必须至少保留 1 份）', 'danger');
        return;
      }
    }

    try {
      const res = await ipcInvoke<CleanExecutionResult>('trash_paths', { paths });
      useAppStore
        .getState()
        .pushToast(`已将 ${res.cleanedItems} 个重复副本移入回收站，释放 ${formatBytes(res.freedBytes)}`, 'safe');
      await Promise.all([
        get().runDedupScan(),
        useAppStore.getState().refreshAuditLogs(),
        useDiskStore.getState().fetchDrives(),
      ]);
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    }
  },
}));
