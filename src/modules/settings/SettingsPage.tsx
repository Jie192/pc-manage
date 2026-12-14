import { useEffect, useMemo, useState } from 'react';
import { AutoComplete, Button, Empty, Input, Popconfirm, Select, Space, Tag } from 'antd';
import {
  BgColorsOutlined,
  DeleteOutlined,
  DesktopOutlined,
  ExportOutlined,
  FolderOpenOutlined,
  HistoryOutlined,
  MoonOutlined,
  PlusOutlined,
  PoweroffOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { PageLayout } from '@/components/Layout/PageLayout';
import { SectionCard, SegmentedTabs } from '@/components/ui/Primitives';
import { AuditLogPanel } from '@/components/Audit/AuditLogPanel';
import { useAppStore, type SettingsTab } from '@/stores/useAppStore';
import { useMemoryStore } from '@/modules/memory/useMemoryStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { IconComponent } from '@/modules/types';
import type { ThemeMode } from '@/types';

export function SettingsPage() {
  const {
    settingsTab,
    setSettingsTab,
    themeMode,
    resolvedTheme,
    setThemeMode,
    appSettings,
    updateAppSettings,
    autostartEnabled,
    refreshAutostart,
    openStartupFolder,
    relaunchAsAdmin,
    runtime,
    whitelist,
    refreshWhitelist,
    addWhitelist,
    removeWhitelist,
    pushToast,
  } = useAppStore();

  const snapshot = useMemoryStore((s) => s.snapshot);

  const [entryType, setEntryType] = useState<'path' | 'process'>('path');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    refreshWhitelist();
    refreshAutostart();
  }, [refreshWhitelist, refreshAutostart]);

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
              {a.displayName} <span className="font-mono pc-text-muted">({a.exeName})</span>
            </span>
            <span className="font-mono pc-text-muted shrink-0 tabular">
              {formatBytes(a.privateWorkingSet, 0)}
            </span>
          </div>
        ),
      }));
  }, [snapshot?.apps]);

  const handleAddWhitelist = async () => {
    if (!value.trim()) {
      pushToast('请输入需要保护的路径或进程名', 'caution');
      return;
    }
    try {
      await addWhitelist(entryType, value.trim(), note.trim());
      setValue('');
      setNote('');
    } catch (err) {
      pushToast(formatIpcError(err), 'danger');
    }
  };

  const handlePickWhitelistFolder = async () => {
    try {
      const picked = await ipcInvoke<string | null>('pick_folder', {
        title: '选择要加入保护白名单的文件夹',
        initialDir: value.trim() || undefined,
      });
      if (picked) {
        setValue(picked);
      }
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleOpenDataDir = async () => {
    try {
      await ipcInvoke('open_data_dir');
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleRevealExe = async () => {
    if (!runtime.exePath) return;
    try {
      await ipcInvoke('reveal_in_explorer', { path: runtime.exePath });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleOpenStartupSettings = async () => {
    try {
      await ipcInvoke('open_windows_settings', { uri: 'ms-settings:startupapps' });
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const handleElevate = async () => {
    await relaunchAsAdmin({
      activeModule: 'settings',
      settingsTab,
    });
  };

  const themeCards: { mode: ThemeMode; title: string; desc: string; icon: IconComponent }[] = [
    {
      mode: 'system',
      title: `跟随系统 (当前: ${resolvedTheme === 'dark' ? '深色' : '浅色'})`,
      desc: '自动响应 Windows 深浅色切换，原生窗口标题栏同步变化',
      icon: DesktopOutlined,
    },
    {
      mode: 'dark',
      title: '深色模式 (Dark)',
      desc: '微冷石墨 4 层海拔底色 + 星云靛紫柔光选中态，久看不累眼',
      icon: MoonOutlined,
    },
    {
      mode: 'light',
      title: '浅色模式 (Light)',
      desc: 'Windows 11 云母浅灰底色 + 纯白卡片 + 沉稳星云靛强调色',
      icon: SunOutlined,
    },
  ];

  return (
    <PageLayout
      header={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="pc-page-title m-0">设置与安全</h1>
            <p className="text-[13px] pc-text-sec mt-0.5 mb-0 truncate">
              开机自启与托盘守护 · 外观主题 · 保护白名单 · 全局审计日志
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedTabs<SettingsTab>
              value={settingsTab}
              onChange={setSettingsTab}
              options={[
                {
                  value: 'general',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <BgColorsOutlined />
                      <span>常规与外观</span>
                    </span>
                  ),
                },
                {
                  value: 'whitelist',
                  label: (
                    <span className="inline-flex items-center gap-1.5 tabular">
                      <SafetyOutlined />
                      <span>保护白名单{whitelist.length > 0 ? ` (${whitelist.length})` : ''}</span>
                    </span>
                  ),
                },
                {
                  value: 'audit',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <HistoryOutlined />
                      <span>审计日志</span>
                    </span>
                  ),
                },
              ]}
            />

            {!runtime.isElevated ? (
              <Button icon={<SafetyCertificateOutlined />} onClick={handleElevate}>
                以管理员重启
              </Button>
            ) : (
              <Tag
                variant="outlined"
                icon={<SafetyCertificateOutlined />}
                className="m-0 px-3 py-1 rounded-full text-xs font-medium"
                style={{
                  color: 'var(--pc-safe)',
                  backgroundColor: 'var(--pc-safe-bg)',
                  borderColor: 'var(--pc-safe-border)',
                }}
              >
                管理员已授权
              </Tag>
            )}
          </div>
        </div>
      }
    >
      {settingsTab === 'general' && (
        <>
          {/* Startup & Background Guardian Controls (Prominent & Transparent) */}
          <SectionCard
            title="开机自启与后台守护"
            subtitle="所有系统启动项与托盘驻留行为均公开可控，随时一键开启或关闭"
          >
            <div className="divide-y pc-divider text-[13px]">
              {/* Row 1: Startup Autostart (100% Zero-AV-Risk Read-Only Status + Native OS Controls) */}
              <div className="pb-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <PoweroffOutlined style={{ color: 'var(--pc-brand-text)' }} />
                    <span className="font-semibold text-[14px]">开机自动启动</span>
                    <Tag
                      variant="outlined"
                      className="m-0 rounded-full text-xs font-medium px-2 leading-[18px]"
                      style={
                        autostartEnabled
                          ? {
                              color: 'var(--pc-safe)',
                              backgroundColor: 'var(--pc-safe-bg)',
                              borderColor: 'var(--pc-safe-border)',
                            }
                          : {
                              color: 'var(--pc-text-muted)',
                              backgroundColor: 'var(--pc-bg-elevated)',
                              borderColor: 'var(--pc-border)',
                            }
                      }
                    >
                      {autostartEnabled ? '已配置启动快捷方式' : '未配置（纯手动托管）'}
                    </Tag>
                    <Button
                      type="text"
                      size="small"
                      icon={<ReloadOutlined />}
                      aria-label="刷新开机自启状态"
                      onClick={refreshAutostart}
                    />
                  </div>
                  <p className="text-xs pc-text-sec m-0 leading-relaxed">
                    为彻底零风控，本软件绝不私自修改注册表或写入启动项。如需开机自启，点击「定位主程序」创建快捷方式放入「启动文件夹」即可（在快捷方式目标末尾加 <code>--minimized</code> 可开机静默进托盘，删除即关闭）。
                  </p>
                </div>
                <Space wrap size={6} className="shrink-0">
                  <Button size="small" icon={<FolderOpenOutlined />} onClick={openStartupFolder}>
                    打开启动文件夹
                  </Button>
                  {runtime.exePath && (
                    <Button size="small" icon={<DesktopOutlined />} onClick={handleRevealExe}>
                      定位主程序
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<ExportOutlined />}
                    onClick={handleOpenStartupSettings}
                  >
                    系统启动设置
                  </Button>
                </Space>
              </div>

              {/* Row 2: Close Button Behavior */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="font-medium text-[14px]">点击右上角关闭按钮 (×) 时</div>
                  <p className="text-xs pc-text-sec m-0">
                    最小化到系统托盘可保持自动化内存规则与 5 分钟上涨监测持续运行（并自动回收自身工作集）
                  </p>
                </div>
                <SegmentedTabs<'tray' | 'exit'>
                  size="small"
                  value={appSettings.closeToTray ? 'tray' : 'exit'}
                  onChange={(val) => {
                    const closeToTray = val === 'tray';
                    updateAppSettings({ closeToTray });
                    pushToast(
                      closeToTray
                        ? '关闭窗口时将最小化到系统托盘'
                        : '关闭窗口时将直接退出程序',
                      'brand'
                    );
                  }}
                  options={[
                    { value: 'tray', label: '最小化到托盘' },
                    { value: 'exit', label: '直接退出程序' },
                  ]}
                />
              </div>

              {/* Row 3: Telemetry Sample Interval */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="font-medium text-[14px]">后台遥测采样间隔</div>
                  <p className="text-xs pc-text-sec m-0">
                    控制 CPU、内存与网络实时速率的刷新频率（立即生效，无需重启）
                  </p>
                </div>
                <SegmentedTabs<'1000' | '2000' | '5000'>
                  size="small"
                  value={
                    appSettings.memorySampleIntervalMs >= 5000
                      ? '5000'
                      : appSettings.memorySampleIntervalMs >= 2000
                        ? '2000'
                        : '1000'
                  }
                  onChange={(val) => {
                    const ms = Number(val);
                    updateAppSettings({ memorySampleIntervalMs: ms });
                    pushToast(`后台采样间隔已切换为 ${ms / 1000} 秒`, 'safe');
                  }}
                  options={[
                    { value: '1000', label: '1 秒（实时）' },
                    { value: '2000', label: '2 秒（均衡）' },
                    { value: '5000', label: '5 秒（省电）' },
                  ]}
                />
              </div>

              {/* Row 4: Local Data Directory */}
              <div className="pt-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="font-medium text-[14px]">本地配置与数据库目录</div>
                  <p className="text-xs font-mono pc-text-muted m-0 truncate" title={runtime.dataDir ?? undefined}>
                    {runtime.dataDir || '%LOCALAPPDATA%\\PCManage'}
                  </p>
                </div>
                <Button size="small" icon={<FolderOpenOutlined />} onClick={handleOpenDataDir}>
                  打开数据目录
                </Button>
              </div>
            </div>
          </SectionCard>

          {/* Three-State Appearance Picker */}
          <SectionCard
            title="主题与外观模式"
            subtitle="偏好会自动保存到本地，支持随时恢复「跟随系统」"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-[13px]">
              {themeCards.map((card) => {
                const Icon = card.icon;
                const selected = themeMode === card.mode;
                return (
                  <button
                    key={card.mode}
                    type="button"
                    data-selected={String(selected)}
                    onClick={() => setThemeMode(card.mode)}
                    className="rounded-xl p-4 text-left space-y-1.5 border transition-colors"
                    style={{
                      borderColor: selected ? 'var(--pc-brand-soft-border)' : 'var(--pc-border)',
                      background: selected ? 'var(--pc-brand-soft-bg)' : 'var(--pc-bg-elevated)',
                    }}
                  >
                    <div className="flex items-center gap-2 font-semibold text-[15px]">
                      <Icon className="shrink-0" />
                      <span>{card.title}</span>
                    </div>
                    <p className="pc-text-sec leading-relaxed font-normal m-0">{card.desc}</p>
                  </button>
                );
              })}
            </div>
          </SectionCard>

          {/* Permission & Runtime Info (single elevate action lives in page header) */}
          <SectionCard title="权限与运行信息">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <SafetyCertificateOutlined
                  className="text-[15px]"
                  style={{ color: runtime.isElevated ? 'var(--pc-safe)' : 'var(--pc-brand)' }}
                />
                <span className="font-medium text-[13px]">
                  当前运行权限：
                  {runtime.isElevated ? '管理员模式 (UAC 已授权)' : '标准用户模式 (最小权限)'}
                </span>
              </div>
              <p className="pc-text-sec m-0 leading-relaxed">
                PC Manage v{runtime.appVersion} · PID {runtime.selfPid || '—'} ·
                遵循最小权限原则，仅在执行进阶系统清理（休眠文件 / DISM / 更新缓存）时需通过右上角「以管理员重启」按需提权，提权后将自动恢复到您当前所在页面。
              </p>
            </div>
          </SectionCard>
        </>
      )}

      {settingsTab === 'whitelist' && (
        <SectionCard
          title="安全保护白名单"
          subtitle="白名单中的目录/文件永不被清理或查重删除；白名单中的进程不会被自动或一键内存修剪"
        >
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Select<'path' | 'process'>
              value={entryType}
              onChange={(next) => {
                setEntryType(next);
                setValue('');
              }}
              className="w-40"
              options={[
                { value: 'path', label: '保护路径 / 目录' },
                { value: 'process', label: '保护进程名 (.exe)' },
              ]}
            />
            {entryType === 'path' ? (
              <>
                <Input
                  allowClear
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onPressEnter={handleAddWhitelist}
                  placeholder="例如 D:\ImportantWork"
                  className="flex-1 min-w-[200px] font-mono"
                />
                <Button icon={<FolderOpenOutlined />} onClick={handlePickWhitelistFolder}>
                  浏览…
                </Button>
              </>
            ) : (
              <AutoComplete
                value={value}
                onChange={setValue}
                options={runningProcessOptions}
                filterOption={(inputVal, option) =>
                  String(option?.value ?? '')
                    .toLowerCase()
                    .includes(inputVal.trim().toLowerCase())
                }
                placeholder="选择运行中进程，或手输如 obs64.exe"
                className="flex-1 min-w-[200px] font-mono"
                allowClear
              />
            )}
            <Input
              allowClear
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onPressEnter={handleAddWhitelist}
              placeholder="备注（可选）"
              className="w-40"
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAddWhitelist}>
              添加保护
            </Button>
          </div>

          <div className="divide-y pc-divider text-[13px]">
            {whitelist.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="当前暂无自定义白名单（系统关键路径与关键系统进程已默认硬编码保护）"
              />
            ) : (
              whitelist.map((item) => (
                <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag
                      variant="outlined"
                      className="m-0 rounded text-xs shrink-0"
                      style={{
                        color: 'var(--pc-safe)',
                        backgroundColor: 'var(--pc-safe-bg)',
                        borderColor: 'var(--pc-safe-border)',
                      }}
                    >
                      {item.entryType === 'path' ? '路径' : '进程'}
                    </Tag>
                    <span className="font-mono truncate">{item.value}</span>
                    {item.note && <span className="pc-text-muted truncate">({item.note})</span>}
                  </div>
                  <Popconfirm
                    title="确定移除该保护白名单？"
                    description={item.value}
                    okText="移除"
                    cancelText="取消"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => removeWhitelist(item.id)}
                  >
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      title="移除白名单"
                      aria-label="移除白名单"
                    />
                  </Popconfirm>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      )}

      {settingsTab === 'audit' && <AuditLogPanel />}
    </PageLayout>
  );
}
