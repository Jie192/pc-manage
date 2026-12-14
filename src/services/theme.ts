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

export function syncDocumentThemeAttr(resolved: 'dark' | 'light') {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
  }
}

function waitNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      resolve();
    }
  });
}

/**
 * Apply theme mode via <meta name="color-scheme">, html[data-theme], AND synchronize
 * Windows native titlebar / Mica theme in Tauri.
 * Note: In Tauri WebView2, `win.setTheme(null)` must complete BEFORE reading
 * `matchMedia('(prefers-color-scheme: dark)')` when switching from dark/light back to system,
 * otherwise WebView2 still reports the previously forced theme.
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

  if (isTauriRuntime()) {
    try {
      const win = getCurrentWindow();
      await win.setTheme(mode === 'system' ? null : mode);
      await ipcInvoke('sync_window_material_theme', {
        dark: mode === 'system' ? null : mode === 'dark',
      }).catch(() => {});
      if (mode === 'system') {
        // Give WebView2 one paint frame to propagate OS prefers-color-scheme after setTheme(null)
        await waitNextFrame();
      }
    } catch {
      // Fallback gracefully if platform cannot override titlebar theme
    }
  }

  const resolved = getResolvedTheme(mode);
  syncDocumentThemeAttr(resolved);
  return resolved;
}
