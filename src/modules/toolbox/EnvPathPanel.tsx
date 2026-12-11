import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Search,
} from 'lucide-react';
import { AppleSwitch, SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useToolboxStore } from '@/modules/toolbox/useToolboxStore';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { copyTextToClipboard } from '@/utils/format';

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
              { value: 'all', label: `全部变量` },
            ]}
          />
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 pc-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={mode === 'path' ? '筛选 PATH 目录...' : '搜索变量名或值...'}
              className="w-full pl-9 pr-3 py-1.5 rounded-[10px] text-[13px] pc-elevated outline-none min-h-[34px]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loadingEnv}
            onClick={() => loadEnvSummary()}
            className="px-3 py-1.5 rounded-lg text-[13px] pc-btn-ghost inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingEnv ? 'animate-spin' : ''}`} />
            刷新
          </button>
          <button
            type="button"
            onClick={handleOpenSystemEnv}
            className="px-3.5 py-1.5 rounded-lg text-[13px] pc-btn-primary inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            打开系统环境变量设置
          </button>
        </div>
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
              <span className="px-2.5 py-1 rounded-full text-xs pc-badge-brand">系统 + 用户</span>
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
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                  (envSummary?.missingPathCount ?? 0) > 0 ? 'pc-badge-danger' : 'pc-badge-safe'
                }`}
              >
                {(envSummary?.missingPathCount ?? 0) > 0 ? '建议清理' : '全部有效'}
              </span>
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
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                  (envSummary?.duplicatePathCount ?? 0) > 0 ? 'pc-badge-caution' : 'pc-badge-safe'
                }`}
              >
                {(envSummary?.duplicatePathCount ?? 0) > 0 ? '存在重复' : '无重复'}
              </span>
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
            {filteredPaths.length === 0 ? (
              <div className="py-8 text-center text-[13px] pc-text-muted">
                {loadingEnv
                  ? '正在读取并体检 PATH...'
                  : onlyIssues
                    ? '恭喜！当前没有失效或重复的 PATH 目录'
                    : '未匹配到 PATH 条目'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b pc-divider text-xs pc-text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium w-10">
                        #
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium w-20">
                        作用域
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        目录路径
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium w-32">
                        体检状态
                      </th>
                      <th scope="col" className="py-2 text-right font-medium w-28">
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y pc-divider">
                    {filteredPaths.map((entry) => {
                      const rowKey = `path-${entry.index}`;
                      const showExpanded =
                        entry.expandedValue.toLowerCase() !== entry.rawValue.toLowerCase();
                      return (
                        <tr key={rowKey} className="pc-row-hover">
                          <td className="py-2.5 pr-3 font-mono text-xs pc-text-muted tabular align-top">
                            {entry.index}
                          </td>
                          <td className="py-2.5 pr-3 align-top">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs ${
                                entry.scope === 'system' ? 'pc-badge-info' : 'pc-badge-brand'
                              }`}
                            >
                              {entry.scope === 'system' ? '系统' : '用户'}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 align-top">
                            <div className="font-mono break-all leading-snug">{entry.rawValue}</div>
                            {showExpanded && (
                              <div className="text-xs pc-text-muted font-mono break-all mt-0.5">
                                → {entry.expandedValue}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 align-top">
                            {entry.status === 'missing' ? (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium pc-badge-danger whitespace-nowrap">
                                目录不存在
                              </span>
                            ) : entry.status === 'duplicate' ? (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium pc-badge-caution whitespace-nowrap">
                                重复
                                {entry.duplicateOfScope
                                  ? ` (${entry.duplicateOfScope === 'system' ? '同系统' : '同用户'})`
                                  : ''}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium pc-badge-safe whitespace-nowrap">
                                有效
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-right align-top whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="复制路径"
                                onClick={() =>
                                  handleCopy(entry.expandedValue, 'PATH 路径', rowKey)
                                }
                                className="pc-btn-ghost p-1.5 rounded-lg"
                              >
                                {copiedKey === rowKey ? (
                                  <Check className="w-3.5 h-3.5" style={{ color: 'var(--pc-safe)' }} />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {entry.exists && (
                                <button
                                  type="button"
                                  aria-label="在资源管理器中打开"
                                  onClick={() => handleRevealDir(entry.expandedValue)}
                                  className="pc-btn-ghost p-1.5 rounded-lg"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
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
          {filteredVars.length === 0 ? (
            <div className="py-8 text-center text-[13px] pc-text-muted">
              {loadingEnv ? '正在读取注册表环境变量...' : '未匹配到环境变量'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b pc-divider text-xs pc-text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium w-48">
                      变量名
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium w-20">
                      作用域
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      变量值
                    </th>
                    <th scope="col" className="py-2 text-right font-medium w-16">
                      复制
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y pc-divider">
                  {filteredVars.map((v) => {
                    const rowKey = `${v.scope}-${v.name}`;
                    const isLong = v.rawValue.length > 140;
                    const isExpanded = expandedVarKeys.has(rowKey);
                    const displayed =
                      isLong && !isExpanded ? `${v.rawValue.slice(0, 140)}…` : v.rawValue;
                    return (
                      <tr key={rowKey} className="pc-row-hover">
                        <td className="py-2.5 pr-3 font-mono font-semibold align-top break-all">
                          {v.name}
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs ${
                              v.scope === 'system' ? 'pc-badge-info' : 'pc-badge-brand'
                            }`}
                          >
                            {v.scope === 'system' ? '系统' : '用户'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="font-mono break-all leading-snug">{displayed}</div>
                          {isLong && (
                            <button
                              type="button"
                              onClick={() => toggleExpandVar(rowKey)}
                              className="pc-link text-xs hover:underline mt-1"
                            >
                              {isExpanded ? '收起完整值' : `展开全部 (${v.rawValue.length} 字符)`}
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 text-right align-top">
                          <button
                            type="button"
                            aria-label={`复制 ${v.name}`}
                            onClick={() => handleCopy(v.rawValue, v.name, rowKey)}
                            className="pc-btn-ghost p-1.5 rounded-lg"
                          >
                            {copiedKey === rowKey ? (
                              <Check className="w-3.5 h-3.5" style={{ color: 'var(--pc-safe)' }} />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
