import { useEffect, useState } from 'react';
import { Monitor, Moon, Plus, Shield, Sun, Trash2 } from 'lucide-react';
import { SectionCard } from '@/components/ui/Primitives';
import { useAppStore } from '@/stores/useAppStore';
import { formatIpcError, ipcInvoke } from '@/services/ipc';
import type { ThemeMode } from '@/types';

export function SettingsPage() {
  const {
    themeMode,
    resolvedTheme,
    setThemeMode,
    runtime,
    whitelist,
    refreshWhitelist,
    addWhitelist,
    removeWhitelist,
    pushToast,
  } = useAppStore();

  const [entryType, setEntryType] = useState<'path' | 'process'>('path');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    refreshWhitelist();
  }, [refreshWhitelist]);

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

  const handleElevate = async () => {
    try {
      await ipcInvoke('request_admin_relaunch');
    } catch (err) {
      pushToast(formatIpcError(err), 'caution');
    }
  };

  const themeCards: { mode: ThemeMode; title: string; desc: string; icon: typeof Monitor }[] = [
    {
      mode: 'system',
      title: `跟随系统 (当前: ${resolvedTheme === 'dark' ? '玄石暗夜' : '云母晨雾'})`,
      desc: '自动响应 Windows 深浅色切换，原生窗口标题栏同步变化',
      icon: Monitor,
    },
    {
      mode: 'dark',
      title: '玄石暗夜 (Dark)',
      desc: '微冷石墨 4 层海拔底色 + 星云靛紫柔光选中态，久看不累眼',
      icon: Moon,
    },
    {
      mode: 'light',
      title: '云母晨雾 (Light)',
      desc: 'Windows 11 云母浅灰底色 + 纯白卡片 + 沉稳星云靛强调色',
      icon: Sun,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="pc-page-title">外观、安全白名单与系统设置</h1>
          <p className="text-[13px] pc-text-sec mt-0.5">
            星云靛紫视觉体系 · 三态主题持久化 · 清理与内存修剪保护白名单管理
          </p>
        </div>
        {!runtime.isElevated ? (
          <button
            type="button"
            onClick={handleElevate}
            className="px-3.5 py-2 rounded-lg text-[13px] pc-btn-ghost flex items-center gap-1.5"
          >
            <Shield className="w-4 h-4" />
            以管理员重启
          </button>
        ) : (
          <span className="px-3 py-1 rounded-full text-xs font-medium pc-badge-safe inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            管理员已授权
          </span>
        )}
      </div>

      {/* Three-State Appearance Picker */}
      <SectionCard title="主题与外观模式" subtitle="偏好会自动保存到本地，支持随时恢复「跟随系统」">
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
                className="pc-seg-btn rounded-xl p-4 text-left space-y-1.5 border"
                style={{
                  borderColor: selected ? 'var(--pc-brand-soft-border)' : 'var(--pc-border)',
                  background: selected ? 'var(--pc-brand-soft-bg)' : 'var(--pc-bg-elevated)',
                }}
              >
                <div className="flex items-center gap-2 font-semibold text-[15px]">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{card.title}</span>
                </div>
                <p className="pc-text-sec leading-relaxed font-normal">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Whitelist Manager */}
      <SectionCard
        title="安全保护白名单"
        subtitle="白名单中的目录/文件永不被清理或查重删除；白名单中的进程不会被自动/一键内存修剪"
      >
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select
            value={entryType}
            onChange={(e) => setEntryType(e.target.value as 'path' | 'process')}
            className="px-3 py-2 rounded-lg pc-elevated outline-none"
          >
            <option value="path">保护路径 / 目录</option>
            <option value="process">保护进程名 (.exe)</option>
          </select>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={entryType === 'path' ? '例如 D:\\ImportantWork' : '例如 obs64.exe'}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-lg pc-elevated font-mono outline-none"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="备注（可选）"
            className="w-44 px-3 py-2 rounded-lg pc-elevated outline-none"
          />
          <button
            type="button"
            onClick={handleAddWhitelist}
            className="px-3.5 py-2 rounded-lg pc-btn-primary flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            添加保护
          </button>
        </div>

        <div className="divide-y pc-divider text-[13px]">
          {whitelist.length === 0 ? (
            <div className="py-5 text-center pc-text-muted">
              当前暂无自定义白名单（系统关键路径与关键系统进程已默认硬编码保护）
            </div>
          ) : (
            whitelist.map((item) => (
              <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded pc-badge-safe shrink-0">
                    {item.entryType === 'path' ? '路径' : '进程'}
                  </span>
                  <span className="font-mono truncate">{item.value}</span>
                  {item.note && <span className="pc-text-muted truncate">({item.note})</span>}
                </div>
                <button
                  type="button"
                  onClick={() => removeWhitelist(item.id)}
                  className="p-1 rounded pc-text-muted hover:text-[var(--pc-danger)]"
                  title="移除白名单"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </SectionCard>

      {/* Permission & Runtime Info */}
      <SectionCard title="权限与运行信息">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4" style={{ color: 'var(--pc-brand)' }} />
              <span className="font-medium">
                当前运行权限：{runtime.isElevated ? '管理员模式 (UAC 已授权)' : '标准用户模式 (最小权限)'}
              </span>
            </div>
            <p className="pc-text-sec">
              PC Manage v{runtime.appVersion} · PID {runtime.selfPid || '—'} · 仅在需要深度系统清理时才按需提权
            </p>
          </div>
          {!runtime.isElevated && (
            <button type="button" onClick={handleElevate} className="px-3 py-1.5 rounded-lg pc-btn-ghost">
              以管理员重新启动
            </button>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
