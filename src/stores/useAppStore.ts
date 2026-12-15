import { create } from 'zustand';
import {
  applyThemeMode,
  getResolvedTheme,
  loadStoredThemeMode,
  syncDocumentThemeAttr,
} from '@/services/theme';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import { dispatchNotification, type FeedbackTone } from '@/services/feedback';
import type {
  AppRuntimeInfo,
  AppSettings,
  AuditLogEntry,
  ThemeMode,
  WhitelistEntry,
} from '@/types';

const RELAUNCH_ROUTE_KEY = 'pc-manage:relaunch-route';

export interface RelaunchRouteSnapshot {
  activeModule: string;
  storageTab?: string;
  deepCleanExpanded?: boolean;
  memorySubView?: string;
  toolboxToolId?: string;
  settingsTab?: SettingsTab;
  ts: number;
}

export function consumeRelaunchRoute(): RelaunchRouteSnapshot | null {
  try {
    const raw = window.localStorage.getItem(RELAUNCH_ROUTE_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(RELAUNCH_ROUTE_KEY);
    const parsed = JSON.parse(raw) as RelaunchRouteSnapshot;
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > 60_000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface ToastItem {
  id: string;
  message: string;
  tone: FeedbackTone;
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

export type SettingsTab = 'general' | 'whitelist' | 'audit';

interface AppStore {
  activeModule: string;
  setActiveModule: (id: string) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettingsTab: (tab: SettingsTab) => void;

  themeMode: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  syncSystemTheme: () => void;

  appSettings: AppSettings;
  hydrateSettings: (settings: AppSettings) => void;
  updateAppSettings: (patch: Partial<AppSettings>) => Promise<void>;

  autostartEnabled: boolean;
  refreshAutostart: () => Promise<void>;
  openStartupFolder: () => Promise<void>;

  relaunchAsAdmin: (routeSnapshot?: Partial<RelaunchRouteSnapshot>) => Promise<void>;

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
  settingsTab: 'general',
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  openSettingsTab: (settingsTab) => set({ activeModule: 'settings', settingsTab }),

  themeMode: initialThemeMode,
  resolvedTheme: getResolvedTheme(initialThemeMode),
  appSettings: {
    themeMode: initialThemeMode,
    memorySampleIntervalMs: 1000,
    closeToTray: true,
  },
  hydrateSettings: (settings) => {
    set({
      appSettings: {
        themeMode: settings.themeMode,
        memorySampleIntervalMs: settings.memorySampleIntervalMs || 1000,
        closeToTray: settings.closeToTray ?? true,
      },
    });
  },
  updateAppSettings: async (patch) => {
    const next: AppSettings = {
      ...get().appSettings,
      ...patch,
    };
    set({ appSettings: next });
    if (isTauriRuntime()) {
      try {
        await ipcInvoke('save_settings', { settings: next });
      } catch (err) {
        get().pushToast(formatIpcError(err), 'danger');
      }
    }
  },

  autostartEnabled: false,
  refreshAutostart: async () => {
    if (!isTauriRuntime()) return;
    try {
      const enabled = await ipcInvoke<boolean>('get_autostart_enabled');
      set({ autostartEnabled: enabled });
    } catch {
      // ignore
    }
  },
  openStartupFolder: async () => {
    try {
      await ipcInvoke('open_startup_folder');
    } catch (err) {
      get().pushToast(formatIpcError(err), 'caution');
    }
  },

  relaunchAsAdmin: async (routeSnapshot) => {
    try {
      const payload: RelaunchRouteSnapshot = {
        activeModule: get().activeModule,
        settingsTab: get().settingsTab,
        ...routeSnapshot,
        ts: Date.now(),
      };
      try {
        window.localStorage.setItem(RELAUNCH_ROUTE_KEY, JSON.stringify(payload));
      } catch {
        // ignore storage quota errors
      }
      await ipcInvoke('request_admin_relaunch');
    } catch (err) {
      try {
        window.localStorage.removeItem(RELAUNCH_ROUTE_KEY);
      } catch {
        // ignore
      }
      get().pushToast(formatIpcError(err), 'caution');
    }
  },

  setThemeMode: async (mode) => {
    // Update themeMode immediately so any matchMedia `change` fired by win.setTheme(null)
    // is accepted by syncSystemTheme() instead of being ignored.
    const nextSettings: AppSettings = {
      ...get().appSettings,
      themeMode: mode,
    };
    if (mode === 'dark' || mode === 'light') {
      syncDocumentThemeAttr(mode);
      set({ themeMode: mode, resolvedTheme: mode, appSettings: nextSettings });
    } else {
      set({ themeMode: mode, appSettings: nextSettings });
    }

    const resolved = await applyThemeMode(mode);
    if (get().themeMode === mode) {
      syncDocumentThemeAttr(resolved);
      set({ resolvedTheme: resolved });
    }

    if (mode === 'system' && typeof window !== 'undefined') {
      // Safety re-sync in case WebView2 updates prefers-color-scheme asynchronously
      window.setTimeout(() => {
        if (get().themeMode === 'system') {
          get().syncSystemTheme();
        }
      }, 80);
    }

    if (isTauriRuntime()) {
      try {
        await ipcInvoke('save_settings', {
          settings: nextSettings,
        });
      } catch {
        // Non-blocking settings persistence
      }
    }
  },
  syncSystemTheme: () => {
    const mode = get().themeMode;
    if (mode === 'system') {
      const resolved = getResolvedTheme('system');
      syncDocumentThemeAttr(resolved);
      set({ resolvedTheme: resolved });
    }
  },

  runtime: {
    isElevated: false,
    appVersion: '0.1.1',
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
      set({
        runtime: info,
        autostartEnabled: Boolean(info.autostartEnabled),
      });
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
    dispatchNotification(message, tone);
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
