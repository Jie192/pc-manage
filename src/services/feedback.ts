import type { NotificationInstance } from 'antd/es/notification/interface';

export type FeedbackTone = 'brand' | 'safe' | 'caution' | 'danger';

let notificationApi: NotificationInstance | null = null;

export function registerNotificationApi(api: NotificationInstance | null) {
  notificationApi = api;
}

const TONE_DOT_COLOR: Record<FeedbackTone, string> = {
  brand: 'var(--pc-brand)',
  safe: 'var(--pc-safe)',
  caution: 'var(--pc-caution)',
  danger: 'var(--pc-danger)',
};

const TONE_BORDER_COLOR: Record<FeedbackTone, string> = {
  brand: 'var(--pc-brand-soft-border)',
  safe: 'var(--pc-safe-border)',
  caution: 'var(--pc-caution-border)',
  danger: 'var(--pc-danger-border)',
};

/**
 * Dispatch a Liquid Glass Ant Design notification from anywhere
 * (React components, Zustand stores, or Tauri event listeners).
 */
export function dispatchNotification(message: string, tone: FeedbackTone = 'brand') {
  if (!notificationApi) return;
  notificationApi.open({
    title: message,
    duration: 4.2,
    pauseOnHover: true,
    placement: 'bottomRight',
    className: 'pc-antd-glass-notice',
    style: {
      borderColor: TONE_BORDER_COLOR[tone],
      padding: '12px 16px',
      width: 360,
    },
    icon: null,
    classNames: {
      title: 'pc-antd-notice-title',
    },
    props: {
      'data-testid': `notice-${tone}`,
    },
    // Inject semantic tone color CSS var for the leading status dot rendered via ::before
    styles: {
      root: {
        ['--pc-notice-dot' as string]: TONE_DOT_COLOR[tone],
      },
    },
  });
}
