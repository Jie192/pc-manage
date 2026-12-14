import { useEffect } from 'react';
import { AppShell } from '@/components/Layout/AppShell';
import { consumeRelaunchRoute, useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
import { useStorageStore, type StorageTab } from '@/modules/storage/useStorageStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useNetworkTelemetryStore } from '@/modules/dashboard/useNetworkTelemetryStore';
import type { ToolboxToolId } from '@/modules/toolbox/registry';
import { applyThemeMode } from '@/services/theme';
import { ipcInvoke, ipcListen, isTauriRuntime } from '@/services/ipc';
import type {
  AppSettings,
  CleanCandidate,
  CleanerProgress,
  DiskScanProgress,
  DiskScanSummary,
  MemorySnapshotPayload,
  NetworkTelemetrySnapshot,
  ThemeMode,
} from '@/types';

export function App() {
  useEffect(() => {
    const appStore = useAppStore.getState();
    const diskStore = useDiskStore.getState();
    const memStore = useMemoryStore.getState();

    // 1. Apply stored theme & listen for OS system dark/light changes
    applyThemeMode(appStore.themeMode);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => useAppStore.getState().syncSystemTheme();
    mq.addEventListener('change', onSystemThemeChange);

    // 2. Hydrate initial runtime state from Rust backend
    appStore.refreshRuntime().then(() => {
      const restored = consumeRelaunchRoute();
      if (restored) {
        const currentApp = useAppStore.getState();
        currentApp.setActiveModule(restored.activeModule);
        if (restored.settingsTab) {
          currentApp.setSettingsTab(restored.settingsTab);
        }
        if (
          restored.storageTab === 'disk' ||
          restored.storageTab === 'clean' ||
          restored.storageTab === 'dedup'
        ) {
          useStorageStore.getState().setActiveTab(restored.storageTab as StorageTab);
        }
        if (restored.deepCleanExpanded) {
          useStorageStore.getState().setDeepCleanExpanded(true);
        }
        if (restored.memorySubView === 'rules') {
          useMemoryStore.getState().openRules();
        }
        if (restored.toolboxToolId) {
          useToolboxStore.getState().openTool(restored.toolboxToolId as ToolboxToolId);
        }
        if (currentApp.runtime.isElevated) {
          currentApp.pushToast('已切换至管理员权限模式，并为您恢复至原页面', 'safe');
        }
      }
    });
    appStore.refreshAutostart();
    appStore.refreshWhitelist();
    appStore.refreshAuditLogs(30);
    diskStore.fetchDrives();
    memStore.fetchInitial();
    useNetworkTelemetryStore.getState().fetchInitial();

    if (isTauriRuntime()) {
      ipcInvoke<AppSettings>('get_settings')
        .then((s) => {
          useAppStore.getState().hydrateSettings(s);
          if (s.themeMode === 'system' || s.themeMode === 'dark' || s.themeMode === 'light') {
            const current = useAppStore.getState().themeMode;
            if (current !== s.themeMode) {
              useAppStore.getState().setThemeMode(s.themeMode as ThemeMode);
            }
          }
        })
        .catch(() => {});

      // Background lightweight safe-cleanable estimate for sidebar badge
      ipcInvoke<CleanCandidate[]>('scan_cleaner_targets')
        .then((list) => {
          const sum = list
            .filter((c) => c.riskLevel === 'safe')
            .reduce((acc, c) => acc + c.sizeBytes, 0);
          useAppStore.getState().setCleanableBytes(sum);
        })
        .catch(() => {});
    }

    // 3. Subscribe to Tauri streaming events
    const unlisteners: Promise<() => void>[] = [
      ipcListen<string>('window:material', (mat) => {
        const normalized = mat === 'mica' ? 'mica' : 'none';
        document.documentElement.dataset.material = normalized;
        useAppStore.setState((s) => ({
          runtime: { ...s.runtime, windowMaterial: normalized },
        }));
      }),
      ipcListen<DiskScanProgress>('disk:scan_progress', (p) => {
        useDiskStore.getState().onScanProgress(p);
      }),
      ipcListen<DiskScanSummary>('disk:scan_complete', (s) => {
        useDiskStore.getState().onScanComplete(s);
        useAppStore
          .getState()
          .pushToast(
            `${s.rootPath} 扫描完成（${s.totalFiles.toLocaleString()} 文件，耗时 ${(s.durationMs / 1000).toFixed(2)}s）`,
            'safe'
          );
      }),
      ipcListen<string>('disk:scan_cancelled', () => {
        useDiskStore.getState().onScanCancelled();
        useAppStore.getState().pushToast('已取消磁盘扫描', 'brand');
      }),
      ipcListen<{ message: string }>('disk:scan_error', (e) => {
        useDiskStore.getState().onScanError(e.message);
        useAppStore.getState().pushToast(`扫描失败：${e.message}`, 'danger');
      }),
      ipcListen<CleanerProgress>('cleaner:progress', (p) => {
        useCleanerStore.getState().setCleanProgress(p);
      }),
      ipcListen<MemorySnapshotPayload>('memory:snapshot', (snap) => {
        useMemoryStore.getState().setSnapshot(snap);
        useAppStore.getState().setSelfMemoryBytes(snap.selfMemoryBytes);
        useAppStore.getState().setMemoryPercent(snap.system.usagePercent);
      }),
      ipcListen<NetworkTelemetrySnapshot>('telemetry:network', (netSnap) => {
        useNetworkTelemetryStore.getState().setSnapshot(netSnap);
      }),
      ipcListen<{ ruleName: string; summary: string }>('memory:rule_triggered', (evt) => {
        useAppStore.getState().pushToast(`[自动规则] ${evt.ruleName}：${evt.summary}`, 'caution');
        useAppStore.getState().refreshAuditLogs(30);
      }),
    ];

    return () => {
      mq.removeEventListener('change', onSystemThemeChange);
      unlisteners.forEach((p) => p.then((fn) => fn()));
    };
  }, []);

  return <AppShell />;
}

export default App;
