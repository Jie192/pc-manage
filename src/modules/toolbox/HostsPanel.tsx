import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FolderOpen,
  RefreshCw,
  RotateCw,
  Shield,
} from 'lucide-react';
import { SectionCard } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard, formatBytes, formatRelativeTime } from '@/utils/format';

export function HostsPanel() {
  const {
    hostsInfo,
    loadingHosts,
    flushingDns,
    loadHostsInfo,
    openHosts,
    flushDns,
  } = useToolboxStore();

  const pushToast = useAppStore((s) => s.pushToast);
  const runtime = useAppStore((s) => s.runtime);
  const [copiedPath, setCopiedPath] = useState(false);

  useEffect(() => {
    if (!hostsInfo && !loadingHosts) {
      loadHostsInfo();
    }
  }, []);

  const hostsPath = hostsInfo?.path ?? 'C:\\Windows\\System32\\drivers\\etc\\hosts';

  const handleCopyPath = async () => {
    const ok = await copyTextToClipboard(hostsPath);
    if (ok) {
      setCopiedPath(true);
      pushToast(`已复制路径：${hostsPath}`, 'safe');
      window.setTimeout(() => setCopiedPath(false), 1600);
    } else {
      pushToast('复制失败，请手动复制', 'caution');
    }
  };

  const handleRevealHosts = async () => {
    try {
      await ipcInvoke('reveal_in_explorer', { path: hostsPath });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  return (
    <div className="space-y-5">
      {/* Status KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl pc-card p-5 space-y-1.5">
          <div className="text-[13px] pc-text-sec inline-flex items-center gap-1">
            有效映射条目
            <TermHelp content={GLOSSARY.hostsFile} />
          </div>
          <div className="pc-kpi-value font-mono tabular">
            {hostsInfo ? hostsInfo.activeEntryCount : '—'}
          </div>
          <div className="text-xs pc-text-muted">已排除空行与 # 注释行</div>
        </div>

        <div className="rounded-2xl pc-card p-5 space-y-1.5">
          <div className="text-[13px] pc-text-sec">文件大小</div>
          <div className="pc-kpi-value font-mono tabular">
            {hostsInfo?.exists ? formatBytes(hostsInfo.sizeBytes, 1) : '—'}
          </div>
          <div className="text-xs pc-text-muted">
            {hostsInfo?.exists ? '文件状态正常' : '未检测到系统 hosts 文件'}
          </div>
        </div>

        <div className="rounded-2xl pc-card p-5 space-y-1.5">
          <div className="text-[13px] pc-text-sec">最近修改时间</div>
          <div className="text-[22px] font-bold tracking-tight tabular pt-1">
            {hostsInfo?.exists ? formatRelativeTime(hostsInfo.modifiedTs) : '—'}
          </div>
          <div className="text-xs pc-text-muted">修改保存后建议刷新 DNS 缓存</div>
        </div>
      </div>

      {/* Main Quick Action Card */}
      <SectionCard
        title="快捷打开与维护"
        subtitle={
          runtime.isElevated
            ? '当前已具备管理员权限，可直接用记事本打开并保存修改'
            : '点击「管理员编辑」时仅对记事本单独申请 UAC 提权，无需重启 PC Manage'
        }
        action={
          <button
            type="button"
            disabled={loadingHosts}
            onClick={loadHostsInfo}
            className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHosts ? 'animate-spin' : ''}`} />
            刷新信息
          </button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl pc-elevated text-[13px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 className="w-4 h-4 shrink-0" style={{ color: 'var(--pc-brand-text)' }} />
            <span className="font-mono break-all">{hostsPath}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyPath}
            className="pc-btn-ghost px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1 shrink-0"
          >
            {copiedPath ? (
              <Check className="w-3.5 h-3.5" style={{ color: 'var(--pc-safe)' }} />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedPath ? '已复制' : '复制路径'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => openHosts(true)}
            className="px-4 py-2 rounded-lg text-[13px] pc-btn-primary inline-flex items-center gap-1.5"
          >
            <Shield className="w-4 h-4" />
            {runtime.isElevated ? '编辑 Hosts（记事本）' : '管理员编辑（记事本）'}
          </button>
          <button
            type="button"
            onClick={() => openHosts(false)}
            className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <FileCode2 className="w-4 h-4" />
            只读快速打开
          </button>
          <button
            type="button"
            onClick={handleRevealHosts}
            className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <FolderOpen className="w-4 h-4" />
            在资源管理器中定位
          </button>
          <HoverTooltip content={GLOSSARY.dnsFlush} placement="bottom">
            <button
              type="button"
              disabled={flushingDns}
              onClick={flushDns}
              className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
            >
              <RotateCw className={`w-4 h-4 ${flushingDns ? 'animate-spin' : ''}`} />
              {flushingDns ? '刷新中...' : '刷新 DNS 缓存'}
            </button>
          </HoverTooltip>
        </div>
      </SectionCard>
    </div>
  );
}
