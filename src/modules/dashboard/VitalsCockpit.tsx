import { useMemo } from 'react';
import { Tag } from 'antd';
import {
  ApiOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DesktopOutlined,
  GlobalOutlined,
  HddOutlined,
  LineChartOutlined,
  RightOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import { ProgressBar } from '@/components/ui/Primitives';
import { Sparkline } from '@/components/ui/Sparkline';
import { HoverTooltip, TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { useStorageStore } from '@/modules/storage/useStorageStore';
import { useNetworkTelemetryStore } from '@/modules/dashboard/useNetworkTelemetryStore';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { copyTextToClipboard, formatBytes, formatSpeed } from '@/utils/format';

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: 'safe' | 'caution' | 'danger' | 'brand' | 'info';
}) {
  const styleMap = {
    safe: {
      color: 'var(--pc-safe)',
      backgroundColor: 'var(--pc-safe-bg)',
      borderColor: 'var(--pc-safe-border)',
    },
    caution: {
      color: 'var(--pc-caution)',
      backgroundColor: 'var(--pc-caution-bg)',
      borderColor: 'var(--pc-caution-border)',
    },
    danger: {
      color: 'var(--pc-danger)',
      backgroundColor: 'var(--pc-danger-bg)',
      borderColor: 'var(--pc-danger-border)',
    },
    brand: {
      color: 'var(--pc-brand-text)',
      backgroundColor: 'var(--pc-brand-soft-bg)',
      borderColor: 'var(--pc-brand-soft-border)',
    },
    info: {
      color: 'var(--pc-info)',
      backgroundColor: 'var(--pc-info-bg)',
      borderColor: 'var(--pc-info-border)',
    },
  };
  return (
    <Tag
      variant="outlined"
      className="m-0 rounded-full text-[11px] font-medium px-1.5 leading-[17px] shrink-0"
      style={styleMap[tone]}
    >
      {label}
    </Tag>
  );
}

function CpuVitalCard() {
  const snapshot = useMemoryStore((s) => s.snapshot);
  const cpuHistory = useMemoryStore((s) => s.cpuHistory);
  const backToMonitor = useMemoryStore((s) => s.backToMonitor);
  const setActiveModule = useAppStore((s) => s.setActiveModule);

  const cpu = snapshot?.cpu;
  const pct = cpu?.usagePercent ?? 0;
  const tone = pct >= 80 ? 'danger' : pct >= 50 ? 'caution' : 'safe';
  const label = pct >= 80 ? '繁忙' : pct >= 50 ? '偏高' : '平稳';
  const strokeColor =
    pct >= 80 ? 'var(--pc-danger)' : pct >= 50 ? 'var(--pc-caution)' : 'var(--pc-chart-1)';

  const openMonitor = () => {
    backToMonitor();
    setActiveModule('memory');
  };

  return (
    <article className="pc-card pc-vital-card">
      <header className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 text-[13px]"
            style={{ background: 'var(--pc-brand-soft-bg)', color: 'var(--pc-brand-text)' }}
          >
            <DesktopOutlined />
          </span>
          <h2 className="text-[13px] font-semibold m-0 truncate">CPU</h2>
          <StatusPill label={label} tone={tone} />
        </div>
        <HoverTooltip content="前往进程与 CPU 管控">
          <button
            type="button"
            onClick={openMonitor}
            aria-label="前往进程管控"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] hover:bg-[var(--pc-bg-hover)] transition shrink-0"
          >
            <RightOutlined className="text-[11px]" />
          </button>
        </HoverTooltip>
      </header>

      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <span className="text-[24px] leading-tight font-bold font-mono tabular tracking-tight">
          {cpu ? `${pct.toFixed(1)}%` : '—'}
        </span>
        <span className="text-xs pc-text-muted tabular truncate">
          {cpu ? `${cpu.physicalCores}核 ${cpu.logicalProcessors}线程` : '采集中'}
        </span>
      </div>

      <div className="flex flex-col justify-end min-w-0">
        <Sparkline
          series={[
            {
              values: cpuHistory.length > 0 ? cpuHistory : [0, 0],
              color: strokeColor,
              fill: true,
            },
          ]}
          maxValue={100}
          height={48}
          ariaLabel="CPU 60 秒实时负载趋势"
        />
      </div>

      <footer className="pt-2 border-t pc-divider flex items-center justify-between gap-2 text-[11px] pc-text-muted min-w-0">
        <span className="truncate" title={cpu?.cpuName}>
          {cpu?.cpuName ?? '正在读取处理器…'}
        </span>
        <span className="shrink-0 tabular">
          {snapshot ? `${snapshot.apps.length} 应用` : '—'}
        </span>
      </footer>
    </article>
  );
}

function MemoryVitalCard() {
  const snapshot = useMemoryStore((s) => s.snapshot);
  const history = useMemoryStore((s) => s.history);
  const backToMonitor = useMemoryStore((s) => s.backToMonitor);
  const setActiveModule = useAppStore((s) => s.setActiveModule);

  const sys = snapshot?.system;
  const pct = sys?.usagePercent ?? 0;
  const tone = pct >= 85 ? 'danger' : pct >= 70 ? 'caution' : 'safe';
  const label = pct >= 85 ? '偏紧' : pct >= 70 ? '偏高' : '充裕';
  const strokeColor =
    pct >= 85 ? 'var(--pc-danger)' : pct >= 70 ? 'var(--pc-caution)' : 'var(--pc-chart-2)';

  const memSeries = useMemo(
    () => (history.length > 0 ? history.map((h) => h.usagePercent) : [0, 0]),
    [history]
  );

  const openMonitor = () => {
    backToMonitor();
    setActiveModule('memory');
  };

  return (
    <article className="pc-card pc-vital-card">
      <header className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 text-[13px]"
            style={{ background: 'var(--pc-safe-bg)', color: 'var(--pc-safe)' }}
          >
            <LineChartOutlined />
          </span>
          <h2 className="text-[13px] font-semibold m-0 truncate">内存</h2>
          <StatusPill label={label} tone={tone} />
        </div>
        <HoverTooltip content="前往实时内存监控">
          <button
            type="button"
            onClick={openMonitor}
            aria-label="前往实时内存监控"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] hover:bg-[var(--pc-bg-hover)] transition shrink-0"
          >
            <RightOutlined className="text-[11px]" />
          </button>
        </HoverTooltip>
      </header>

      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <span className="text-[24px] leading-tight font-bold font-mono tabular tracking-tight">
          {sys ? `${pct.toFixed(1)}%` : '—'}
        </span>
        <span className="text-xs pc-text-muted font-mono tabular truncate">
          {sys ? `${formatBytes(sys.usedPhysical, 1)} / ${formatBytes(sys.totalPhysical, 0)}` : '采集中'}
        </span>
      </div>

      <div className="flex flex-col justify-end min-w-0">
        <Sparkline
          series={[
            {
              values: memSeries,
              color: strokeColor,
              fill: true,
            },
          ]}
          maxValue={100}
          height={48}
          ariaLabel="物理内存 60 秒实时占用趋势"
        />
      </div>

      <footer className="pt-2 border-t pc-divider flex items-center justify-between gap-2 text-[11px] pc-text-muted min-w-0">
        <span className="truncate tabular">
          可用 <strong className="font-mono pc-text-sec font-medium">{sys ? formatBytes(sys.availablePhysical, 1) : '—'}</strong>
        </span>
        <span className="inline-flex items-center shrink-0 tabular">
          <span>已提交 {sys ? formatBytes(sys.commitTotal, 1) : '—'}</span>
          <TermHelp content={GLOSSARY.commitMemory} label="已提交内存" />
        </span>
      </footer>
    </article>
  );
}

function NetworkVitalCard() {
  const snapshot = useNetworkTelemetryStore((s) => s.snapshot);
  const history = useNetworkTelemetryStore((s) => s.history);
  const network = useToolboxStore((s) => s.network);
  const openTool = useToolboxStore((s) => s.openTool);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const hasSnapshot = snapshot !== null;
  const connected = snapshot?.connected ?? false;
  const proxy = snapshot?.proxy;
  const proxyActive = Boolean(proxy?.enabled || proxy?.autoConfigUrl);
  const rxValues = useMemo(() => history.map((h) => h.rxBytesPerSec), [history]);
  const txValues = useMemo(() => history.map((h) => h.txBytesPerSec), [history]);
  const maxRate = useMemo(
    () => Math.max(16 * 1024, ...rxValues, ...txValues),
    [rxValues, txValues]
  );

  const renderIcon = () => {
    if (snapshot?.primaryAdapterType === 'wifi') return <WifiOutlined />;
    if (snapshot?.primaryAdapterType === 'ethernet') return <ApiOutlined />;
    return <GlobalOutlined />;
  };

  const openNetwork = () => {
    openTool('network');
    setActiveModule('toolbox');
  };

  const handleCopyIp = async () => {
    if (!network?.primaryIpv4) return;
    const ok = await copyTextToClipboard(network.primaryIpv4);
    if (ok) {
      pushToast(`已复制本机 IP：${network.primaryIpv4}`, 'safe');
    }
  };

  return (
    <article className="pc-card pc-vital-card">
      <header className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 text-[13px]"
            style={{
              background: connected ? 'var(--pc-info-bg)' : 'var(--pc-segment-track)',
              color: connected ? 'var(--pc-info)' : 'var(--pc-text-muted)',
            }}
          >
            {renderIcon()}
          </span>
          <h2 className="text-[13px] font-semibold m-0 truncate">网络</h2>
          <StatusPill
            label={!hasSnapshot ? '检测中' : connected ? '已连接' : '离线'}
            tone={!hasSnapshot ? 'info' : connected ? 'safe' : 'caution'}
          />
        </div>
        <HoverTooltip content="查看本机 IP、网卡与代理详情">
          <button
            type="button"
            onClick={openNetwork}
            aria-label="前往网络详情"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] hover:bg-[var(--pc-bg-hover)] transition shrink-0"
          >
            <RightOutlined className="text-[11px]" />
          </button>
        </HoverTooltip>
      </header>

      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <div className="inline-flex items-baseline gap-1 min-w-0">
          <ArrowDownOutlined className="text-[11px] shrink-0" style={{ color: 'var(--pc-chart-1)' }} />
          <span
            className="text-[17px] leading-tight font-bold font-mono tabular truncate"
            style={{ color: 'var(--pc-brand-text)' }}
          >
            {snapshot ? formatSpeed(snapshot.rxBytesPerSec) : '—'}
          </span>
        </div>
        <div className="inline-flex items-baseline gap-1 min-w-0">
          <ArrowUpOutlined className="text-[11px] shrink-0" style={{ color: 'var(--pc-chart-2)' }} />
          <span
            className="text-[13px] leading-tight font-semibold font-mono tabular truncate"
            style={{ color: 'var(--pc-chart-2)' }}
          >
            {snapshot ? formatSpeed(snapshot.txBytesPerSec) : '—'}
          </span>
        </div>
      </div>

      <div className="flex flex-col justify-end min-w-0">
        <Sparkline
          series={[
            {
              values: rxValues.length > 0 ? rxValues : [0, 0],
              color: 'var(--pc-chart-1)',
              fill: true,
            },
            {
              values: txValues.length > 0 ? txValues : [0, 0],
              color: 'var(--pc-chart-2)',
              fill: false,
            },
          ]}
          maxValue={maxRate}
          height={48}
          ariaLabel="近 60 秒网络下载与上传速率趋势"
        />
      </div>

      <footer className="pt-2 border-t pc-divider flex items-center justify-between gap-2 text-[11px] pc-text-muted min-w-0">
        {network?.primaryIpv4 ? (
          <HoverTooltip content="点击复制本机 IPv4">
            <button
              type="button"
              onClick={handleCopyIp}
              className="inline-flex items-center gap-1 font-mono tabular truncate hover:text-[var(--pc-brand-text)] transition"
            >
              <span className="truncate">{network.primaryIpv4}</span>
              <CopyOutlined className="text-[10px] shrink-0 opacity-70" />
            </button>
          </HoverTooltip>
        ) : (
          <span className="truncate tabular">
            {snapshot?.linkSpeedMbps ? `${snapshot.linkSpeedMbps.toLocaleString()} Mbps` : '本地监测'}
          </span>
        )}
        <span
          className="shrink-0 font-medium"
          style={{ color: proxyActive ? 'var(--pc-caution)' : 'var(--pc-safe)' }}
        >
          {proxyActive ? '代理开' : '直连'}
        </span>
      </footer>
    </article>
  );
}

function StorageVitalCard() {
  const drives = useDiskStore((s) => s.drives);
  const cleanableBytes = useAppStore((s) => s.cleanableBytes);
  const openSubView = useStorageStore((s) => s.openSubView);
  const setActiveModule = useAppStore((s) => s.setActiveModule);

  const totalBytes = drives.reduce((s, d) => s + d.totalBytes, 0);
  const usedBytes = drives.reduce((s, d) => s + d.usedBytes, 0);
  const availableBytes = drives.reduce((s, d) => s + d.availableBytes, 0);
  const overallPct = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  const tightest = useMemo(
    () => [...drives].sort((a, b) => b.usagePercent - a.usagePercent)[0],
    [drives]
  );

  const hasDrives = drives.length > 0;
  const tightPct = tightest?.usagePercent ?? overallPct;
  const tone = !hasDrives ? 'info' : tightPct >= 85 ? 'danger' : tightPct >= 70 ? 'caution' : 'safe';
  const label = !hasDrives ? '读取中' : tightPct >= 85 ? '紧张' : tightPct >= 70 ? '注意' : '健康';

  const openStorage = () => {
    openSubView('hub');
    setActiveModule('storage');
  };

  return (
    <article className="pc-card pc-vital-card">
      <header className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 text-[13px]"
            style={{ background: 'var(--pc-caution-bg)', color: 'var(--pc-caution)' }}
          >
            <HddOutlined />
          </span>
          <h2 className="text-[13px] font-semibold m-0 truncate">存储</h2>
          <StatusPill label={label} tone={tone} />
        </div>
        <HoverTooltip content="前往存储管理与清理中心">
          <button
            type="button"
            onClick={openStorage}
            aria-label="前往存储管理"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-brand-text)] hover:bg-[var(--pc-bg-hover)] transition shrink-0"
          >
            <RightOutlined className="text-[11px]" />
          </button>
        </HoverTooltip>
      </header>

      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <span className="text-[24px] leading-tight font-bold font-mono tabular tracking-tight">
          {drives.length > 0 ? `${overallPct.toFixed(1)}%` : '—'}
        </span>
        <span className="text-xs pc-text-muted font-mono tabular truncate">
          {drives.length > 0 ? `共剩 ${formatBytes(availableBytes, 1)}` : '读取中'}
        </span>
      </div>

      <div className="flex flex-col justify-end gap-1.5 min-w-0">
        <div className="flex items-center justify-between text-[11px] pc-text-muted tabular">
          <span className="truncate">
            最紧 {tightest ? tightest.mountPoint.replace('\\', '') : '—'}
          </span>
          <span
            className="font-mono font-semibold shrink-0"
            style={{
              color:
                tightPct >= 85
                  ? 'var(--pc-danger)'
                  : tightPct >= 70
                    ? 'var(--pc-caution)'
                    : 'var(--pc-text-secondary)',
            }}
          >
            {tightest ? `${tightest.usagePercent.toFixed(1)}%` : '—'}
          </span>
        </div>
        <ProgressBar percent={tightPct} heightClass="h-2" />
        <div className="text-[11px] pc-text-muted tabular truncate">
          总计 {drives.length > 0 ? formatBytes(totalBytes, 0) : '—'} · 已用{' '}
          {drives.length > 0 ? formatBytes(usedBytes, 1) : '—'}
        </div>
      </div>

      <footer className="pt-2 border-t pc-divider flex items-center justify-between gap-2 text-[11px] pc-text-muted min-w-0">
        <span className="truncate tabular">{drives.length} 个已挂载分区</span>
        <span
          className="shrink-0 font-mono font-medium tabular"
          style={{ color: cleanableBytes > 0 ? 'var(--pc-safe)' : 'var(--pc-text-muted)' }}
        >
          {cleanableBytes > 0 ? `可清 ${formatBytes(cleanableBytes, 0)}` : '缓存平稳'}
        </span>
      </footer>
    </article>
  );
}

export function VitalsCockpit() {
  return (
    <section aria-label="核心实时指标" className="pc-vitals-grid">
      <CpuVitalCard />
      <MemoryVitalCard />
      <NetworkVitalCard />
      <StorageVitalCard />
    </section>
  );
}
