import { useMemo } from 'react';
import { Button, Tag } from 'antd';
import {
  ControlOutlined,
  CopyOutlined,
  DesktopOutlined,
  ExportOutlined,
  FileTextOutlined,
  GlobalOutlined,
  HistoryOutlined,
  RightOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useNetworkTelemetryStore } from '@/modules/dashboard/useNetworkTelemetryStore';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { AUDIT_CATEGORY_META } from '@/components/Audit/AuditLogPanel';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard, formatBytes, formatIsoTime } from '@/utils/format';

function NetworkQuickOpsCard() {
  const netTelemetry = useNetworkTelemetryStore((s) => s.snapshot);
  const network = useToolboxStore((s) => s.network);
  const flushDns = useToolboxStore((s) => s.flushDns);
  const flushingDns = useToolboxStore((s) => s.flushingDns);
  const openTool = useToolboxStore((s) => s.openTool);

  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const proxy = netTelemetry?.proxy ?? network?.proxy;
  const proxyActive = Boolean(proxy?.enabled || proxy?.autoConfigUrl);

  const primaryAdapter = useMemo(() => {
    if (!network?.adapters?.length) return null;
    if (network.primaryAdapterName) {
      const exact = network.adapters.find((a) => a.name === network.primaryAdapterName);
      if (exact) return exact;
    }
    return network.adapters.find((a) => a.isUp && a.ipv4Addresses.length > 0) ?? network.adapters[0];
  }, [network]);

  const primaryIp = network?.primaryIpv4 ?? primaryAdapter?.ipv4Addresses[0]?.address ?? null;
  const gateway = primaryAdapter?.gateways[0] ?? '—';
  const primaryDns = primaryAdapter?.dnsServers[0] ?? '—';

  const jumpTool = (toolId: 'network' | 'hosts' | 'env' | 'sysinfo') => {
    openTool(toolId);
    setActiveModule('toolbox');
  };

  const handleCopyText = async (label: string, val: string | null) => {
    if (!val || val === '—') return;
    const ok = await copyTextToClipboard(val);
    if (ok) pushToast(`已复制${label}：${val}`, 'safe');
  };

  const handleOpenProxySettings = async () => {
    try {
      await ipcInvoke('open_windows_settings', { uri: 'ms-settings:network-proxy' });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  return (
    <article className="rounded-2xl pc-card p-4 flex flex-col justify-between gap-3 min-w-0">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <GlobalOutlined style={{ color: 'var(--pc-brand-text)' }} />
          <h2 className="pc-section-title m-0 truncate">网络详情与快捷运维</h2>
        </div>
        <Button
          type="link"
          size="small"
          onClick={() => jumpTool('network')}
          icon={<RightOutlined />}
          iconPlacement="end"
          className="px-1 font-medium shrink-0"
        >
          工具箱
        </Button>
      </header>

      <div className="space-y-2.5 flex-1">
        {/* Local Network Quick Specs */}
        <div className="grid grid-cols-3 gap-2 rounded-xl pc-elevated p-3 text-xs">
          <div className="min-w-0">
            <div className="text-[11px] pc-text-muted">本机 IPv4</div>
            <button
              type="button"
              disabled={!primaryIp}
              onClick={() => handleCopyText('本机 IPv4', primaryIp)}
              className="mt-0.5 inline-flex items-center gap-1 max-w-full font-mono font-semibold tabular hover:text-[var(--pc-brand-text)] transition disabled:opacity-60"
              title={primaryIp ? `点击复制 ${primaryIp}` : undefined}
            >
              <span className="truncate">{primaryIp ?? '—'}</span>
              {primaryIp && <CopyOutlined className="text-[10px] shrink-0 opacity-60" />}
            </button>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] pc-text-muted">默认网关</div>
            <div className="mt-0.5 font-mono font-medium tabular truncate" title={gateway}>
              {gateway}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] pc-text-muted">首选 DNS</div>
            <div className="mt-0.5 font-mono font-medium tabular truncate" title={primaryDns}>
              {primaryDns}
            </div>
          </div>
        </div>

        {/* System Proxy Strip */}
        <div
          className="rounded-xl px-3 py-2 border flex flex-wrap items-center justify-between gap-2 text-xs"
          style={
            proxyActive
              ? {
                  background: 'var(--pc-caution-bg)',
                  borderColor: 'var(--pc-caution-border)',
                }
              : {
                  background: 'var(--pc-bg-elevated)',
                  borderColor: 'var(--pc-border)',
                }
          }
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="inline-flex items-center shrink-0 font-medium">
              系统代理
              <TermHelp content={GLOSSARY.systemProxy} label="系统代理" />
            </span>
            {proxyActive ? (
              <>
                <Tag
                  variant="outlined"
                  className="m-0 rounded-full text-[11px] font-medium px-2 leading-[18px] shrink-0"
                  style={{
                    color: 'var(--pc-caution)',
                    backgroundColor: 'var(--pc-bg-card)',
                    borderColor: 'var(--pc-caution-border)',
                  }}
                >
                  已开启
                </Tag>
                <span
                  className="font-mono pc-text-sec truncate"
                  title={proxy?.server || proxy?.autoConfigUrl}
                >
                  {proxy?.enabled && proxy.server ? proxy.server : 'PAC 脚本'}
                </span>
              </>
            ) : (
              <Tag
                variant="outlined"
                className="m-0 rounded-full text-[11px] font-medium px-2 leading-[18px] shrink-0"
                style={{
                  color: 'var(--pc-safe)',
                  backgroundColor: 'var(--pc-safe-bg)',
                  borderColor: 'var(--pc-safe-border)',
                }}
              >
                直连
              </Tag>
            )}
          </div>

          <HoverTooltip content="打开 Windows 原生代理设置页管理代理开关">
            <Button
              size="small"
              icon={<ExportOutlined />}
              onClick={handleOpenProxySettings}
            >
              {proxyActive ? '去关闭代理' : '代理设置'}
            </Button>
          </HoverTooltip>
        </div>
      </div>

      {/* Quick Ops Action Bar */}
      <footer className="pt-2.5 border-t pc-divider flex flex-wrap items-center gap-2">
        <HoverTooltip content={GLOSSARY.dnsFlush}>
          <Button
            size="small"
            loading={flushingDns}
            icon={<SyncOutlined />}
            onClick={flushDns}
          >
            刷新 DNS
          </Button>
        </HoverTooltip>
        <Button size="small" icon={<FileTextOutlined />} onClick={() => jumpTool('hosts')}>
          Hosts 入口
        </Button>
        <Button size="small" icon={<ControlOutlined />} onClick={() => jumpTool('env')}>
          PATH 体检
        </Button>
        <Button size="small" icon={<DesktopOutlined />} onClick={() => jumpTool('sysinfo')}>
          硬件摘要
        </Button>
      </footer>
    </article>
  );
}

function RecentActivityCard() {
  const auditLogs = useAppStore((s) => s.auditLogs);
  const selfMemoryBytes = useAppStore((s) => s.selfMemoryBytes);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const openSettingsTab = useAppStore((s) => s.openSettingsTab);
  const sysSummary = useToolboxStore((s) => s.sysSummary);
  const openTool = useToolboxStore((s) => s.openTool);

  const recentLogs = auditLogs.slice(0, 4);
  const primaryGpu = sysSummary?.gpus?.[0] ?? null;

  const handleOpenAudit = () => {
    openSettingsTab('audit');
  };

  const handleOpenSysInfo = () => {
    openTool('sysinfo');
    setActiveModule('toolbox');
  };

  return (
    <article className="rounded-2xl pc-card p-4 flex flex-col justify-between gap-3 min-w-0">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <HistoryOutlined style={{ color: 'var(--pc-safe)' }} />
          <h2 className="pc-section-title m-0 truncate">最近管控与清理记录</h2>
        </div>
        <Button
          type="link"
          size="small"
          onClick={handleOpenAudit}
          icon={<RightOutlined />}
          iconPlacement="end"
          className="px-1 font-medium shrink-0"
        >
          全部日志
        </Button>
      </header>

      <div
        className={`flex-1 flex flex-col min-w-0 ${
          recentLogs.length > 0 ? 'justify-start' : 'justify-center'
        }`}
      >
        {recentLogs.length > 0 ? (
          <ul className="divide-y pc-divider list-none m-0 p-0">
            {recentLogs.map((log) => {
              const cat = AUDIT_CATEGORY_META[log.category] ?? {
                label: log.category,
                color: 'var(--pc-text-secondary)',
                bg: 'var(--pc-bg-elevated)',
                border: 'var(--pc-border)',
              };
              return (
                <li
                  key={log.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 text-xs min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Tag
                      variant="outlined"
                      className="m-0 rounded text-[10px] px-1.5 leading-[17px] shrink-0"
                      style={{
                        color: cat.color,
                        backgroundColor: cat.bg,
                        borderColor: cat.border,
                      }}
                    >
                      {cat.label}
                    </Tag>
                    <span className="truncate pc-text-sec" title={log.detail}>
                      {log.detail}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular">
                    {log.freedBytes > 0 && (
                      <span
                        className="font-mono font-semibold"
                        style={{ color: 'var(--pc-safe)' }}
                      >
                        +{formatBytes(log.freedBytes, 0)}
                      </span>
                    )}
                    <span className="text-[11px] pc-text-muted">
                      {formatIsoTime(log.createdAt)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-xl pc-elevated px-3.5 py-3 text-xs pc-text-sec leading-relaxed">
            暂无近期操作记录。执行内存修剪、智能清理、刷新 DNS 或触发自动规则后，完整审计轨迹将自动展示在此。
          </div>
        )}
      </div>

      <footer className="pt-2.5 border-t pc-divider flex items-center justify-between gap-2 text-[11px] pc-text-muted min-w-0">
        <span className="truncate" title={primaryGpu ?? undefined}>
          {primaryGpu ? `显卡：${primaryGpu}` : '本机硬件就绪'}
          {selfMemoryBytes > 0 ? ` · 本程序仅占 ${formatBytes(selfMemoryBytes, 1)}` : ''}
        </span>
        <button
          type="button"
          onClick={handleOpenSysInfo}
          className="pc-link hover:underline font-medium shrink-0 inline-flex items-center gap-0.5"
        >
          <span>配置详情</span>
          <RightOutlined className="text-[10px]" />
        </button>
      </footer>
    </article>
  );
}

export function QuickOpsAndActivityRow() {
  return (
    <section aria-label="快捷运维与管控动态" className="pc-bento-lower">
      <NetworkQuickOpsCard />
      <RecentActivityCard />
    </section>
  );
}
