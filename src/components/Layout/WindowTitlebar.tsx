import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  BorderOutlined,
  CloseOutlined,
  MenuUnfoldOutlined,
  MinusOutlined,
  SwitcherOutlined,
} from '@ant-design/icons';
import { isTauriRuntime } from '@/services/ipc';
import { HoverTooltip } from '@/components/ui/InfoTooltip';

/**
 * Seamless frameless top drag bar matching the clean Windows desktop layout:
 * - Zero boxy glass frame or divider line; sits directly on the unified canvas
 * - Optional subtle sidebar-reopen icon on the left when sidebar is collapsed
 * - Flat, crisp Windows-style Minimize / Maximize / Close controls flush at top-right
 */
export function WindowTitlebar({
  sidebarOpen,
  onToggleSidebar,
}: {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    let active = true;

    const syncMax = async () => {
      try {
        const isMax = await win.isMaximized();
        if (active) {
          setMaximized(isMax);
          document.documentElement.dataset.maximized = String(isMax);
        }
      } catch {
        // ignore
      }
    };
    syncMax();

    const unlistenPromise = win.onResized(() => {
      syncMax();
    });

    return () => {
      active = false;
      unlistenPromise.then((fn) => fn());
    };
  }, []);

  const handleMinimize = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().minimize().catch(() => {});
  };

  const handleToggleMaximize = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().toggleMaximize().catch(() => {});
  };

  const handleClose = async () => {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().close().catch(() => {});
  };

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="h-9 w-full shrink-0 flex items-center justify-between select-none relative z-20"
    >
      {/* Left: subtle reopen-sidebar trigger only when sidebar is collapsed */}
      <div className="flex items-center pl-3">
        {!sidebarOpen && (
          <HoverTooltip content="显示侧边栏" placement="bottom">
            <button
              type="button"
              aria-label="显示侧边栏"
              onClick={onToggleSidebar}
              className="hidden md:inline-flex w-8 h-7 rounded-md items-center justify-center pc-text-sec hover:bg-[var(--pc-bg-hover)] hover:text-[var(--pc-text)] transition-colors text-[15px]"
            >
              <MenuUnfoldOutlined />
            </button>
          </HoverTooltip>
        )}
      </div>

      {/* Center drag strip */}
      <div data-tauri-drag-region className="flex-1 h-full" />

      {/* Right: clean flat Windows-style window controls (no pill capsule) */}
      <div className="flex items-center h-full">
        <button
          type="button"
          aria-label="最小化"
          onClick={handleMinimize}
          className="w-11 h-9 inline-flex items-center justify-center pc-text-sec hover:bg-[var(--pc-bg-hover)] hover:text-[var(--pc-text)] transition-colors text-xs"
        >
          <MinusOutlined />
        </button>
        <button
          type="button"
          aria-label={maximized ? '向下还原' : '最大化'}
          onClick={handleToggleMaximize}
          className="w-11 h-9 inline-flex items-center justify-center pc-text-sec hover:bg-[var(--pc-bg-hover)] hover:text-[var(--pc-text)] transition-colors text-xs"
        >
          {maximized ? <SwitcherOutlined /> : <BorderOutlined />}
        </button>
        <button
          type="button"
          aria-label="关闭窗口"
          onClick={handleClose}
          className="w-11 h-9 inline-flex items-center justify-center pc-text-sec hover:bg-[#E81123] hover:text-white transition-colors text-xs"
        >
          <CloseOutlined />
        </button>
      </div>
    </div>
  );
}
