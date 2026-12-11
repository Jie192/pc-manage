import { useEffect, useState } from 'react';
import { BellRing, Plus, Trash2 } from 'lucide-react';
import { AppleSwitch, SectionCard } from '@/components/ui/Primitives';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import { formatBytes, formatIsoTime } from '@/utils/format';
import type { MemoryRuleRecord } from '@/types';

const ACTION_LABELS: Record<string, string> = {
  notify: '仅桌面通知',
  trim: '静默自动修剪工作集',
  notify_and_trim: '通知并自动修剪工作集',
};

export function MemoryRulesPage() {
  const pushToast = useAppStore((s) => s.pushToast);
  const auditLogs = useAppStore((s) => s.auditLogs);
  const refreshAuditLogs = useAppStore((s) => s.refreshAuditLogs);

  const [rules, setRules] = useState<MemoryRuleRecord[]>([]);
  const [showForm, setShowForm] = useState(false);

  // New rule form fields
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<'process' | 'global'>('process');
  const [targetProcess, setTargetProcess] = useState('Code.exe');
  const [thresholdMb, setThresholdMb] = useState(4096);
  const [thresholdPercent, setThresholdPercent] = useState(85);
  const [sustainSeconds, setSustainSeconds] = useState(30);
  const [cooldownMinutes, setCooldownMinutes] = useState(10);
  const [action, setAction] = useState<'notify_and_trim' | 'notify' | 'trim'>('notify_and_trim');

  const loadRules = async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await ipcInvoke<MemoryRuleRecord[]>('list_memory_rules');
      setRules(list);
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  useEffect(() => {
    loadRules();
    refreshAuditLogs(30);
  }, []);

  const handleSaveNewRule = async () => {
    const safeCooldown = Math.max(5, cooldownMinutes) * 60;
    const safeSustain = Math.max(5, sustainSeconds);
    const rule: MemoryRuleRecord = {
      id: '',
      name:
        name.trim() ||
        (targetType === 'global'
          ? `全局内存 ≥ ${thresholdPercent}% 规则`
          : `${targetProcess.trim() || '应用'} 内存管控`),
      enabled: true,
      targetType,
      targetProcess: targetType === 'process' ? targetProcess.trim() : null,
      thresholdMb: targetType === 'process' ? Math.max(256, thresholdMb) : null,
      thresholdPercent: targetType === 'global' ? Math.min(98, Math.max(50, thresholdPercent)) : null,
      sustainSeconds: safeSustain,
      action,
      cooldownSeconds: safeCooldown,
      lastTriggeredAt: null,
      lastResult: null,
    };

    try {
      await ipcInvoke<MemoryRuleRecord>('save_memory_rule', { rule });
      setShowForm(false);
      setName('');
      pushToast(`规则「${rule.name}」已保存并生效（冷却保护 ${Math.round(safeCooldown / 60)} 分钟）`, 'safe');
      loadRules();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleToggleRule = async (rule: MemoryRuleRecord) => {
    try {
      await ipcInvoke('save_memory_rule', { rule: { ...rule, enabled: !rule.enabled } });
      loadRules();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await ipcInvoke('delete_memory_rule', { id });
      pushToast('规则已删除', 'brand');
      loadRules();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">内存告警与自动化管控规则</h1>
          <p className="text-[13px] pc-text-sec mt-0.5 flex items-center flex-wrap gap-x-1">
            <span>复用 1Hz 后台采样流 · 强制持续超标判定</span>
            <TermHelp content={GLOSSARY.ruleSustain} label="持续超标时长" placement="bottom" />
            <span>与 ≥ 5 分钟冷却保护</span>
            <TermHelp content={GLOSSARY.ruleCooldown} label="冷却保护时间" placement="bottom" />
            <span>，杜绝频繁修剪卡顿</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className={`px-4 py-2 rounded-lg text-[13px] flex items-center gap-1.5 ${
            showForm ? 'pc-btn-ghost' : 'pc-btn-primary'
          }`}
        >
          <Plus className="w-4 h-4" />
          {showForm ? '收起表单' : '新建管控规则'}
        </button>
      </div>

      {/* Inline Rule Builder */}
      {showForm && (
        <div
          className="rounded-xl pc-card p-4 space-y-3 text-xs"
          style={{ borderColor: 'var(--pc-brand-soft-border)' }}
        >
          <div className="font-semibold text-sm flex items-center gap-2">
            <BellRing className="w-4 h-4" style={{ color: 'var(--pc-brand)' }} />
            创建新自动化规则
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="pc-text-sec">规则名称（可选）</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：VS Code 自动瘦身"
                className="w-full px-2.5 py-1.5 rounded-lg pc-elevated outline-none"
              />
            </label>

            <label className="space-y-1 block">
              <span className="pc-text-sec">监控范围</span>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'process' | 'global')}
                className="w-full px-2.5 py-1.5 rounded-lg pc-elevated outline-none"
              >
                <option value="process">指定软件进程 (.exe)</option>
                <option value="global">全系统物理内存占比 (%)</option>
              </select>
            </label>

            {targetType === 'process' ? (
              <label className="space-y-1 block">
                <span className="pc-text-sec">目标进程名</span>
                <input
                  type="text"
                  value={targetProcess}
                  onChange={(e) => setTargetProcess(e.target.value)}
                  placeholder="如 chrome.exe / Code.exe / WeChat.exe"
                  className="w-full px-2.5 py-1.5 rounded-lg pc-elevated font-mono outline-none"
                />
              </label>
            ) : (
              <label className="space-y-1 block">
                <span className="pc-text-sec">全局内存阈值 (%)</span>
                <input
                  type="number"
                  min={50}
                  max={98}
                  value={thresholdPercent}
                  onChange={(e) => setThresholdPercent(Number(e.target.value) || 85)}
                  className="w-full px-2.5 py-1.5 rounded-lg pc-elevated font-mono outline-none"
                />
              </label>
            )}

            {targetType === 'process' && (
              <label className="space-y-1 block">
                <span className="pc-text-sec">软件内存阈值 (MB)</span>
                <input
                  type="number"
                  min={256}
                  step={256}
                  value={thresholdMb}
                  onChange={(e) => setThresholdMb(Number(e.target.value) || 2048)}
                  className="w-full px-2.5 py-1.5 rounded-lg pc-elevated font-mono outline-none"
                />
              </label>
            )}

            <label className="space-y-1 block">
              <span className="pc-text-sec">持续超标时长 (秒, ≥5)</span>
              <input
                type="number"
                min={5}
                value={sustainSeconds}
                onChange={(e) => setSustainSeconds(Math.max(5, Number(e.target.value) || 15))}
                className="w-full px-2.5 py-1.5 rounded-lg pc-elevated font-mono outline-none"
              />
            </label>

            <label className="space-y-1 block">
              <span className="pc-text-sec">触发后动作</span>
              <select
                value={action}
                onChange={(e) => setAction(e.target.value as 'notify_and_trim' | 'notify' | 'trim')}
                className="w-full px-2.5 py-1.5 rounded-lg pc-elevated outline-none"
              >
                <option value="notify_and_trim">通知并自动修剪工作集</option>
                <option value="notify">仅弹出 Windows 桌面通知</option>
                <option value="trim">静默自动修剪工作集</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="pc-text-sec">冷却保护时间 (分钟, 强制 ≥5)</span>
              <input
                type="number"
                min={5}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(Math.max(5, Number(e.target.value) || 5))}
                className="w-full px-2.5 py-1.5 rounded-lg pc-elevated font-mono outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t pc-divider">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 rounded-lg pc-btn-ghost">
              取消
            </button>
            <button type="button" onClick={handleSaveNewRule} className="px-3.5 py-1.5 rounded-lg pc-btn-primary">
              保存并启用
            </button>
          </div>
        </div>
      )}

      {/* Rules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rules.map((r) => (
          <div key={r.id} className="rounded-2xl pc-card p-5 space-y-3 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[15px]">{r.name}</div>
              <div className="flex items-center gap-3">
                <div className="inline-flex items-center gap-2">
                  <AppleSwitch
                    checked={r.enabled}
                    onChange={() => handleToggleRule(r)}
                    label={`切换规则 ${r.name}`}
                  />
                  <span
                    className="text-xs font-medium min-w-[38px]"
                    style={{ color: r.enabled ? 'var(--pc-safe)' : 'var(--pc-text-muted)' }}
                  >
                    {r.enabled ? '已启用' : '已暂停'}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`删除规则 ${r.name}`}
                  title="删除规则"
                  onClick={() => handleDeleteRule(r.id)}
                  className="p-1.5 rounded-lg pc-text-muted hover:text-[var(--pc-danger)] hover:bg-[var(--pc-bg-hover)]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pc-text-sec">
              <div>
                监控目标：
                <span className="font-mono" style={{ color: 'var(--pc-text)' }}>
                  {r.targetType === 'global' ? '全系统物理内存' : r.targetProcess}
                </span>
              </div>
              <div>
                触发条件：
                <span style={{ color: 'var(--pc-text)' }}>
                  {r.targetType === 'global'
                    ? `占用 ≥ ${r.thresholdPercent ?? 85}%`
                    : `私有工作集 ≥ ${(r.thresholdMb ?? 4096).toLocaleString()} MB`}{' '}
                  持续 {r.sustainSeconds} 秒
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md pc-badge-brand text-xs">
                  {ACTION_LABELS[r.action] ?? r.action}
                </span>
                <span className="pc-text-muted tabular">
                  冷却 {Math.round(r.cooldownSeconds / 60)} 分钟
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t pc-divider pc-text-muted flex justify-between gap-2 text-xs">
              <span className="truncate">
                最近记录：{r.lastResult || '尚未触发'}
              </span>
              <span className="font-mono shrink-0">{formatIsoTime(r.lastTriggeredAt)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Audit Log */}
      <SectionCard title="最近清理与内存管控审计日志" subtitle="所有清理、修剪与自动规则执行记录均透明留痕">
        {auditLogs.length === 0 ? (
          <div className="py-6 text-center text-[13px] pc-text-muted">暂无操作日志</div>
        ) : (
          <div className="divide-y pc-divider text-[13px] max-h-72 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2 py-0.5 rounded-md pc-elevated pc-text-sec text-xs shrink-0">
                    {log.category}
                  </span>
                  <span className="truncate">{log.detail}</span>
                  {log.freedBytes > 0 && (
                    <span className="font-mono tabular font-medium shrink-0" style={{ color: 'var(--pc-safe)' }}>
                      释放 {formatBytes(log.freedBytes)}
                    </span>
                  )}
                </div>
                <span className="font-mono pc-text-muted tabular text-xs shrink-0">
                  {formatIsoTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
