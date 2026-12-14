import { Button, Spin, Tag } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  FireOutlined,
  HddOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { ProgressBar } from '@/components/ui/Primitives';
import { HoverTooltip } from '@/components/ui/InfoTooltip';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useStorageStore } from '@/modules/storage/useStorageStore';
import { formatIpcError } from '@/services/ipc';
import { formatBytes } from '@/utils/format';

export function StorageDrivesPanel() {
  const drives = useDiskStore((s) => s.drives);
  const loadingDrives = useDiskStore((s) => s.loadingDrives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);
  const setSelectedDrive = useDiskStore((s) => s.setSelectedDrive);
  const startScan = useDiskStore((s) => s.startScan);
  const openStorageSubView = useStorageStore((s) => s.openSubView);

  const cleanableBytes = useAppStore((s) => s.cleanableBytes);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const pushToast = useAppStore((s) => s.pushToast);

  const totalAvailable = drives.reduce((sum, d) => sum + d.availableBytes, 0);

  const handleRefreshDrives = () => {
    if (loadingDrives) return;
    fetchDrives().catch((err) => pushToast(formatIpcError(err), 'danger'));
  };

  const handleInspectDrive = (mountPoint: string) => {
    setSelectedDrive(mountPoint);
    openStorageSubView('disk');
    setActiveModule('storage');
    startScan(mountPoint).catch((err) => pushToast(formatIpcError(err), 'danger'));
  };

  const openStorage = (view: 'hub' | 'smart-clean' | 'deep-clean' | 'dedup') => {
    openStorageSubView(view);
    setActiveModule('storage');
  };

  return (
    <article className="rounded-2xl pc-card p-4 flex flex-col justify-between gap-3 min-w-0">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <HddOutlined style={{ color: 'var(--pc-info)' }} />
          <h2 className="pc-section-title m-0 truncate">磁盘分区</h2>
          {drives.length > 0 && (
            <span className="text-xs pc-text-muted tabular shrink-0">
              共剩 {formatBytes(totalAvailable, 1)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <HoverTooltip content="刷新磁盘分区空间">
            <Button
              size="small"
              type="text"
              loading={loadingDrives}
              icon={<ReloadOutlined />}
              aria-label="刷新磁盘分区"
              onClick={handleRefreshDrives}
            />
          </HoverTooltip>
          <Button
            type="link"
            size="small"
            onClick={() => openStorage('hub')}
            icon={<RightOutlined />}
            iconPlacement="end"
            className="px-1 font-medium"
          >
            存储中心
          </Button>
        </div>
      </header>

      {/* Mounted Drives List */}
      <div className="flex-1 flex flex-col gap-2 min-w-0">
        {drives.length > 0 ? (
          drives.map((d) => {
            const pctColor =
              d.usagePercent >= 85
                ? 'var(--pc-danger)'
                : d.usagePercent >= 70
                  ? 'var(--pc-caution)'
                  : 'var(--pc-brand-text)';
            return (
              <button
                key={d.mountPoint}
                type="button"
                onClick={() => handleInspectDrive(d.mountPoint)}
                className="group w-full text-left rounded-xl pc-elevated px-3 py-2.5 space-y-1.5 hover:border-[var(--pc-brand-soft-border)] transition"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag
                      variant="outlined"
                      className="m-0 rounded-md font-mono text-xs font-semibold px-1.5 leading-[18px] shrink-0"
                      style={{
                        color: 'var(--pc-brand-text)',
                        backgroundColor: 'var(--pc-brand-soft-bg)',
                        borderColor: 'var(--pc-brand-soft-border)',
                      }}
                    >
                      {d.mountPoint.replace('\\', '')}
                    </Tag>
                    <span className="text-[13px] font-medium truncate">{d.label}</span>
                    <span className="text-[11px] pc-text-muted shrink-0">{d.fsType}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="text-xs font-mono font-semibold tabular"
                      style={{ color: pctColor }}
                    >
                      {d.usagePercent.toFixed(1)}%
                    </span>
                    <RightOutlined className="text-[10px] pc-text-muted opacity-50 group-hover:opacity-100 group-hover:text-[var(--pc-brand-text)] transition" />
                  </div>
                </div>

                <ProgressBar percent={d.usagePercent} heightClass="h-1.5" />

                <div className="flex items-center justify-between gap-2 text-[11px] pc-text-muted tabular">
                  <span className="truncate">
                    已用 {formatBytes(d.usedBytes, 1)} / {formatBytes(d.totalBytes, 0)}
                  </span>
                  <span className="font-mono font-medium pc-text-sec shrink-0">
                    剩余 {formatBytes(d.availableBytes, 1)}
                  </span>
                </div>
              </button>
            );
          })
        ) : (
          <div className="flex-1 py-6 flex flex-col items-center justify-center gap-2 text-xs pc-text-muted">
            <Spin size="small" />
            <span>正在枚举本机分区…</span>
          </div>
        )}
      </div>

      {/* Integrated Cleanable Cache & Storage Quick Actions Footer */}
      <footer className="rounded-xl pc-elevated p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium truncate">安全可清理缓存</span>
            <span className="text-[11px] pc-text-muted shrink-0">· 回收站保护</span>
          </div>
          <span
            className="font-mono font-semibold tabular shrink-0"
            style={{ color: cleanableBytes > 0 ? 'var(--pc-safe)' : 'var(--pc-text-sec)' }}
          >
            {cleanableBytes > 0 ? formatBytes(cleanableBytes) : '待检测'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <Button
            size="small"
            icon={<ClearOutlined />}
            onClick={() => openStorage('smart-clean')}
            className="w-full"
          >
            智能清理
          </Button>
          <Button
            size="small"
            icon={<FireOutlined />}
            onClick={() => openStorage('deep-clean')}
            className="w-full"
          >
            深度清理
          </Button>
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={() => openStorage('dedup')}
            className="w-full"
          >
            查重
          </Button>
        </div>
      </footer>
    </article>
  );
}
