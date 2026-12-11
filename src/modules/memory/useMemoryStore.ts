import { create } from 'zustand';
import { ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { MemorySnapshotPayload, SystemMemorySnapshot } from '@/types';

interface MemoryStore {
  snapshot: MemorySnapshotPayload | null;
  history: SystemMemorySnapshot[];
  paused: boolean;
  setSnapshot: (snap: MemorySnapshotPayload) => void;
  fetchInitial: () => Promise<void>;
  togglePaused: () => Promise<void>;
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  snapshot: null,
  history: [],
  paused: false,

  setSnapshot: (snap) => {
    set((s) => {
      const nextHist = [...s.history, snap.system].slice(-60);
      return { snapshot: snap, history: nextHist };
    });
  },

  fetchInitial: async () => {
    if (!isTauriRuntime()) return;
    try {
      const [snap, hist] = await Promise.all([
        ipcInvoke<MemorySnapshotPayload>('get_memory_snapshot'),
        ipcInvoke<SystemMemorySnapshot[]>('get_memory_history'),
      ]);
      set({
        snapshot: snap,
        history: hist.length > 0 ? hist.slice(-60) : [snap.system],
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
