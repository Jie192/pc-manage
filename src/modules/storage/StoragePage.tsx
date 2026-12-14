import { useEffect } from 'react';
import { ClearOutlined, CopyOutlined, HddOutlined } from '@ant-design/icons';
import { PageLayout } from '@/components/Layout/PageLayout';
import { SegmentedTabs } from '@/components/ui/Primitives';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { DiskExplorerPage } from '@/modules/disk/DiskExplorerPage';
import { CleanerPage } from '@/modules/cleaner/CleanerPage';
import { useStorageStore, type StorageTab } from '@/modules/storage/useStorageStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatBytes } from '@/utils/format';

export function StoragePage() {
  const activeTab = useStorageStore((s) => s.activeTab);
  const setActiveTab = useStorageStore((s) => s.setActiveTab);

  const drives = useDiskStore((s) => s.drives);
  const fetchDrives = useDiskStore((s) => s.fetchDrives);
  const deepStatus = useCleanerStore((s) => s.deepStatus);
  const loadDeepStatus = useCleanerStore((s) => s.loadDeepStatus);
  const cleanableBytes = useAppStore((s) => s.cleanableBytes);

  useEffect(() => {
    if (drives.length === 0) fetchDrives();
    if (!deepStatus) loadDeepStatus();
  }, []);

  const totalBytes = drives.reduce((sum, d) => sum + d.totalBytes, 0);
  const totalAvailableBytes = drives.reduce((sum, d) => sum + d.availableBytes, 0);

  return (
    <PageLayout
      header={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="pc-page-title m-0">存储管理</h1>
            <p className="text-[13px] pc-text-sec mt-0.5 mb-0 flex items-center flex-wrap gap-x-1 tabular">
              <span>
                {drives.length > 0
                  ? `${drives.length} 个分区 · 共剩 ${formatBytes(totalAvailableBytes)} / ${formatBytes(totalBytes, 0)}`
                  : '正在读取本机磁盘分区状态…'}
              </span>
              {activeTab === 'disk' && (
                <>
                  <span>· 自动跳过联接点与云端占位</span>
                  <TermHelp
                    content={GLOSSARY.reparseAndCloud}
                    label="目录联接点与云端占位"
                    placement="bottom"
                  />
                </>
              )}
              {activeTab === 'clean' && (
                <>
                  <span>· 默认移入回收站并受白名单保护</span>
                  <TermHelp content={GLOSSARY.whitelist} label="安全白名单" placement="bottom" />
                </>
              )}
              {activeTab === 'dedup' && (
                <>
                  <span>· BLAKE3 三阶段精确查重</span>
                  <TermHelp content={GLOSSARY.blake3Dedup} label="BLAKE3 查重" placement="bottom" />
                </>
              )}
            </p>
          </div>

          <SegmentedTabs<StorageTab>
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: 'disk',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <HddOutlined />
                    <span>磁盘分析</span>
                  </span>
                ),
              },
              {
                value: 'clean',
                label: (
                  <span className="inline-flex items-center gap-1.5 tabular">
                    <ClearOutlined />
                    <span>
                      垃圾清理{cleanableBytes > 0 ? ` (${formatBytes(cleanableBytes, 0)})` : ''}
                    </span>
                  </span>
                ),
              },
              {
                value: 'dedup',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <CopyOutlined />
                    <span>重复查重</span>
                  </span>
                ),
              },
            ]}
          />
        </div>
      }
    >
      {activeTab === 'disk' && <DiskExplorerPage embedded />}
      {activeTab === 'clean' && <CleanerPage mode="clean" />}
      {activeTab === 'dedup' && <CleanerPage mode="dedup" />}
    </PageLayout>
  );
}
