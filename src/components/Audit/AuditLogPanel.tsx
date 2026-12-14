import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, Input, Tag } from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { useAppStore } from '@/stores/useAppStore';
import { formatBytes, formatIsoTime } from '@/utils/format';

type AuditFilter = 'all' | 'clean' | 'memory' | 'rule' | 'toolbox';

export const AUDIT_CATEGORY_META: Record<
  string,
  { label: string; group: Exclude<AuditFilter, 'all'>; color: string; bg: string; border: string }
> = {
  clean: {
    label: '智能清理',
    group: 'clean',
    color: 'var(--pc-safe)',
    bg: 'var(--pc-safe-bg)',
    border: 'var(--pc-safe-border)',
  },
  deep_clean: {
    label: '深度清理',
    group: 'clean',
    color: 'var(--pc-safe)',
    bg: 'var(--pc-safe-bg)',
    border: 'var(--pc-safe-border)',
  },
  memory_trim: {
    label: '整理内存',
    group: 'memory',
    color: 'var(--pc-brand-text)',
    bg: 'var(--pc-brand-soft-bg)',
    border: 'var(--pc-brand-soft-border)',
  },
  process_kill: {
    label: '结束进程',
    group: 'memory',
    color: 'var(--pc-danger)',
    bg: 'var(--pc-danger-bg)',
    border: 'var(--pc-danger-border)',
  },
  memory_rule: {
    label: '自动规则',
    group: 'rule',
    color: 'var(--pc-caution)',
    bg: 'var(--pc-caution-bg)',
    border: 'var(--pc-caution-border)',
  },
  toolbox: {
    label: '工具箱',
    group: 'toolbox',
    color: 'var(--pc-info)',
    bg: 'var(--pc-info-bg)',
    border: 'var(--pc-info-border)',
  },
};

export function AuditLogPanel() {
  const auditLogs = useAppStore((s) => s.auditLogs);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [filter, setFilter] = useState<AuditFilter>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshAuditLogs(100);
  }, [refreshAuditLogs]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAuditLogs(100);
    } finally {
      setRefreshing(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return auditLogs.filter((log) => {
      const meta = AUDIT_CATEGORY_META[log.category];
      if (filter !== 'all' && meta?.group !== filter) return false;
      if (!q) return true;
      return (
        log.detail.toLowerCase().includes(q) ||
        (meta?.label ?? log.category).toLowerCase().includes(q)
      );
    });
  }, [auditLogs, filter, query]);

  const totalFreedBytes = useMemo(
    () => filteredLogs.reduce((sum, item) => sum + Math.max(0, item.freedBytes), 0),
    [filteredLogs]
  );

  return (
    <SectionCard
      title="全局操作审计日志"
      subtitle="透明记录全软件的清理、内存整理、进程终止、自动规则与网络运维历史（最近 100 条）"
      action={
        <Button
          size="small"
          loading={refreshing}
          icon={<ReloadOutlined />}
          onClick={handleRefresh}
        >
          刷新
        </Button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Input
            allowClear
            prefix={<SearchOutlined className="pc-text-muted" />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索操作详情或类别..."
            className="w-56"
          />
          <SegmentedTabs<AuditFilter>
            size="small"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `全部 (${auditLogs.length})` },
              { value: 'clean', label: '清理' },
              { value: 'memory', label: '内存与进程' },
              { value: 'rule', label: '自动规则' },
              { value: 'toolbox', label: '工具箱' },
            ]}
          />
        </div>
        <span className="text-xs pc-text-muted tabular">
          共 {filteredLogs.length} 条
          {totalFreedBytes > 0 ? (
            <>
              {' '}
              · 累计释放{' '}
              <strong className="font-mono" style={{ color: 'var(--pc-safe)' }}>
                {formatBytes(totalFreedBytes)}
              </strong>
            </>
          ) : null}
        </span>
      </div>

      {filteredLogs.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无符合条件的操作记录" />
      ) : (
        <div className="divide-y pc-divider text-[13px] max-h-[460px] overflow-y-auto pr-1">
          {filteredLogs.map((log) => {
            const meta = AUDIT_CATEGORY_META[log.category] ?? {
              label: log.category,
              color: 'var(--pc-text-secondary)',
              bg: 'var(--pc-bg-elevated)',
              border: 'var(--pc-border)',
            };
            return (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <Tag
                    variant="outlined"
                    className="m-0 rounded-md text-xs shrink-0"
                    style={{
                      color: meta.color,
                      backgroundColor: meta.bg,
                      borderColor: meta.border,
                    }}
                  >
                    {meta.label}
                  </Tag>
                  <span className="truncate" title={log.detail}>
                    {log.detail}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular">
                  {log.freedBytes > 0 && (
                    <span
                      className="font-mono font-medium text-xs"
                      style={{ color: 'var(--pc-safe)' }}
                    >
                      +{formatBytes(log.freedBytes)}
                    </span>
                  )}
                  <span className="font-mono pc-text-muted text-xs">
                    {formatIsoTime(log.createdAt)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
