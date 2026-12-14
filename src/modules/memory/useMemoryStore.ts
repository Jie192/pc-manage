import { create } from 'zustand';
import { ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { MemoryRuleRecord, MemorySnapshotPayload, SystemMemorySnapshot } from '@/types';

export type MemorySubView = 'monitor' | 'rules';

interface MemoryStore {
  subView: MemorySubView;
  enabledRuleCount: number;
  snapshot: MemorySnapshotPayload | null;
  history: SystemMemorySnapshot[];
  cpuHistory: number[];
  paused: boolean;
  openRules: () => void;
  backToMonitor: () => void;
  refreshEnabledRuleCount: () => Promise<void>;
  setSnapshot: (snap: MemorySnapshotPayload) => void;
  fetchInitial: () => Promise<void>;
  togglePaused: () => Promise<void>;
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  subView: 'monitor',
  enabledRuleCount: 0,
  snapshot: null,
  history: [],
  cpuHistory: [],
  paused: false,

  openRules: () => set({ subView: 'rules' }),
  backToMonitor: () => set({ subView: 'monitor' }),

  refreshEnabledRuleCount: async () => {
    if (!isTauriRuntime()) return;
    try {
      const rules = await ipcInvoke<MemoryRuleRecord[]>('list_memory_rules');
      set({ enabledRuleCount: rules.filter((r) => r.enabled).length });
    } catch {
      // ignore
    }
  },

  setSnapshot: (snap) => {
    set((s) => {
      const nextHist = [...s.history, snap.system].slice(-60);
      const nextCpu = [...s.cpuHistory, snap.cpu?.usagePercent ?? 0].slice(-60);
      return { snapshot: snap, history: nextHist, cpuHistory: nextCpu };
    });
  },

  fetchInitial: async () => {
    if (!isTauriRuntime()) return;
    try {
      const [snap, hist, rules] = await Promise.all([
        ipcInvoke<MemorySnapshotPayload>('get_memory_snapshot'),
        ipcInvoke<SystemMemorySnapshot[]>('get_memory_history'),
        ipcInvoke<MemoryRuleRecord[]>('list_memory_rules').catch(() => [] as MemoryRuleRecord[]),
      ]);
      set({
        snapshot: snap,
        history: hist.length > 0 ? hist.slice(-60) : [snap.system],
        cpuHistory: [snap.cpu?.usagePercent ?? 0],
        enabledRuleCount: rules.filter((r) => r.enabled).length,
      });
    } catch {
      // ignore on startup
    }
  },

  togglePaused: async () => {
    const next = !get().paused;
    set({ paused: next });
    if (isTauriRuntime()) {
      await ipcInvoke('set_memory_sampling_paused', { paused: next }).catch(() => {});
    }
  },
}));
