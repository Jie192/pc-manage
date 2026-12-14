import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, Input, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckOutlined,
  CopyOutlined,
  ExportOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { AppleSwitch, SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard } from '@/utils/format';
import type { EnvVarItem, PathEntryItem } from '@/types';

type EnvViewMode = 'path' | 'user' | 'system' | 'all';

export function EnvPathPanel() {
  const { envSummary, loadingEnv, loadEnvSummary } = useToolboxStore();
  const pushToast = useAppStore((s) => s.pushToast);

  const [mode, setMode] = useState<EnvViewMode>('path');
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedVarKeys, setExpandedVarKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!envSummary && !loadingEnv) {
      loadEnvSummary(true);
    }
  }, []);

  const handleCopy = async (value: string, label: string, key: string) => {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      pushToast(`已复制 ${label}`, 'safe');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } else {
      pushToast('复制失败', 'caution');
    }
  };

  const handleRevealDir = async (path: string) => {
    try {
      await ipcInvoke('reveal_in_explorer', { path });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleOpenSystemEnv = async () => {
    try {
      await ipcInvoke('open_system_env_dialog');
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const toggleExpandVar = (k: string) => {
    setExpandedVarKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const q = query.trim().toLowerCase();

  const filteredPaths = useMemo(() => {
    const list = envSummary?.pathEntries ?? [];
    return list.filter((item) => {
      if (onlyIssues && item.status === 'ok') return false;
      if (!q) return true;
      return (
        item.rawValue.toLowerCase().includes(q) || item.expandedValue.toLowerCase().includes(q)
      );
    });
  }, [envSummary?.pathEntries, onlyIssues, q]);

  const filteredVars = useMemo(() => {
    const list = envSummary?.variables ?? [];
    return list.filter((item) => {
      if (mode === 'user' && item.scope !== 'user') return false;
      if (mode === 'system' && item.scope !== 'system') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.rawValue.toLowerCase().includes(q) ||
        item.expandedValue.toLowerCase().includes(q)
      );
    });
  }, [envSummary?.variables, mode, q]);

  const userVarCount = (envSummary?.variables ?? []).filter((v) => v.scope === 'user').length;
  const sysVarCount = (envSummary?.variables ?? []).filter((v) => v.scope === 'system').length;

  const pathColumns: ColumnsType<PathEntryItem> = [
    {
      title: '#',
      dataIndex: 'index',
      key: 'index',
      width: 52,
      render: (idx: number) => <span className="font-mono text-xs pc-text-muted tabular">{idx}</span>,
    },
    {
      title: '作用域',
      dataIndex: 'scope',
      key: 'scope',
      width: 76,
      render: (scope: string) => (
        <Tag
          variant="outlined"
          className="m-0 rounded-full text-xs px-2 leading-[18px]"
          style={
            scope === 'system'
              ? {
                  color: 'var(--pc-info)',
                  backgroundColor: 'var(--pc-info-bg)',
                  borderColor: 'var(--pc-info-border)',
                }
              : {
                  color: 'var(--pc-brand-text)',
                  backgroundColor: 'var(--pc-brand-soft-bg)',
                  borderColor: 'var(--pc-brand-soft-border)',
                }
          }
        >
          {scope === 'system' ? '系统' : '用户'}
        </Tag>
      ),
    },
    {
      title: '目录路径',
      key: 'rawValue',
      render: (_, entry) => {
        const showExpanded = entry.expandedValue.toLowerCase() !== entry.rawValue.toLowerCase();
        return (
          <div>
            <div className="font-mono break-all leading-snug">{entry.rawValue}</div>
            {showExpanded && (
              <div className="text-xs pc-text-muted font-mono break-all mt-0.5">
                → {entry.expandedValue}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '体检状态',
      key: 'status',
      width: 140,
      render: (_, entry) =>
        entry.status === 'missing' ? (
          <Tag
            variant="outlined"
            className="m-0 rounded-full text-xs font-medium"
            style={{
              color: 'var(--pc-danger)',
              backgroundColor: 'var(--pc-danger-bg)',
              borderColor: 'var(--pc-danger-border)',
            }}
          >
            目录不存在
          </Tag>
        ) : entry.status === 'duplicate' ? (
          <Tag
            variant="outlined"
            className="m-0 rounded-full text-xs font-medium"
            style={{
              color: 'var(--pc-caution)',
              backgroundColor: 'var(--pc-caution-bg)',
              borderColor: 'var(--pc-caution-border)',
            }}
          >
            重复
            {entry.duplicateOfScope
              ? ` (${entry.duplicateOfScope === 'system' ? '同系统' : '同用户'})`
              : ''}
          </Tag>
        ) : (
          <Tag
            variant="outlined"
            className="m-0 rounded-full text-xs font-medium"
            style={{
              color: 'var(--pc-safe)',
              backgroundColor: 'var(--pc-safe-bg)',
              borderColor: 'var(--pc-safe-border)',
            }}
          >
            有效
          </Tag>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 96,
      align: 'right',
      render: (_, entry) => {
        const rowKey = `path-${entry.index}`;
        return (
          <Space size={4}>
            <Button
              size="small"
              aria-label="复制路径"
              icon={
                copiedKey === rowKey ? (
                  <CheckOutlined style={{ color: 'var(--pc-safe)' }} />
                ) : (
                  <CopyOutlined />
                )
              }
              onClick={() => handleCopy(entry.expandedValue, 'PATH 路径', rowKey)}
            />
            {entry.exists && (
              <Button
                size="small"
                aria-label="在资源管理器中打开"
                icon={<FolderOpenOutlined />}
                onClick={() => handleRevealDir(entry.expandedValue)}
              />
            )}
          </Space>
        );
      },
    },
  ];

  const varColumns: ColumnsType<EnvVarItem> = [
    {
      title: '变量名',
      dataIndex: 'name',
      key: 'name',
      width: 196,
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (name: string) => <span className="font-mono font-semibold break-all">{name}</span>,
    },
    {
      title: '作用域',
      dataIndex: 'scope',
      key: 'scope',
      width: 76,
      render: (scope: string) => (
        <Tag
          variant="outlined"
          className="m-0 rounded-full text-xs px-2 leading-[18px]"
          style={
            scope === 'system'
              ? {
                  color: 'var(--pc-info)',
                  backgroundColor: 'var(--pc-info-bg)',
                  borderColor: 'var(--pc-info-border)',
                }
              : {
                  color: 'var(--pc-brand-text)',
                  backgroundColor: 'var(--pc-brand-soft-bg)',
                  borderColor: 'var(--pc-brand-soft-border)',
                }
          }
        >
          {scope === 'system' ? '系统' : '用户'}
        </Tag>
      ),
    },
    {
      title: '变量值',
      key: 'rawValue',
      render: (_, v) => {
        const rowKey = `${v.scope}-${v.name}`;
        const isLong = v.rawValue.length > 140;
        const isExpanded = expandedVarKeys.has(rowKey);
        const displayed = isLong && !isExpanded ? `${v.rawValue.slice(0, 140)}…` : v.rawValue;
        return (
          <div>
            <div className="font-mono break-all leading-snug">{displayed}</div>
            {isLong && (
              <Button
                type="link"
                size="small"
                onClick={() => toggleExpandVar(rowKey)}
                className="px-0 h-auto text-xs mt-1"
              >
                {isExpanded ? '收起完整值' : `展开全部 (${v.rawValue.length} 字符)`}
              </Button>
            )}
          </div>
        );
      },
    },
    {
      title: '复制',
      key: 'copy',
      width: 64,
      align: 'right',
      render: (_, v) => {
        const rowKey = `${v.scope}-${v.name}`;
        return (
          <Button
            size="small"
            aria-label={`复制 ${v.name}`}
            icon={
              copiedKey === rowKey ? (
                <CheckOutlined style={{ color: 'var(--pc-safe)' }} />
              ) : (
                <CopyOutlined />
              )
            }
            onClick={() => handleCopy(v.rawValue, v.name, rowKey)}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="rounded-2xl pc-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabs<EnvViewMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'path', label: `PATH 体检 (${envSummary?.totalPathCount ?? 0})` },
              { value: 'user', label: `用户变量 (${userVarCount})` },
              { value: 'system', label: `系统变量 (${sysVarCount})` },
              { value: 'all', label: '全部变量' },
            ]}
          />
          <Input
            allowClear
            prefix={<SearchOutlined className="pc-text-muted" />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={mode === 'path' ? '筛选 PATH 目录...' : '搜索变量名或值...'}
            className="w-56"
          />
        </div>

        <Space size={8}>
          <Button
            loading={loadingEnv}
            icon={<ReloadOutlined />}
            onClick={() => loadEnvSummary()}
          >
            刷新
          </Button>
          <Button
            type="primary"
            icon={<ExportOutlined />}
            onClick={handleOpenSystemEnv}
          >
            打开系统环境变量设置
          </Button>
        </Space>
      </div>

      {mode === 'path' ? (
        <>
          {/* PATH Health KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl pc-card p-4 flex items-center justify-between">
              <div>
                <div className="text-xs pc-text-muted inline-flex items-center gap-1">
                  PATH 总条目数
                  <TermHelp content={GLOSSARY.pathHealth} />
                </div>
                <div className="text-[22px] font-bold font-mono tabular mt-1">
                  {envSummary?.totalPathCount ?? 0}
                </div>
              </div>
              <Tag
                variant="outlined"
                className="m-0 rounded-full text-xs px-2.5"
                style={{
                  color: 'var(--pc-brand-text)',
                  backgroundColor: 'var(--pc-brand-soft-bg)',
                  borderColor: 'var(--pc-brand-soft-border)',
                }}
              >
                系统 + 用户
              </Tag>
            </div>

            <div className="rounded-2xl pc-card p-4 flex items-center justify-between">
              <div>
                <div className="text-xs pc-text-muted">失效 / 不存在目录</div>
                <div
                  className="text-[22px] font-bold font-mono tabular mt-1"
                  style={{
                    color:
                      (envSummary?.missingPathCount ?? 0) > 0
                        ? 'var(--pc-danger)'
                        : 'var(--pc-safe)',
                  }}
                >
                  {envSummary?.missingPathCount ?? 0}
                </div>
              </div>
              <Tag
                variant="outlined"
                className="m-0 rounded-full text-xs font-medium px-2.5"
                style={
                  (envSummary?.missingPathCount ?? 0) > 0
                    ? {
                        color: 'var(--pc-danger)',
                        backgroundColor: 'var(--pc-danger-bg)',
                        borderColor: 'var(--pc-danger-border)',
                      }
                    : {
                        color: 'var(--pc-safe)',
                        backgroundColor: 'var(--pc-safe-bg)',
                        borderColor: 'var(--pc-safe-border)',
                      }
                }
              >
                {(envSummary?.missingPathCount ?? 0) > 0 ? '建议清理' : '全部有效'}
              </Tag>
            </div>

            <div className="rounded-2xl pc-card p-4 flex items-center justify-between">
              <div>
                <div className="text-xs pc-text-muted">重复配置目录</div>
                <div
                  className="text-[22px] font-bold font-mono tabular mt-1"
                  style={{
                    color:
                      (envSummary?.duplicatePathCount ?? 0) > 0
                        ? 'var(--pc-caution)'
                        : 'var(--pc-safe)',
                  }}
                >
                  {envSummary?.duplicatePathCount ?? 0}
                </div>
              </div>
              <Tag
                variant="outlined"
                className="m-0 rounded-full text-xs font-medium px-2.5"
                style={
                  (envSummary?.duplicatePathCount ?? 0) > 0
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
                {(envSummary?.duplicatePathCount ?? 0) > 0 ? '存在重复' : '无重复'}
              </Tag>
            </div>
          </div>

          <SectionCard
            title="PATH 目录逐行体检"
            subtitle="按 Windows 实际解析顺序（系统 PATH 优先于用户 PATH）展示，有效目录可直接定位打开"
            action={
              <label className="inline-flex items-center gap-2 text-[13px] pc-text-sec cursor-pointer select-none">
                <span>仅显示异常项</span>
                <AppleSwitch checked={onlyIssues} onChange={setOnlyIssues} label="仅显示异常 PATH" />
              </label>
            }
          >
            <Table<PathEntryItem>
              rowKey={(entry) => `path-${entry.index}`}
              size="small"
              loading={loadingEnv}
              columns={pathColumns}
              dataSource={filteredPaths}
              pagination={false}
              scroll={{ x: 640 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      onlyIssues ? '恭喜！当前没有失效或重复的 PATH 目录' : '未匹配到 PATH 条目'
                    }
                  />
                ),
              }}
            />
          </SectionCard>
        </>
      ) : (
        <SectionCard
          title={
            mode === 'user'
              ? '当前用户环境变量 (HKCU\\Environment)'
              : mode === 'system'
                ? '系统环境变量 (HKLM\\...\\Environment)'
                : '全部环境变量'
          }
          subtitle={`共匹配 ${filteredVars.length} 项；保留原始未展开写法并自动检测 %VAR% 展开值`}
        >
          <Table<EnvVarItem>
            rowKey={(v) => `${v.scope}-${v.name}`}
            size="small"
            loading={loadingEnv}
            columns={varColumns}
            dataSource={filteredVars}
            pagination={false}
            scroll={{ x: 640 }}
            locale={{
              emptyText: (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未匹配到环境变量" />
              ),
            }}
          />
        </SectionCard>
      )}
    </div>
  );
}
