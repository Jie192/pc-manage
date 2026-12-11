import { useEffect, useState } from 'react';
import { Check, ClipboardCopy, Cpu, ExternalLink, Monitor, RefreshCw } from 'lucide-react';
import { SectionCard } from '@/components/ui/Primitives';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import {
  copyTextToClipboard,
  formatBytes,
  formatDuration,
  formatIsoTime,
} from '@/utils/format';

export function SystemInfoPanel() {
  const { sysSummary, loadingSys, network, loadSysSummary, loadNetwork } = useToolboxStore();
  const pushToast = useAppStore((s) => s.pushToast);

  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!sysSummary && !loadingSys) {
      loadSysSummary(true);
    }
    if (!network) {
      loadNetwork(true);
    }
  }, []);

  const handleCopyField = async (label: string, value: string, key: string) => {
    if (!value || value === '—') return;
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(key);
      pushToast(`已复制${label}`, 'safe');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 1500);
    }
  };

  const handleCopyReport = async () => {
    if (!sysSummary) return;
    const lines = [
      '=== PC Manage 系统配置摘要 ===',
      `操作系统：${sysSummary.osName} ${sysSummary.displayVersion} (Build ${sysSummary.buildNumber}, ${sysSummary.architecture})`,
      `计算机名 / 用户：${sysSummary.hostname} / ${sysSummary.username}`,
      `处理器：${sysSummary.cpuName} (${sysSummary.physicalCores} 核 ${sysSummary.logicalProcessors} 线程${sysSummary.cpuBaseMhz > 0 ? ` @ ${(sysSummary.cpuBaseMhz / 1000).toFixed(2)} GHz` : ''})`,
      `物理内存：${formatBytes(sysSummary.totalMemoryBytes, 2)}（当前可用 ${formatBytes(sysSummary.availableMemoryBytes, 2)}）`,
      `显卡：${sysSummary.gpus.length > 0 ? sysSummary.gpus.join(' / ') : '—'}`,
      `主板 / 型号：${[sysSummary.motherboard, sysSummary.systemModel].filter(Boolean).join(' · ') || '—'}`,
      `局域网主 IP：${network?.primaryIpv4 ?? '—'}`,
      `已持续运行：${formatDuration(sysSummary.uptimeSeconds)}（开机于 ${formatIsoTime(sysSummary.bootTimeIso)}）`,
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedReport(true);
      pushToast('已复制完整系统配置报告到剪贴板', 'safe');
      window.setTimeout(() => setCopiedReport(false), 1800);
    } else {
      pushToast('复制失败，请重试', 'caution');
    }
  };

  const handleOpenAbout = async () => {
    try {
      await ipcInvoke('open_windows_settings', { uri: 'ms-settings:about' });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const osItems = sysSummary
    ? [
        {
          key: 'os',
          label: '操作系统',
          value: [sysSummary.osName, sysSummary.displayVersion].filter(Boolean).join(' '),
        },
        { key: 'build', label: '内部版本号 (Build)', value: sysSummary.buildNumber, mono: true },
        { key: 'arch', label: '系统架构', value: sysSummary.architecture, mono: true },
        { key: 'host', label: '计算机名', value: sysSummary.hostname, mono: true },
        { key: 'user', label: '当前登录用户', value: sysSummary.username, mono: true },
        {
          key: 'uptime',
          label: '本次持续运行时长',
          value: `${formatDuration(sysSummary.uptimeSeconds)}（开机于 ${formatIsoTime(sysSummary.bootTimeIso)}）`,
        },
      ]
    : [];

  const hwItems = sysSummary
    ? [
        { key: 'cpu', label: '处理器 (CPU)', value: sysSummary.cpuName },
        {
          key: 'cores',
          label: '核心与主频',
          value: `${sysSummary.physicalCores} 物理核心 / ${sysSummary.logicalProcessors} 逻辑处理器${
            sysSummary.cpuBaseMhz > 0
              ? ` · 基准 ${(sysSummary.cpuBaseMhz / 1000).toFixed(2)} GHz`
              : ''
          }`,
          mono: true,
        },
        {
          key: 'ram',
          label: '物理内存',
          value: `${formatBytes(sysSummary.totalMemoryBytes, 2)}（当前可用 ${formatBytes(sysSummary.availableMemoryBytes, 2)}）`,
          mono: true,
        },
        {
          key: 'gpu',
          label: '显示适配器 (GPU)',
          value: sysSummary.gpus.length > 0 ? sysSummary.gpus.join('；') : '—',
        },
        {
          key: 'board',
          label: '主板信息',
          value: sysSummary.motherboard || '—',
        },
        {
          key: 'model',
          label: '整机型号 / BIOS',
          value:
            [
              [sysSummary.systemManufacturer, sysSummary.systemModel].filter(Boolean).join(' '),
              sysSummary.biosVersion ? `BIOS ${sysSummary.biosVersion}` : '',
            ]
              .filter(Boolean)
              .join(' · ') || '—',
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl pc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13px] pc-text-sec">
          原生读取本机 Windows 版本、硬件规格与开机运行时长，点击任意字段可快速复制。
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingSys}
            onClick={() => loadSysSummary()}
            className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSys ? 'animate-spin' : ''}`} />
            刷新
          </button>
          <button
            type="button"
            onClick={handleOpenAbout}
            className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Windows 关于
          </button>
          <button
            type="button"
            disabled={!sysSummary}
            onClick={handleCopyReport}
            className="px-3.5 py-1.5 rounded-lg text-[13px] pc-btn-primary inline-flex items-center gap-1.5"
          >
            {copiedReport ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
            {copiedReport ? '已复制报告' : '一键复制配置报告'}
          </button>
        </div>
      </div>

      {!sysSummary ? (
        <div className="rounded-2xl pc-card p-10 text-center text-[13px] pc-text-muted">
          {loadingSys ? '正在读取本机系统与硬件摘要...' : '暂无数据，请点击刷新重试'}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionCard
            title="操作系统与运行状态"
            action={<Monitor className="w-4 h-4 pc-text-muted" />}
          >
            <div className="divide-y pc-divider text-[13px]">
              {osItems.map((item) => (
                <div
                  key={item.key}
                  className="py-2.5 flex items-start justify-between gap-4 first:pt-0 last:pb-0"
                >
                  <span className="pc-text-muted shrink-0">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyField(item.label, item.value, item.key)}
                    title="点击复制"
                    className={`text-right hover:underline break-all ${
                      item.mono ? 'font-mono tabular' : ''
                    }`}
                  >
                    {item.value}
                    {copiedField === item.key && (
                      <Check
                        className="w-3.5 h-3.5 inline-block ml-1.5 -mt-0.5"
                        style={{ color: 'var(--pc-safe)' }}
                      />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard
            title="硬件配置概览"
            action={<Cpu className="w-4 h-4 pc-text-muted" />}
          >
            <div className="divide-y pc-divider text-[13px]">
              {hwItems.map((item) => (
                <div
                  key={item.key}
                  className="py-2.5 flex items-start justify-between gap-4 first:pt-0 last:pb-0"
                >
                  <span className="pc-text-muted shrink-0">{item.label}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyField(item.label, item.value, item.key)}
                    title="点击复制"
                    className={`text-right hover:underline break-all ${
                      item.mono ? 'font-mono tabular' : ''
                    }`}
                  >
                    {item.value}
                    {copiedField === item.key && (
                      <Check
                        className="w-3.5 h-3.5 inline-block ml-1.5 -mt-0.5"
                        style={{ color: 'var(--pc-safe)' }}
                      />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
