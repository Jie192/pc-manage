import { create } from 'zustand';
import { applyThemeMode, getResolvedTheme, loadStoredThemeMode } from '@/services/theme';
import { ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { AppRuntimeInfo, AuditLogEntry, ThemeMode, WhitelistEntry } from '@/types';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'brand' | 'safe' | 'caution' | 'danger';
  createdAt: number;
}

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface AppStore {
  activeModule: string;
  setActiveModule: (id: string) => void;

  themeMode: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  syncSystemTheme: () => void;

  runtime: AppRuntimeInfo;
  selfMemoryBytes: number;
  setSelfMemoryBytes: (bytes: number) => void;
  refreshRuntime: () => Promise<void>;

  whitelist: WhitelistEntry[];
  refreshWhitelist: () => Promise<void>;
  addWhitelist: (entryType: 'path' | 'process', value: string, note?: string) => Promise<void>;
  addWhitelistBatch: (entryType: 'path' | 'process', values: string[], note?: string) => Promise<void>;
  removeWhitelist: (id: number) => Promise<void>;

  auditLogs: AuditLogEntry[];
  refreshAuditLogs: (limit?: number) => Promise<void>;

  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;

  confirmRequest: ConfirmRequest | null;
  requestConfirm: (req: ConfirmRequest) => void;
  closeConfirm: () => void;

  // Cross-module live badges
  cleanableBytes: number;
  setCleanableBytes: (bytes: number) => void;
  memoryPercent: number;
  setMemoryPercent: (pct: number) => void;
}

const initialThemeMode = loadStoredThemeMode();

export const useAppStore = create<AppStore>((set, get) => ({
  activeModule: 'dashboard',
  setActiveModule: (id) => set({ activeModule: id }),

  themeMode: initialThemeMode,
  resolvedTheme: getResolvedTheme(initialThemeMode),
  setThemeMode: async (mode) => {
    const resolved = await applyThemeMode(mode);
    set({ themeMode: mode, resolvedTheme: resolved });
    if (isTauriRuntime()) {
      try {
        await ipcInvoke('save_settings', {
          settings: { themeMode: mode, memorySampleIntervalMs: 1000 },
        });
      } catch {
        // Non-blocking settings persistence
      }
    }
  },
  syncSystemTheme: () => {
    const mode = get().themeMode;
    if (mode === 'system') {
      set({ resolvedTheme: getResolvedTheme('system') });
    }
  },

  runtime: {
    isElevated: false,
    appVersion: '0.1.0',
    selfPid: 0,
    windowMaterial: 'none',
  },
  selfMemoryBytes: 0,
  setSelfMemoryBytes: (bytes) => set({ selfMemoryBytes: bytes }),
  refreshRuntime: async () => {
    if (!isTauriRuntime()) return;
    try {
      const info = await ipcInvoke<AppRuntimeInfo>('get_runtime_info');
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.material =
          info.windowMaterial === 'mica' ? 'mica' : 'none';
      }
      set({ runtime: info });
    } catch {
      // ignore
    }
  },

  whitelist: [],
  refreshWhitelist: async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await ipcInvoke<WhitelistEntry[]>('list_whitelist');
      set({ whitelist: list });
    } catch {
      // ignore
    }
  },
  addWhitelist: async (entryType, value, note = '') => {
    await ipcInvoke('add_whitelist', { entryType, value, note });
    await get().refreshWhitelist();
    get().pushToast(`已加入保护白名单：${value}`, 'safe');
  },
  addWhitelistBatch: async (entryType, values, note = '') => {
    const unique = Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
    if (unique.length === 0) return;
    for (const value of unique) {
      await ipcInvoke('add_whitelist', { entryType, value, note });
    }
    await get().refreshWhitelist();
    get().pushToast(
      unique.length === 1
        ? `已加入保护白名单：${unique[0]}`
        : `已将全部 ${unique.length} 个路径加入保护白名单`,
      'safe'
    );
  },
  removeWhitelist: async (id) => {
    await ipcInvoke('remove_whitelist', { id });
    await get().refreshWhitelist();
    get().pushToast('已从白名单移除', 'brand');
  },

  auditLogs: [],
  refreshAuditLogs: async (limit = 40) => {
    if (!isTauriRuntime()) return;
    try {
      const logs = await ipcInvoke<AuditLogEntry[]>('list_audit_logs', { limit });
      set({ auditLogs: logs });
    } catch {
      // ignore
    }
  },

  toasts: [],
  pushToast: (message, tone = 'brand') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [{ id, message, tone, createdAt: Date.now() }, ...s.toasts].slice(0, 4) }));
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  confirmRequest: null,
  requestConfirm: (req) => set({ confirmRequest: req }),
  closeConfirm: () => set({ confirmRequest: null }),

  cleanableBytes: 0,
  setCleanableBytes: (bytes) => set({ cleanableBytes: bytes }),
  memoryPercent: 0,
  setMemoryPercent: (pct) => set({ memoryPercent: pct }),
}));
