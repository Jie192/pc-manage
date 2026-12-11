import { create } from 'zustand';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { useAppStore } from '@/stores/useAppStore';
import type {
  EnvInspectSummary,
  FlushDnsResult,
  HostsQuickInfo,
  NetworkOverview,
  PublicIpInfo,
  SystemSummary,
} from '@/types';
import type { ToolboxToolId } from '@/modules/toolbox/registry';

interface ToolboxStoreState {
  activeToolId: ToolboxToolId | null;
  network: NetworkOverview | null;
  loadingNetwork: boolean;
  publicIp: PublicIpInfo | null;
  loadingPublicIp: boolean;
  flushingDns: boolean;
  hostsInfo: HostsQuickInfo | null;
  loadingHosts: boolean;

  envSummary: EnvInspectSummary | null;
  loadingEnv: boolean;

  sysSummary: SystemSummary | null;
  loadingSys: boolean;

  openTool: (id: ToolboxToolId) => void;
  closeTool: () => void;
  loadNetwork: (silent?: boolean) => Promise<void>;
  loadHostsInfo: () => Promise<void>;
  queryPublicIp: () => Promise<void>;
  flushDns: () => Promise<void>;
  openHosts: (asAdmin: boolean) => Promise<void>;
  loadEnvSummary: (silent?: boolean) => Promise<void>;
  loadSysSummary: (silent?: boolean) => Promise<void>;
}

export const useToolboxStore = create<ToolboxStoreState>((set) => ({
  activeToolId: null,
  network: null,
  loadingNetwork: false,
  publicIp: null,
  loadingPublicIp: false,
  flushingDns: false,
  hostsInfo: null,
  loadingHosts: false,

  envSummary: null,
  loadingEnv: false,

  sysSummary: null,
  loadingSys: false,

  openTool: (activeToolId) => set({ activeToolId }),
  closeTool: () => set({ activeToolId: null }),

  loadNetwork: async (silent = false) => {
    set({ loadingNetwork: true });
    try {
      const network = await ipcInvoke<NetworkOverview>('get_network_overview');
      set({ network, loadingNetwork: false });
    } catch (err) {
      set({ loadingNetwork: false });
      if (!silent) {
        useAppStore.getState().pushToast(formatIpcError(err), 'danger');
      }
    }
  },

  loadHostsInfo: async () => {
    set({ loadingHosts: true });
    try {
      const hostsInfo = await ipcInvoke<HostsQuickInfo>('get_hosts_quick_info');
      set({ hostsInfo, loadingHosts: false });
    } catch {
      set({ loadingHosts: false });
    }
  },

  queryPublicIp: async () => {
    set({ loadingPublicIp: true });
    try {
      const publicIp = await ipcInvoke<PublicIpInfo>('fetch_public_ip');
      set({ publicIp, loadingPublicIp: false });
      useAppStore.getState().pushToast(`公网 IP：${publicIp.ip}`, 'safe');
    } catch (err) {
      set({ loadingPublicIp: false });
      useAppStore.getState().pushToast(formatIpcError(err), 'caution');
    }
  },

  flushDns: async () => {
    set({ flushingDns: true });
    try {
      const res = await ipcInvoke<FlushDnsResult>('flush_dns_cache');
      set({ flushingDns: false });
      useAppStore.getState().pushToast(res.message, res.success ? 'safe' : 'caution');
      useAppStore.getState().refreshAuditLogs();
    } catch (err) {
      set({ flushingDns: false });
      useAppStore.getState().pushToast(formatIpcError(err), 'danger');
    }
  },

  openHosts: async (asAdmin) => {
    try {
      await ipcInvoke('open_hosts_file', { asAdmin });
      useAppStore
        .getState()
        .pushToast(
          asAdmin ? '已以管理员权限在记事本打开 hosts 文件' : '已在记事本打开 hosts 文件（只读查看）',
          'safe'
        );
      if (asAdmin) {
        useAppStore.getState().refreshAuditLogs();
      }
    } catch (err) {
      useAppStore.getState().pushToast(formatIpcError(err), 'caution');
    }
  },

  loadEnvSummary: async (silent = false) => {
    set({ loadingEnv: true });
    try {
      const envSummary = await ipcInvoke<EnvInspectSummary>('get_env_inspect_summary');
      set({ envSummary, loadingEnv: false });
    } catch (err) {
      set({ loadingEnv: false });
      if (!silent) {
        useAppStore.getState().pushToast(formatIpcError(err), 'danger');
      }
    }
  },

  loadSysSummary: async (silent = false) => {
    set({ loadingSys: true });
    try {
      const sysSummary = await ipcInvoke<SystemSummary>('get_system_summary');
      set({ sysSummary, loadingSys: false });
    } catch (err) {
      set({ loadingSys: false });
      if (!silent) {
        useAppStore.getState().pushToast(formatIpcError(err), 'danger');
      }
    }
  },
}));
