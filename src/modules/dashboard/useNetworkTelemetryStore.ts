import { create } from 'zustand';
import { ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { NetworkTelemetrySnapshot } from '@/types';

interface NetworkTelemetryStore {
  snapshot: NetworkTelemetrySnapshot | null;
  history: NetworkTelemetrySnapshot[];
  setSnapshot: (snap: NetworkTelemetrySnapshot) => void;
  fetchInitial: () => Promise<void>;
}

export const useNetworkTelemetryStore = create<NetworkTelemetryStore>((set) => ({
  snapshot: null,
  history: [],

  setSnapshot: (snap) => {
    set((s) => ({
      snapshot: snap,
      history: [...s.history, snap].slice(-60),
    }));
  },

  fetchInitial: async () => {
    if (!isTauriRuntime()) return;
    try {
      const [snap, hist] = await Promise.all([
        ipcInvoke<NetworkTelemetrySnapshot>('get_network_telemetry'),
        ipcInvoke<NetworkTelemetrySnapshot[]>('get_network_telemetry_history'),
      ]);
      set({
        snapshot: snap,
        history: hist.length > 0 ? hist.slice(-60) : [snap],
      });
    } catch {
      // ignore on startup
    }
  },
}));
