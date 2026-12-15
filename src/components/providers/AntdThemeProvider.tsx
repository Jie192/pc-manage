import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleProvider } from '@ant-design/cssinjs';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { useAppStore } from '@/stores/useAppStore';
import { createAntdTheme } from '@/theme/antdTheme';
import { registerNotificationApi } from '@/services/feedback';

function AntdFeedbackBridge() {
  const { notification } = AntdApp.useApp();

  useEffect(() => {
    registerNotificationApi(notification);
    return () => registerNotificationApi(null);
  }, [notification]);

  return null;
}

export function AntdThemeProvider({ children }: { children: ReactNode }) {
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const themeConfig = useMemo(
    () => createAntdTheme(resolvedTheme, reducedMotion),
    [resolvedTheme, reducedMotion]
  );

  return (
    <StyleProvider layer>
      <ConfigProvider
        locale={zhCN}
        theme={themeConfig}
        button={{ autoInsertSpace: false }}
        modal={{
          classNames: {
            container: 'pc-antd-glass-modal',
            mask: 'pc-antd-glass-mask',
          },
        }}
        tooltip={{
          classNames: {
            container: 'pc-antd-glass-tooltip',
          },
        }}
        popover={{
          classNames: {
            container: 'pc-antd-glass-popover',
          },
        }}
      >
        <AntdApp
          className="h-full"
          notification={{
            placement: 'bottomRight',
            bottom: 16,
            maxCount: 4,
          }}
        >
          <AntdFeedbackBridge />
          {children}
        </AntdApp>
      </ConfigProvider>
    </StyleProvider>
  );
}
