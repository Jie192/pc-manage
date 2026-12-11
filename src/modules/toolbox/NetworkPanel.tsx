import { useEffect, useState } from 'react';
import {
  Cable,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Network,
  RefreshCw,
  RotateCw,
  Wifi,
} from 'lucide-react';
import { AppleSwitch, SectionCard } from '@/components/ui/Primitives';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard } from '@/utils/format';
import type { NetworkAdapterInfo } from '@/types';

export function NetworkPanel() {
  const {
    network,
    loadingNetwork,
    publicIp,
    loadingPublicIp,
    flushingDns,
    loadNetwork,
    queryPublicIp,
    flushDns,
  } = useToolboxStore();

  const pushToast = useAppStore((s) => s.pushToast);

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

  const proxy = network?.proxy;
  const proxyActive = Boolean(proxy?.enabled || proxy?.autoConfigUrl);

  const renderAdapterIcon = (adapter: NetworkAdapterInfo) => {
    if (adapter.adapterType === 'wifi') return <Wifi className="w-4 h-4 shrink-0" />;
    if (adapter.adapterType === 'ethernet') return <Cable className="w-4 h-4 shrink-0" />;
    return <Network className="w-4 h-4 shrink-0" />;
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
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                network?.primaryIpv4 ? 'pc-badge-safe' : 'pc-badge-caution'
              }`}
            >
              {network?.primaryIpv4 ? '已连接' : '未获取'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[22px] font-bold tracking-tight font-mono tabular truncate">
              {network?.primaryIpv4 ?? (loadingNetwork ? '采集中...' : '—')}
            </span>
            {network?.primaryIpv4 && (
              <HoverTooltip content="复制局域网 IPv4" placement="top">
                <button
                  type="button"
                  aria-label="复制局域网 IPv4"
                  onClick={() => handleCopy(network.primaryIpv4!, '局域网 IP', 'primary-ip')}
                  className="pc-btn-ghost p-1.5 rounded-lg shrink-0"
                >
                  {copiedKey === 'primary-ip' ? (
                    <Check className="w-4 h-4" style={{ color: 'var(--pc-safe)' }} />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </HoverTooltip>
            )}
          </div>
          <div className="text-xs pc-text-muted truncate">
            {network?.primaryAdapterName
              ? `主网卡：${network.primaryAdapterName}`
              : '自动识别带默认网关的活动网卡'}
          </div>
        </div>

        {/* On-demand Public IP */}
        <div className="rounded-2xl pc-card p-5 space-y-2.5">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span>公网出口 IP</span>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium pc-badge-info">
              按需查询
            </span>
          </div>
          {publicIp ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[22px] font-bold tracking-tight font-mono tabular truncate">
                  {publicIp.ip}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <HoverTooltip content="复制公网 IP" placement="top">
                    <button
                      type="button"
                      aria-label="复制公网 IP"
                      onClick={() => handleCopy(publicIp.ip, '公网 IP', 'public-ip')}
                      className="pc-btn-ghost p-1.5 rounded-lg"
                    >
                      {copiedKey === 'public-ip' ? (
                        <Check className="w-4 h-4" style={{ color: 'var(--pc-safe)' }} />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </HoverTooltip>
                  <HoverTooltip content="重新查询公网 IP" placement="top">
                    <button
                      type="button"
                      aria-label="重新查询公网 IP"
                      disabled={loadingPublicIp}
                      onClick={queryPublicIp}
                      className="pc-btn-ghost p-1.5 rounded-lg"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingPublicIp ? 'animate-spin' : ''}`} />
                    </button>
                  </HoverTooltip>
                </div>
              </div>
              <div className="text-xs pc-text-muted truncate">
                {[publicIp.location, publicIp.isp].filter(Boolean).join(' · ') ||
                  `来源：${publicIp.source}`}
              </div>
            </>
          ) : (
            <>
              <div className="pt-0.5">
                <button
                  type="button"
                  disabled={loadingPublicIp}
                  onClick={queryPublicIp}
                  className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-primary inline-flex items-center gap-1.5"
                >
                  <Globe className={`w-4 h-4 ${loadingPublicIp ? 'animate-spin' : ''}`} />
                  {loadingPublicIp ? '查询中...' : '点击查询公网 IP'}
                </button>
              </div>
              <div className="text-xs pc-text-muted">隐私保护：默认不主动联网请求</div>
            </>
          )}
        </div>

        {/* System Proxy Status */}
        <div className="rounded-2xl pc-card p-5 space-y-2.5">
          <div className="flex items-center justify-between text-[13px] pc-text-sec">
            <span className="inline-flex items-center gap-1">
              系统代理状态
              <TermHelp content={GLOSSARY.systemProxy} />
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                proxyActive ? 'pc-badge-caution' : 'pc-badge-safe'
              }`}
            >
              {proxyActive ? '已开启' : '直连'}
            </span>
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
                <button
                  type="button"
                  aria-label="复制代理地址"
                  onClick={() => handleCopy(proxy.server, '代理地址', 'proxy-srv')}
                  className="pc-btn-ghost p-1.5 rounded-lg shrink-0"
                >
                  {copiedKey === 'proxy-srv' ? (
                    <Check className="w-4 h-4" style={{ color: 'var(--pc-safe)' }} />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </HoverTooltip>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs pc-text-muted">
            <span className="truncate">
              {proxy?.autoConfigUrl ? proxy.autoConfigUrl : '读取 Windows Internet Settings'}
            </span>
            <button
              type="button"
              onClick={() => handleOpenSettings('ms-settings:network-proxy')}
              className="pc-link hover:underline shrink-0 inline-flex items-center gap-0.5 font-medium"
            >
              设置
              <ExternalLink className="w-3 h-3" />
            </button>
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
              <button
                type="button"
                disabled={flushingDns}
                onClick={flushDns}
                className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
              >
                <RotateCw className={`w-3.5 h-3.5 ${flushingDns ? 'animate-spin' : ''}`} />
                {flushingDns ? '刷新中...' : '刷新 DNS'}
              </button>
            </HoverTooltip>
            <button
              type="button"
              disabled={loadingNetwork}
              onClick={() => loadNetwork()}
              className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingNetwork ? 'animate-spin' : ''}`} />
              刷新
            </button>
          </div>
        }
      >
        {visibleAdapters.length === 0 ? (
          <div className="py-8 text-center text-[13px] pc-text-muted">
            {loadingNetwork ? '正在采集本机网络适配器信息...' : '未检测到符合条件的网络适配器'}
          </div>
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
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0"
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
                          <span className="px-2 py-0.5 rounded-full text-xs pc-badge-brand">
                            {adapterTypeLabel(adapter.adapterType)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              adapter.isUp ? 'pc-badge-safe' : 'pc-badge-caution'
                            }`}
                          >
                            {adapter.isUp ? '已连接' : '未连接'}
                          </span>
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
            <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--pc-safe)' }} />
          ) : (
            <Copy className="w-3.5 h-3.5 shrink-0 opacity-0 group-hover:opacity-75 transition-opacity" />
          )}
        </button>
      ) : (
        <span className="flex-1 min-w-0 font-mono pc-text-muted truncate">{display}</span>
      )}
    </div>
  );
}
