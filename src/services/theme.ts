import { getCurrentWindow } from '@tauri-apps/api/window';
import { ipcInvoke, isTauriRuntime } from '@/services/ipc';
import type { ThemeMode } from '@/types';

const STORAGE_KEY = 'pc-manage-theme';

export function loadStoredThemeMode(): ThemeMode {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // Ignore storage restriction errors
  }
  return 'system';
}

export function getResolvedTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'dark' || mode === 'light') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

/**
 * Apply theme mode via <meta name="color-scheme"> (which CSS :root:has maps to color-scheme
 * and light-dark() tokens) AND synchronize Windows native titlebar theme in Tauri.
 */
export async function applyThemeMode(mode: ThemeMode): Promise<'dark' | 'light'> {
  const metaContent = mode === 'system' ? 'light dark' : mode;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', metaContent);
  }

  try {
    if (mode === 'system') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // Theme still applies in-memory even if persistence fails
  }

  const resolved = getResolvedTheme(mode);

  if (isTauriRuntime()) {
    try {
      const win = getCurrentWindow();
      await win.setTheme(mode === 'system' ? null : mode);
      await ipcInvoke('sync_window_material_theme', {
        dark: mode === 'system' ? null : mode === 'dark',
      }).catch(() => {});
    } catch {
      // Fallback gracefully if platform cannot override titlebar theme
    }
  }

  return resolved;
}
