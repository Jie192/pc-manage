import { create } from 'zustand';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { DiskNodeItem, DiskScanProgress, DiskScanSummary, DriveInfo } from '@/types';

interface DiskStore {
  drives: DriveInfo[];
  loadingDrives: boolean;
  selectedDrive: string;
  customPath: string;

  scanning: boolean;
  activeScanId: string | null;
  progress: DiskScanProgress | null;
  summary: DiskScanSummary | null;

  currentNodeId: number;
  breadcrumbs: DiskNodeItem[];
  children: DiskNodeItem[];
  loadingChildren: boolean;
  snapshotDirty: boolean;

  fetchDrives: () => Promise<void>;
  setSelectedDrive: (mount: string) => void;
  setCustomPath: (path: string) => void;
  startScan: (rootPath: string) => Promise<void>;
  cancelScan: () => Promise<void>;
  clearScan: () => Promise<void>;
  onScanProgress: (p: DiskScanProgress) => void;
  onScanComplete: (s: DiskScanSummary) => Promise<void>;
  onScanCancelled: () => void;
  onScanError: (msg: string) => void;
  navigateToNode: (nodeId: number) => Promise<void>;
  refreshCurrentDirectory: () => Promise<void>;
  markItemRemovedLocally: (removedPath: string) => void;
}

export const useDiskStore = create<DiskStore>((set, get) => ({
  drives: [],
  loadingDrives: false,
  selectedDrive: '',
  customPath: '',

  scanning: false,
  activeScanId: null,
  progress: null,
  summary: null,

  currentNodeId: 0,
  breadcrumbs: [],
  children: [],
  loadingChildren: false,
  snapshotDirty: false,

  fetchDrives: async () => {
    if (!isTauriRuntime()) return;
    set({ loadingDrives: true });
    try {
      const drives = await ipcInvoke<DriveInfo[]>('get_drives');
      const current = get().selectedDrive;
      const nextSelected =
        current && drives.some((d) => d.mountPoint === current)
          ? current
          : drives[0]?.mountPoint ?? '';
      set({ drives, selectedDrive: nextSelected });
    } finally {
      set({ loadingDrives: false });
    }
  },

  setSelectedDrive: (mount) => set({ selectedDrive: mount }),
  setCustomPath: (path) => set({ customPath: path }),

  startScan: async (rootPath) => {
    const prevId = get().activeScanId;
    if (get().scanning && prevId) {
      await ipcInvoke('cancel_disk_scan', { scanId: prevId }).catch(() => {});
    }
    set({
      scanning: true,
      progress: {
        scanId: '',
        rootPath,
        scannedFiles: 0,
        scannedDirs: 0,
        scannedBytes: 0,
        skippedReparse: 0,
        skippedCloud: 0,
        currentPath: rootPath,
      },
    });
    const scanId = await ipcInvoke<string>('start_disk_scan', { rootPath });
    set({ activeScanId: scanId });
  },

  cancelScan: async () => {
    const id = get().activeScanId;
    if (!id) return;
    await ipcInvoke('cancel_disk_scan', { scanId: id }).catch(() => {});
    set({ scanning: false, progress: null });
  },

  clearScan: async () => {
    await ipcInvoke('clear_disk_scan_session').catch(() => {});
    set({
      activeScanId: null,
      summary: null,
      progress: null,
      currentNodeId: 0,
      breadcrumbs: [],
      children: [],
      snapshotDirty: false,
    });
  },

  onScanProgress: (p) => {
    if (get().activeScanId && p.scanId !== get().activeScanId) return;
    set({ progress: p });
  },

  onScanComplete: async (summary) => {
    set({
      scanning: false,
      activeScanId: summary.scanId,
      summary,
      progress: null,
      currentNodeId: summary.rootNodeId,
      snapshotDirty: false,
    });
    await get().navigateToNode(summary.rootNodeId);
  },

  onScanCancelled: () => set({ scanning: false, progress: null }),

  onScanError: (_msg) => set({ scanning: false, progress: null }),

  navigateToNode: async (nodeId) => {
    const scanId = get().summary?.scanId;
    if (!scanId) return;
    set({ loadingChildren: true, currentNodeId: nodeId });
    try {
      const [children, breadcrumbs] = await Promise.all([
        ipcInvoke<DiskNodeItem[]>('get_directory_children', { scanId, nodeId, limit: 500 }),
        ipcInvoke<DiskNodeItem[]>('get_directory_breadcrumbs', { scanId, nodeId }),
      ]);
      set({ children, breadcrumbs });
    } catch (err) {
      console.error(formatIpcError(err));
    } finally {
      set({ loadingChildren: false });
    }
  },

  refreshCurrentDirectory: async () => {
    const nodeId = get().currentNodeId;
    await get().navigateToNode(nodeId);
  },

  markItemRemovedLocally: (removedPath) => {
    const targetLower = removedPath.toLowerCase();
    set((s) => ({
      snapshotDirty: true,
      children: s.children.filter((item) => item.path.toLowerCase() !== targetLower),
      summary: s.summary
        ? {
            ...s.summary,
            largeFiles: s.summary.largeFiles.filter(
              (f) => f.path.toLowerCase() !== targetLower
            ),
          }
        : null,
    }));
  },
}));
