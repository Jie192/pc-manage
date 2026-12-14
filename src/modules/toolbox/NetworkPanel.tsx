import { useEffect, useState } from 'react';
import { Button, Empty, Spin, Tag } from 'antd';
import {
  ApiOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckOutlined,
  CopyOutlined,
  ExportOutlined,
  GlobalOutlined,
  ReloadOutlined,
  SyncOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import { AppleSwitch, SectionCard } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useNetworkTelemetryStore } from '@/modules/dashboard/useNetworkTelemetryStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard, formatSpeed } from '@/utils/format';
import type { NetworkAdapterInfo } from '@/types';

export function NetworkPanel() {
  const {
    network,
    loadingNetwork,
    flushingDns,
    loadNetwork,
    flushDns,
  } = useToolboxStore();

  const pushToast = useAppStore((s) => s.pushToast);
  const netTelemetry = useNetworkTelemetryStore((s) => s.snapshot);

  const [showAllAdapters, setShowAllAdapters] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!network && !loadingNetwork) {
      loadNetwork(true);
    }
  }, []);

  const handleCopy = async (value: string, label: string, key: string) => {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      pushToast(`已复制${label}：${value}`, 'safe');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } else {
      pushToast('复制失败，请手动选中复制', 'caution');
    }
  };

  const handleOpenSettings = async (uri: string) => {
    try {
      await ipcInvoke('open_windows_settings', { uri });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const adapters = network?.adapters ?? [];
  const activePhysicalCount = adapters.filter((a) => a.isUp && !a.isVirtual).length;
  const visibleAdapters = showAllAdapters
    ? adapters
    : activePhysicalCount > 0
      ? adapters.filter((a) => a.isUp && !a.isVirtual)
      : adapters.filter((a) => a.isUp || a.ipv4Addresses.length > 0);
  const hiddenCount = Math.max(0, adapters.length - visibleAdapters.length);

  const proxy = netTelemetry?.proxy ?? network?.proxy;
  const proxyActive = Boolean(proxy?.enabled || proxy?.autoConfigUrl);

  const renderAdapterIcon = (adapter: NetworkAdapterInfo) => {
    if (adapter.adapterType === 'wifi') return <WifiOutlined />;
    if (adapter.adapterType === 'ethernet') return <ApiOutlined />;
    return <GlobalOutlined />;
  };

  const adapterTypeLabel = (t: string) => {
    if (t === 'wifi') return 'Wi-Fi';
    if (t === 'ethernet') return '有线网卡';
    if (t === 'tunnel') return '隧道 / VPN';
    if (t === 'virtual') return '虚拟网卡';
    return '网络适配器';
  };

  return (
    <div className="space-y-5">
      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Local Primary IPv4 */}
        <div className="rounded-2xl pc-card p-5 space-y-2.5">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>主局域网 IP (IPv4)</span>
            <Tag
              variant="outlined"
              className="m-0 rounded-full text-xs font-medium px-2 leading-[18px]"
              style={
                network?.primaryIpv4
                  ? {
                      color: 'var(--pc-safe)',
                      backgroundColor: 'var(--pc-safe-bg)',
                      borderColor: 'var(--pc-safe-border)',
                    }
                  : {
                      color: 'var(--pc-caution)',
                      backgroundColor: 'var(--pc-caution-bg)',
                      borderColor: 'var(--pc-caution-border)',
                    }
              }
            >
              {network?.primaryIpv4 ? '已连接' : '未获取'}
            </Tag>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[22px] font-bold tracking-tight font-mono tabular truncate">
              {network?.primaryIpv4 ?? (loadingNetwork ? '采集中...' : '—')}
            </span>
            {network?.primaryIpv4 && (
              <HoverTooltip content="复制局域网 IPv4" placement="top">
                <Button
                  size="small"
                  aria-label="复制局域网 IPv4"
                  icon={
                    copiedKey === 'primary-ip' ? (
                      <CheckOutlined style={{ color: 'var(--pc-safe)' }} />
                    ) : (
                      <CopyOutlined />
                    )
                  }
                  onClick={() => handleCopy(network.primaryIpv4!, '局域网 IP', 'primary-ip')}
                />
              </HoverTooltip>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs pc-text-muted tabular">
            <span className="truncate">
              {network?.primaryAdapterName
                ? `主网卡：${network.primaryAdapterName}`
                : '自动识别带默认网关的活动网卡'}
            </span>
            {netTelemetry && (
              <span className="inline-flex items-center gap-2 font-mono shrink-0">
                <span style={{ color: 'var(--pc-brand-text)' }}>
                  <ArrowDownOutlined className="text-[10px] mr-0.5" />
                  {formatSpeed(netTelemetry.rxBytesPerSec)}
                </span>
                <span style={{ color: 'var(--pc-chart-2)' }}>
                  <ArrowUpOutlined className="text-[10px] mr-0.5" />
                  {formatSpeed(netTelemetry.txBytesPerSec)}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Local Real-Time Speed (100% Offline Win32 GetIfTable2) */}
        <div className="rounded-2xl pc-card p-5 space-y-2.5">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>实时网卡吞吐</span>
            <Tag
              variant="outlined"
              className="m-0 rounded-full text-xs font-medium px-2 leading-[18px]"
              style={{
                color: 'var(--pc-info)',
                backgroundColor: 'var(--pc-info-bg)',
                borderColor: 'var(--pc-info-border)',
              }}
            >
              纯离线监测
            </Tag>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className="text-[20px] font-bold tracking-tight font-mono tabular truncate"
              style={{ color: 'var(--pc-brand-text)' }}
            >
              <ArrowDownOutlined className="text-xs mr-1" />
              {netTelemetry ? formatSpeed(netTelemetry.rxBytesPerSec) : '—'}
            </span>
            <span
              className="text-[14px] font-semibold font-mono tabular shrink-0"
              style={{ color: 'var(--pc-chart-2)' }}
            >
              <ArrowUpOutlined className="text-xs mr-0.5" />
              {netTelemetry ? formatSpeed(netTelemetry.txBytesPerSec) : '—'}
            </span>
          </div>
          <div className="text-xs pc-text-muted truncate tabular">
            {netTelemetry?.linkSpeedMbps
              ? `物理链路速率：${netTelemetry.linkSpeedMbps.toLocaleString()} Mbps · 零外部联网`
              : '纯本地网卡计数器，零外部联网请求'}
          </div>
        </div>

        {/* System Proxy Status */}
        <div className="rounded-2xl pc-card p-5 space-y-2.5">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span className="inline-flex items-center gap-1">
              系统代理状态
              <TermHelp content={GLOSSARY.systemProxy} />
            </span>
            <Tag
              variant="outlined"
              className="m-0 rounded-full text-xs font-medium px-2 leading-[18px]"
              style={
                proxyActive
                  ? {
                      color: 'var(--pc-caution)',
                      backgroundColor: 'var(--pc-caution-bg)',
                      borderColor: 'var(--pc-caution-border)',
                    }
                  : {
                      color: 'var(--pc-safe)',
                      backgroundColor: 'var(--pc-safe-bg)',
                      borderColor: 'var(--pc-safe-border)',
                    }
              }
            >
              {proxyActive ? '已开启' : '直连'}
            </Tag>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-semibold font-mono truncate">
              {proxy?.enabled && proxy.server
                ? proxy.server
                : proxy?.autoConfigUrl
                  ? 'PAC 自动脚本'
                  : '未配置全局代理'}
            </span>
            {proxy?.enabled && proxy.server && (
              <HoverTooltip content="复制代理地址" placement="top">
                <Button
                  size="small"
                  aria-label="复制代理地址"
                  icon={
                    copiedKey === 'proxy-srv' ? (
                      <CheckOutlined style={{ color: 'var(--pc-safe)' }} />
                    ) : (
                      <CopyOutlined />
                    )
                  }
                  onClick={() => handleCopy(proxy.server, '代理地址', 'proxy-srv')}
                />
              </HoverTooltip>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs pc-text-muted">
            <span className="truncate">
              {proxy?.autoConfigUrl ? proxy.autoConfigUrl : '只读监测（如需调整请用系统设置）'}
            </span>
            <Button
              type="link"
              size="small"
              icon={<ExportOutlined />}
              iconPlacement="end"
              onClick={() => handleOpenSettings('ms-settings:network-proxy')}
              className="px-0 h-auto shrink-0 font-medium text-xs"
            >
              前往代理设置
            </Button>
          </div>
        </div>
      </div>

      {/* Local Network Adapters */}
      <SectionCard
        title="本机网卡与 IP 详情"
        subtitle="点击任意 IP、网关、DNS 或 MAC 地址即可一键复制到剪贴板"
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-[13px] pc-text-sec cursor-pointer select-none">
              <span>
                显示虚拟/未连接网卡{hiddenCount > 0 && !showAllAdapters ? ` (+${hiddenCount})` : ''}
              </span>
              <AppleSwitch
                checked={showAllAdapters}
                onChange={setShowAllAdapters}
                label="显示虚拟与未连接网卡"
              />
            </label>
            <HoverTooltip content={GLOSSARY.dnsFlush} placement="bottom">
              <Button
                size="small"
                loading={flushingDns}
                icon={<SyncOutlined />}
                onClick={flushDns}
              >
                {flushingDns ? '刷新中...' : '刷新 DNS'}
              </Button>
            </HoverTooltip>
            <Button
              size="small"
              loading={loadingNetwork}
              icon={<ReloadOutlined />}
              onClick={() => loadNetwork()}
            >
              刷新
            </Button>
          </div>
        }
      >
        {visibleAdapters.length === 0 ? (
          loadingNetwork ? (
            <div className="py-8 flex flex-col items-center gap-2 text-[13px] pc-text-muted">
              <Spin />
              <span>正在采集本机网络适配器信息...</span>
            </div>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="未检测到符合条件的网络适配器"
            />
          )
        ) : (
          <div className="space-y-3">
            {visibleAdapters.map((adapter, idx) => {
              const cardKey = `${adapter.name}-${idx}`;
              const ipv4Text = adapter.ipv4Addresses
                .map((e) => `${e.address} / ${e.prefixLength} (${e.subnetMask})`)
                .join('、');
              const primaryV4 = adapter.ipv4Addresses[0]?.address ?? '';

              return (
                <div
                  key={cardKey}
                  className="rounded-xl p-4 pc-elevated border pc-divider space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 text-[15px]"
                        style={{
                          background: adapter.isUp
                            ? 'var(--pc-brand-soft-bg)'
                            : 'var(--pc-segment-track)',
                          color: adapter.isUp ? 'var(--pc-brand-text)' : 'var(--pc-text-muted)',
                        }}
                      >
                        {renderAdapterIcon(adapter)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[14px] truncate">{adapter.name}</span>
                          <Tag
                            variant="outlined"
                            className="m-0 rounded-full text-xs px-2 leading-[18px]"
                            style={{
                              color: 'var(--pc-brand-text)',
                              backgroundColor: 'var(--pc-brand-soft-bg)',
                              borderColor: 'var(--pc-brand-soft-border)',
                            }}
                          >
                            {adapterTypeLabel(adapter.adapterType)}
                          </Tag>
                          <Tag
                            variant="outlined"
                            className="m-0 rounded-full text-xs font-medium px-2 leading-[18px]"
                            style={
                              adapter.isUp
                                ? {
                                    color: 'var(--pc-safe)',
                                    backgroundColor: 'var(--pc-safe-bg)',
                                    borderColor: 'var(--pc-safe-border)',
                                  }
                                : {
                                    color: 'var(--pc-caution)',
                                    backgroundColor: 'var(--pc-caution-bg)',
                                    borderColor: 'var(--pc-caution-border)',
                                  }
                            }
                          >
                            {adapter.isUp ? '已连接' : '未连接'}
                          </Tag>
                        </div>
                        <div className="text-xs pc-text-muted truncate mt-0.5">
                          {adapter.description}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs pc-text-muted tabular">
                      <span>{adapter.dhcpEnabled ? 'DHCP 自动获取' : '静态配置'}</span>
                      {adapter.linkSpeedMbps !== null && (
                        <span>· {adapter.linkSpeedMbps.toLocaleString()} Mbps</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-[13px] pt-1 border-t pc-divider">
                    <CopyableField
                      label="IPv4 地址"
                      display={ipv4Text || '—'}
                      copyValue={primaryV4}
                      fieldKey={`${cardKey}-v4`}
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                    <CopyableField
                      label="默认网关"
                      display={adapter.gateways.join('、') || '—'}
                      copyValue={adapter.gateways[0] ?? ''}
                      fieldKey={`${cardKey}-gw`}
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                    <CopyableField
                      label="DNS 服务器"
                      display={adapter.dnsServers.join('、') || '—'}
                      copyValue={adapter.dnsServers.join(', ')}
                      fieldKey={`${cardKey}-dns`}
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                    <CopyableField
                      label="MAC 地址"
                      display={adapter.macAddress || '—'}
                      copyValue={adapter.macAddress}
                      fieldKey={`${cardKey}-mac`}
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                    {adapter.ipv6Addresses.length > 0 && (
                      <div className="md:col-span-2">
                        <CopyableField
                          label="IPv6 地址"
                          display={adapter.ipv6Addresses.slice(0, 2).join('、')}
                          copyValue={adapter.ipv6Addresses[0]}
                          fieldKey={`${cardKey}-v6`}
                          copiedKey={copiedKey}
                          onCopy={handleCopy}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function CopyableField({
  label,
  display,
  copyValue,
  fieldKey,
  copiedKey,
  onCopy,
}: {
  label: string;
  display: string;
  copyValue: string;
  fieldKey: string;
  copiedKey: string | null;
  onCopy: (val: string, label: string, key: string) => void;
}) {
  const isCopied = copiedKey === fieldKey;
  return (
    <div className="flex items-center justify-between gap-2 min-w-0 py-0.5">
      <span className="pc-text-muted shrink-0 w-[82px]">{label}</span>
      {copyValue ? (
        <button
          type="button"
          onClick={() => onCopy(copyValue, label, fieldKey)}
          title={`点击复制 ${copyValue}`}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left font-mono tabular hover:underline group"
        >
          <span className="truncate">{display}</span>
          {isCopied ? (
            <CheckOutlined className="shrink-0" style={{ color: 'var(--pc-safe)' }} />
          ) : (
            <CopyOutlined className="shrink-0 opacity-0 group-hover:opacity-75 transition-opacity" />
          )}
        </button>
      ) : (
        <span className="flex-1 min-w-0 font-mono pc-text-muted truncate">{display}</span>
      )}
    </div>
  );
}
