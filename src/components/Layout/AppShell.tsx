import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { PanelLeftClose } from 'lucide-react';
import { FEATURE_MODULES, getModuleById } from '@/modules/registry';
import { useAppStore } from '@/stores/useAppStore';
import { useDiskStore } from '@/modules/disk/useDiskStore';
import { useCleanerStore } from '@/modules/cleaner/useCleanerStore';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ModuleErrorBoundary } from '@/components/ui/ErrorBoundary';
import { ToastRegion } from '@/components/ui/ToastRegion';
import { HoverTooltip } from '@/components/ui/InfoTooltip';
import { WindowTitlebar } from '@/components/Layout/WindowTitlebar';
import { isTauriRuntime } from '@/services/ipc';
import { formatBytes } from '@/utils/format';
import type { ThemeMode } from '@/types';

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Sliding Liquid Glass droplet state for sidebar active indicator
  const navRef = useRef<HTMLElement | null>(null);
  const navBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [droplet, setDroplet] = useState<{ top: number; height: number; ready: boolean }>({
    top: 0,
    height: 38,
    ready: false,
  });
  const [sliding, setSliding] = useState(false);
  const prevModuleRef = useRef<string | null>(null);

  const activeModuleId = useAppStore((s) => s.activeModule);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const themeMode = useAppStore((s) => s.themeMode);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const runtime = useAppStore((s) => s.runtime);
  const selfMemoryBytes = useAppStore((s) => s.selfMemoryBytes);
  const cleanableBytes = useAppStore((s) => s.cleanableBytes);
  const memoryPercent = useAppStore((s) => s.memoryPercent);
  const diskScanning = useDiskStore((s) => s.scanning);
  const cleaning = useCleanerStore((s) => s.cleaning);
  const cleanProgress = useCleanerStore((s) => s.cleanProgress);

  const primaryModules = FEATURE_MODULES.filter((m) => m.section === 'primary');
  const systemModules = FEATURE_MODULES.filter((m) => m.section === 'system');
  const activeModule = getModuleById(activeModuleId);
  const ActiveComponent = activeModule.component;

  const measureDroplet = useCallback(() => {
    const navEl = navRef.current;
    const btnEl = navBtnRefs.current[activeModuleId];
    if (!navEl || !btnEl) return;
    const navRect = navEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    setDroplet({
      top: btnRect.top - navRect.top,
      height: btnRect.height,
      ready: true,
    });
  }, [activeModuleId]);

  useLayoutEffect(() => {
    if (!sidebarOpen) return;
    measureDroplet();
    if (prevModuleRef.current !== null && prevModuleRef.current !== activeModuleId) {
      setSliding(true);
      const timer = window.setTimeout(() => setSliding(false), 320);
      prevModuleRef.current = activeModuleId;
      return () => window.clearTimeout(timer);
    }
    prevModuleRef.current = activeModuleId;
  }, [activeModuleId, sidebarOpen, measureDroplet]);

  useEffect(() => {
    const onResize = () => measureDroplet();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measureDroplet]);

  const handleBrandDoubleClick = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().toggleMaximize().catch(() => {});
  };

  const themeOptions: { mode: ThemeMode; label: string }[] = [
    { mode: 'system', label: '自动' },
    { mode: 'dark', label: '暗夜' },
    { mode: 'light', label: '晨雾' },
  ];

  const renderBadge = (id: string) => {
    if (id === 'disk' && diskScanning) {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full pc-badge-brand tabular">
          扫描中
        </span>
      );
    }
    if (id === 'cleaner' && cleaning) {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full pc-badge-brand tabular">
          {Math.round(cleanProgress?.percent ?? 0)}%
        </span>
      );
    }
    if (id === 'cleaner' && cleanableBytes >= 10 * 1024 * 1024) {
      return (
        <span className="text-xs px-2 py-0.5 rounded-full pc-badge-safe tabular">
          {formatBytes(cleanableBytes, 0)}
        </span>
      );
    }
    if (id === 'memory' && memoryPercent > 0) {
      return (
        <span
          className="text-xs font-mono font-semibold tabular"
          style={{
            color:
              memoryPercent >= 85
                ? 'var(--pc-danger)'
                : memoryPercent >= 70
                  ? 'var(--pc-caution)'
                  : 'var(--pc-safe)',
          }}
        >
          {Math.round(memoryPercent)}%
        </span>
      );
    }
    return null;
  };

  return (
    <div className="pc-window-shell pc-ambient-canvas relative h-screen w-full overflow-hidden flex flex-col md:flex-row">
      {/* Continuous Full-bleed Ambient Nebula */}
      <div className="pc-ambient-nebula" aria-hidden="true" />

      {/* Left Column (Desktop): Floating Liquid Glass Sidebar extending all the way to the top */}
      {sidebarOpen && (
        <div className="relative z-20 hidden md:flex shrink-0 pl-3 py-3">
          <aside className="pc-glass pc-glass--regular w-[var(--sidebar-w)] rounded-[14px] overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3.5 flex flex-col justify-between gap-4">
              <div className="space-y-5">
                {/* Brand Header (window-draggable) + Collapse Sidebar */}
                <div
                  data-tauri-drag-region
                  onDoubleClick={handleBrandDoubleClick}
                  className="flex items-center justify-between gap-2 px-2 py-0.5 select-none"
                >
                  <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
                    <img
                      src="/app-icon.png"
                      alt="PC Manage"
                      draggable={false}
                      className="w-9 h-9 shrink-0 select-none"
                      style={{
                        filter: 'drop-shadow(0 3px 8px rgba(79, 70, 229, 0.28))',
                      }}
                    />
                    <div data-tauri-drag-region className="min-w-0">
                      <div
                        data-tauri-drag-region
                        className="text-[15px] font-semibold tracking-tight leading-tight truncate"
                      >
                        PC Manage
                      </div>
                      <div data-tauri-drag-region className="text-xs pc-text-muted truncate">
                        系统与存储管家
                      </div>
                    </div>
                  </div>
                  <HoverTooltip content="隐藏侧边栏" placement="bottom">
                    <button
                      type="button"
                      aria-label="隐藏侧边栏"
                      onClick={() => setSidebarOpen(false)}
                      className="pc-glass-btn w-7 h-7 rounded-full inline-flex items-center justify-center pc-text-muted hover:text-[var(--pc-text)] shrink-0"
                    >
                      <PanelLeftClose className="w-4 h-4" />
                    </button>
                  </HoverTooltip>
                </div>

                {/* Grouped Navigation with Sliding Liquid Glass Droplet */}
                <nav ref={navRef} className="relative space-y-4" aria-label="主导航">
                  {droplet.ready && (
                    <div
                      aria-hidden="true"
                      data-sliding={String(sliding)}
                      className="pc-nav-droplet pc-glass--lens"
                      style={{
                        transform: `translate3d(0, ${droplet.top}px, 0) scaleY(${sliding ? 0.92 : 1}) scaleX(${sliding ? 1.015 : 1})`,
                        height: `${droplet.height}px`,
                      }}
                    />
                  )}

                  <div className="relative z-10 space-y-0.5">
                    <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase pc-text-muted">
                      工作区
                    </div>
                    {primaryModules.map((mod) => {
                      const Icon = mod.icon;
                      const active = mod.id === activeModuleId;
                      return (
                        <button
                          key={mod.id}
                          ref={(el) => {
                            navBtnRefs.current[mod.id] = el;
                          }}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          data-active={String(active)}
                          onClick={() => setActiveModule(mod.id)}
                          className="pc-nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-[12px] text-[14px] text-left min-h-[38px]"
                        >
                          <Icon
                            className="pc-nav-icon w-[17px] h-[17px] shrink-0"
                            strokeWidth={active ? 2.1 : 1.8}
                          />
                          <span className="flex-1 truncate">{mod.label}</span>
                          {renderBadge(mod.id)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative z-10 space-y-0.5">
                    <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase pc-text-muted">
                      偏好
                    </div>
                    {systemModules.map((mod) => {
                      const Icon = mod.icon;
                      const active = mod.id === activeModuleId;
                      return (
                        <button
                          key={mod.id}
                          ref={(el) => {
                            navBtnRefs.current[mod.id] = el;
                          }}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          data-active={String(active)}
                          onClick={() => setActiveModule(mod.id)}
                          className="pc-nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-[12px] text-[14px] text-left min-h-[38px]"
                        >
                          <Icon
                            className="pc-nav-icon w-[17px] h-[17px] shrink-0"
                            strokeWidth={active ? 2.1 : 1.8}
                          />
                          <span className="flex-1 truncate">{mod.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </nav>
              </div>

              {/* Quiet Glass Island Footer */}
              <div className="space-y-2.5 px-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-1.5 text-xs pc-text-muted">
                    <span>外观</span>
                    <span>
                      {themeMode === 'system'
                        ? `跟随系统(${resolvedTheme === 'dark' ? '暗夜' : '晨雾'})`
                        : resolvedTheme === 'dark'
                          ? '玄石暗夜'
                          : '云母晨雾'}
                    </span>
                  </div>
                  <div className="pc-segmented-track grid grid-cols-3 gap-0.5 text-xs">
                    {themeOptions.map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        aria-pressed={themeMode === opt.mode}
                        data-selected={String(themeMode === opt.mode)}
                        onClick={() => setThemeMode(opt.mode)}
                        className="pc-seg-btn py-1 rounded-[8px] text-center"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between px-1.5 pt-2 border-t pc-divider text-xs pc-text-muted">
                  <span>{runtime.isElevated ? '管理员权限' : '标准权限'}</span>
                  <span className="font-mono tabular">
                    自身 {selfMemoryBytes > 0 ? formatBytes(selfMemoryBytes, 1) : '—'}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Right Column: Seamless Top Drag Bar & Window Controls + Main Content */}
      <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <WindowTitlebar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />

        {/* Narrow-Width Floating Nav Bar (< md) */}
        <div className="md:hidden shrink-0 mx-3.5 mb-2 pc-glass pc-glass--regular rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex gap-1 overflow-x-auto whitespace-nowrap">
            {FEATURE_MODULES.map((mod) => (
              <button
                key={mod.id}
                type="button"
                aria-current={mod.id === activeModuleId ? 'page' : undefined}
                data-active={String(mod.id === activeModuleId)}
                onClick={() => setActiveModule(mod.id)}
                className="pc-nav-item-mobile px-2.5 py-1 rounded-lg text-[13px]"
              >
                {mod.shortLabel}
              </button>
            ))}
          </div>
          <div className="pc-segmented-track inline-flex gap-0.5 text-xs shrink-0">
            {themeOptions.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                data-selected={String(themeMode === opt.mode)}
                onClick={() => setThemeMode(opt.mode)}
                className="pc-seg-btn px-2 py-0.5 rounded-[7px]"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Content Pane */}
        <main
          className={`flex-1 min-w-0 min-h-0 px-5 md:px-6 pb-5 pt-0.5 overflow-x-hidden ${
            activeModule.fullHeight
              ? 'flex flex-col overflow-hidden pb-3.5'
              : 'overflow-y-auto'
          }`}
        >
          <ModuleErrorBoundary resetKey={activeModuleId}>
            <ActiveComponent />
          </ModuleErrorBoundary>
        </main>
      </div>

      <ConfirmDialog />
      <ToastRegion />
    </div>
  );
}
