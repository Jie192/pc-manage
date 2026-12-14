import { useEffect, useMemo, useState } from 'react';
import {
  AutoComplete,
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Tag,
} from 'antd';
import {
  BellOutlined,
  DeleteOutlined,
  EditOutlined,
  HistoryOutlined,
  PlusOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { AppleSwitch } from '@/components/ui/Primitives';
import { TermHelp } from '@/components/ui/InfoTooltip';
import { GLOSSARY } from '@/constants/glossary';
import { useAppStore } from '@/stores/useAppStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { formatIpcError, ipcInvoke, isTauriRuntime } from '@/services/ipc';
import { formatBytes, formatIsoTime } from '@/utils/format';
import type { MemoryRuleRecord } from '@/types';

const ACTION_LABELS: Record<string, string> = {
  notify: '仅桌面通知',
  trim: '静默自动修剪工作集',
  notify_and_trim: '通知并自动修剪工作集',
};

interface RuleFormValues {
  name?: string;
  targetType: 'process' | 'global';
  targetProcess?: string;
  thresholdMb?: number;
  thresholdPercent?: number;
  sustainSeconds: number;
  cooldownMinutes: number;
  action: 'notify_and_trim' | 'notify' | 'trim';
}

const DEFAULT_FORM_VALUES: RuleFormValues = {
  name: '',
  targetType: 'process',
  targetProcess: 'Code.exe',
  thresholdMb: 4096,
  thresholdPercent: 85,
  sustainSeconds: 30,
  cooldownMinutes: 10,
  action: 'notify_and_trim',
};

export function MemoryRulesPage({ embedded = false }: { embedded?: boolean }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const openSettingsTab = useAppStore((s) => s.openSettingsTab);
  const snapshot = useMemoryStore((s) => s.snapshot);
  const refreshEnabledRuleCount = useMemoryStore((s) => s.refreshEnabledRuleCount);

  const runningProcessOptions = useMemo(() => {
    const apps = snapshot?.apps ?? [];
    const seen = new Set<string>();
    return apps
      .filter((a) => !a.isProtected && a.exeName)
      .sort((a, b) => b.privateWorkingSet - a.privateWorkingSet)
      .filter((a) => {
        const key = a.exeName.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((a) => ({
        value: a.exeName,
        label: (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium">
              {a.displayName}{' '}
              <span className="font-mono pc-text-muted">({a.exeName})</span>
            </span>
            <span className="font-mono pc-text-muted shrink-0 tabular">
              {formatBytes(a.privateWorkingSet, 0)}
            </span>
          </div>
        ),
      }));
  }, [snapshot?.apps]);

  const [rules, setRules] = useState<MemoryRuleRecord[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState<MemoryRuleRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<RuleFormValues>();
  const targetType = Form.useWatch('targetType', form) ?? 'process';

  const loadRules = async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await ipcInvoke<MemoryRuleRecord[]>('list_memory_rules');
      setRules(list);
      useMemoryStore.setState({ enabledRuleCount: list.filter((r) => r.enabled).length });
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const handleOpenCreate = () => {
    if (showForm && !editingRule) {
      setShowForm(false);
      return;
    }
    setEditingRule(null);
    form.setFieldsValue(DEFAULT_FORM_VALUES);
    setShowForm(true);
  };

  const handleOpenEdit = (rule: MemoryRuleRecord) => {
    setEditingRule(rule);
    form.setFieldsValue({
      name: rule.name,
      targetType: rule.targetType === 'global' ? 'global' : 'process',
      targetProcess: rule.targetProcess ?? '',
      thresholdMb: rule.thresholdMb ?? 4096,
      thresholdPercent: rule.thresholdPercent ?? 85,
      sustainSeconds: Math.max(5, rule.sustainSeconds),
      cooldownMinutes: Math.max(5, Math.round(rule.cooldownSeconds / 60)),
      action:
        rule.action === 'notify' || rule.action === 'trim' || rule.action === 'notify_and_trim'
          ? rule.action
          : 'notify_and_trim',
    });
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingRule(null);
    form.resetFields();
  };

  const handleSaveRule = async (values: RuleFormValues) => {
    const safeCooldown = Math.max(5, Number(values.cooldownMinutes) || 5) * 60;
    const safeSustain = Math.max(5, Number(values.sustainSeconds) || 15);
    const trimmedName = values.name?.trim() ?? '';
    const trimmedProc = values.targetProcess?.trim() ?? '';
    const thPct = Math.min(98, Math.max(50, Number(values.thresholdPercent) || 85));
    const thMb = Math.max(256, Number(values.thresholdMb) || 4096);

    const rule: MemoryRuleRecord = {
      id: editingRule?.id ?? '',
      name:
        trimmedName ||
        (values.targetType === 'global'
          ? `全局内存 ≥ ${thPct}% 规则`
          : `${trimmedProc || '应用'} 内存管控`),
      enabled: editingRule ? editingRule.enabled : true,
      targetType: values.targetType,
      targetProcess: values.targetType === 'process' ? trimmedProc : null,
      thresholdMb: values.targetType === 'process' ? thMb : null,
      thresholdPercent: values.targetType === 'global' ? thPct : null,
      sustainSeconds: safeSustain,
      action: values.action,
      cooldownSeconds: safeCooldown,
      lastTriggeredAt: editingRule?.lastTriggeredAt ?? null,
      lastResult: editingRule?.lastResult ?? null,
    };

    setSaving(true);
    try {
      await ipcInvoke<MemoryRuleRecord>('save_memory_rule', { rule });
      handleCloseForm();
      pushToast(
        editingRule
          ? `规则「${rule.name}」已更新`
          : `规则「${rule.name}」已保存并生效（冷却保护 ${Math.round(safeCooldown / 60)} 分钟）`,
        'safe'
      );
      await loadRules();
      refreshEnabledRuleCount();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    } finally {
      setSaving(false);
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
      if (editingRule?.id === id) {
        handleCloseForm();
      }
      pushToast('规则已删除', 'brand');
      loadRules();
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  return (
    <div className="space-y-5">
      {!embedded ? (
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
          <Button
            type={showForm && !editingRule ? 'default' : 'primary'}
            icon={<PlusOutlined />}
            onClick={handleOpenCreate}
          >
            {showForm && !editingRule ? '收起表单' : '新建管控规则'}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[13px] pc-text-sec tabular">
            已配置 {rules.length} 条规则，其中 {rules.filter((r) => r.enabled).length} 条生效中
          </span>
          <Space size={8}>
            <Button
              icon={<HistoryOutlined />}
              onClick={() => openSettingsTab('audit')}
            >
              查看审计日志
            </Button>
            <Button
              type={showForm && !editingRule ? 'default' : 'primary'}
              icon={<PlusOutlined />}
              onClick={handleOpenCreate}
            >
              {showForm && !editingRule ? '收起表单' : '新建管控规则'}
            </Button>
          </Space>
        </div>
      )}

      {/* Inline Rule Builder / Editor */}
      {showForm && (
        <div
          className="rounded-2xl pc-card p-5 space-y-4"
          style={{ borderColor: 'var(--pc-brand-soft-border)' }}
        >
          <div className="font-semibold text-sm flex items-center gap-2">
            <BellOutlined style={{ color: 'var(--pc-brand)' }} />
            <span>{editingRule ? `编辑规则：${editingRule.name}` : '创建新自动化规则'}</span>
          </div>

          <Form<RuleFormValues>
            form={form}
            layout="vertical"
            initialValues={DEFAULT_FORM_VALUES}
            onFinish={handleSaveRule}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4">
              <Form.Item name="name" label="规则名称（可选）" className="mb-3">
                <Input placeholder="例如：VS Code 自动瘦身" allowClear />
              </Form.Item>

              <Form.Item name="targetType" label="监控范围" className="mb-3">
                <Select
                  options={[
                    { value: 'process', label: '指定软件进程 (.exe)' },
                    { value: 'global', label: '全系统物理内存占比 (%)' },
                  ]}
                />
              </Form.Item>

              {targetType === 'process' ? (
                <Form.Item
                  name="targetProcess"
                  label="目标进程名（可从运行中应用选择）"
                  rules={[{ required: true, message: '请选择或输入目标进程名（如 chrome.exe）' }]}
                  className="mb-3"
                >
                  <AutoComplete
                    options={runningProcessOptions}
                    filterOption={(inputVal, option) =>
                      String(option?.value ?? '')
                        .toLowerCase()
                        .includes(inputVal.trim().toLowerCase())
                    }
                    placeholder="选择运行中软件，或手输如 chrome.exe / Code.exe"
                    className="font-mono w-full"
                    allowClear
                  />
                </Form.Item>
              ) : (
                <Form.Item name="thresholdPercent" label="全局内存阈值 (%)" className="mb-3">
                  <InputNumber min={50} max={98} suffix="%" className="w-full font-mono" />
                </Form.Item>
              )}

              {targetType === 'process' && (
                <Form.Item name="thresholdMb" label="软件内存阈值 (MB)" className="mb-3">
                  <InputNumber min={256} step={256} suffix="MB" className="w-full font-mono" />
                </Form.Item>
              )}

              <Form.Item name="sustainSeconds" label="持续超标时长 (秒, ≥5)" className="mb-3">
                <InputNumber min={5} suffix="秒" className="w-full font-mono" />
              </Form.Item>

              <Form.Item name="action" label="触发后动作" className="mb-3">
                <Select
                  options={[
                    { value: 'notify_and_trim', label: '通知并自动修剪工作集' },
                    { value: 'notify', label: '仅弹出 Windows 桌面通知' },
                    { value: 'trim', label: '静默自动修剪工作集' },
                  ]}
                />
              </Form.Item>

              <Form.Item name="cooldownMinutes" label="冷却保护时间 (分钟, 强制 ≥5)" className="mb-3">
                <InputNumber min={5} suffix="分钟" className="w-full font-mono" />
              </Form.Item>
            </div>

            <div className="flex justify-end pt-3 border-t pc-divider">
              <Space>
                <Button onClick={handleCloseForm}>取消</Button>
                <Button type="primary" htmlType="submit" loading={saving}>
                  {editingRule ? '保存修改' : '保存并启用'}
                </Button>
              </Space>
            </div>
          </Form>
        </div>
      )}

      {/* Rules Grid */}
      {rules.length === 0 ? (
        <div className="rounded-2xl pc-card p-8">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂未配置自动化内存规则，点击右上角「新建管控规则」添加"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rules.map((r) => (
            <div key={r.id} className="rounded-2xl pc-card p-5 space-y-3 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-[15px] truncate">{r.name}</div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <AppleSwitch
                    checked={r.enabled}
                    onChange={() => handleToggleRule(r)}
                    label={`切换规则 ${r.name}`}
                  />
                  <Button
                    type="text"
                    size="small"
                    aria-label={`编辑规则 ${r.name}`}
                    title="编辑规则"
                    icon={<EditOutlined />}
                    onClick={() => handleOpenEdit(r)}
                  />
                  <Popconfirm
                    title={`确定删除规则「${r.name}」？`}
                    description="删除后该规则将立即停止触发，无法撤销。"
                    okText="删除"
                    cancelText="取消"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDeleteRule(r.id)}
                  >
                    <Button
                      type="text"
                      size="small"
                      danger
                      aria-label={`删除规则 ${r.name}`}
                      title="删除规则"
                      icon={<DeleteOutlined />}
                    />
                  </Popconfirm>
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
                  <Tag
                    variant="outlined"
                    className="m-0 rounded-md text-xs"
                    style={{
                      color: 'var(--pc-brand-text)',
                      backgroundColor: 'var(--pc-brand-soft-bg)',
                      borderColor: 'var(--pc-brand-soft-border)',
                    }}
                  >
                    {ACTION_LABELS[r.action] ?? r.action}
                  </Tag>
                  <span className="pc-text-muted tabular">
                    冷却 {Math.round(r.cooldownSeconds / 60)} 分钟
                  </span>
                </div>
              </div>

              <div className="pt-2.5 border-t pc-divider pc-text-muted flex justify-between gap-2 text-xs">
                <span className="truncate">最近记录：{r.lastResult || '尚未触发'}</span>
                <span className="font-mono shrink-0">{formatIsoTime(r.lastTriggeredAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Subtle footer bridge to global Audit Log */}
      <div className="rounded-xl pc-elevated px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs pc-text-sec">
        <span>规则触发、清理释放与网络运维记录已统一归档至「设置与安全 → 审计日志」。</span>
        <button
          type="button"
          onClick={() => openSettingsTab('audit')}
          className="pc-link hover:underline font-medium inline-flex items-center gap-1 shrink-0"
        >
          <span>打开全局审计日志</span>
          <RightOutlined className="text-[10px]" />
        </button>
      </div>
    </div>
  );
}
