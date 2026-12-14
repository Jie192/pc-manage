import { useEffect, useState } from 'react';
import { Button, Space } from 'antd';
import {
  CheckOutlined,
  CopyOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  SafetyOutlined,
  SyncOutlined,
} from '@ant-design/icons';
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
          <Button
            size="small"
            loading={loadingHosts}
            icon={<ReloadOutlined />}
            onClick={loadHostsInfo}
          >
            刷新信息
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl pc-elevated text-[13px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileTextOutlined className="shrink-0" style={{ color: 'var(--pc-brand-text)' }} />
            <span className="font-mono break-all">{hostsPath}</span>
          </div>
          <Button
            size="small"
            icon={
              copiedPath ? (
                <CheckOutlined style={{ color: 'var(--pc-safe)' }} />
              ) : (
                <CopyOutlined />
              )
            }
            onClick={handleCopyPath}
          >
            {copiedPath ? '已复制' : '复制路径'}
          </Button>
        </div>

        <Space wrap size={10} className="pt-1">
          <Button
            type="primary"
            icon={<SafetyOutlined />}
            onClick={() => openHosts(true)}
          >
            {runtime.isElevated ? '编辑 Hosts（记事本）' : '管理员编辑（记事本）'}
          </Button>
          <Button icon={<FileTextOutlined />} onClick={() => openHosts(false)}>
            只读快速打开
          </Button>
          <Button icon={<FolderOpenOutlined />} onClick={handleRevealHosts}>
            在资源管理器中定位
          </Button>
          <HoverTooltip content={GLOSSARY.dnsFlush} placement="bottom">
            <Button
              loading={flushingDns}
              icon={<SyncOutlined />}
              onClick={flushDns}
            >
              {flushingDns ? '刷新中...' : '刷新 DNS 缓存'}
            </Button>
          </HoverTooltip>
        </Space>
      </SectionCard>
    </div>
  );
}
