import { theme, type ThemeConfig } from 'antd';

/**
 * Ant Design v6 Indigo Mist (星云靛紫) dual-theme configuration.
 * Uses concrete hex/rgba colors derived from `resolvedTheme` so Antd's color engine
 * and CSS variable compiler work seamlessly without `light-dark()` parsing issues.
 */
export function createAntdTheme(
  resolvedTheme: 'dark' | 'light',
  reducedMotion: boolean
): ThemeConfig {
  const isDark = resolvedTheme === 'dark';

  return {
    algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: isDark ? '#5B54F0' : '#4F46E5',
      colorPrimaryHover: isDark ? '#6D66F6' : '#4338CA',
      colorPrimaryActive: isDark ? '#4F46E5' : '#3730A3',
      colorLink: isDark ? '#A5B4FC' : '#4338CA',
      colorLinkHover: isDark ? '#C7D2FE' : '#4F46E5',

      colorSuccess: isDark ? '#34D399' : '#047857',
      colorWarning: isDark ? '#FBBF24' : '#B45309',
      colorError: isDark ? '#FB7185' : '#BE123C',
      colorInfo: isDark ? '#38BDF8' : '#0369A1',

      colorText: isDark ? '#F5F5F7' : '#1D1D1F',
      colorTextSecondary: isDark ? '#AAB1BF' : '#434A57',
      colorTextTertiary: isDark ? '#8E95A6' : '#5E6675',
      colorTextQuaternary: isDark ? '#6B7280' : '#8E95A6',

      colorBgBase: isDark ? '#0A0C12' : '#F2F4F8',
      colorBgLayout: 'transparent',
      colorBgContainer: isDark ? 'rgba(24, 27, 36, 0.90)' : 'rgba(255, 255, 255, 0.92)',
      colorBgElevated: isDark ? '#1D212E' : '#FFFFFF',
      colorFillSecondary: isDark ? 'rgba(255, 255, 255, 0.068)' : 'rgba(118, 118, 128, 0.085)',
      colorFillTertiary: isDark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(118, 118, 128, 0.055)',
      colorFillQuaternary: isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(118, 118, 128, 0.032)',

      colorBorder: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(60, 60, 67, 0.14)',
      colorBorderSecondary: isDark ? 'rgba(255, 255, 255, 0.075)' : 'rgba(60, 60, 67, 0.075)',
      colorSplit: isDark ? 'rgba(255, 255, 255, 0.075)' : 'rgba(60, 60, 67, 0.075)',

      fontFamily:
        '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif',
      fontSize: 13,
      borderRadius: 8,
      borderRadiusLG: 16,
      borderRadiusSM: 6,
      controlHeight: 34,
      controlHeightSM: 28,
      motion: !reducedMotion,
    },
    components: {
      Button: {
        borderRadius: 8,
        borderRadiusSM: 6,
        fontWeight: 500,
        primaryShadow: isDark
          ? '0 2px 10px rgba(91, 84, 240, 0.36)'
          : '0 2px 10px rgba(79, 70, 229, 0.26)',
        defaultBg: isDark ? 'rgba(255, 255, 255, 0.068)' : 'rgba(255, 255, 255, 0.78)',
        defaultHoverBg: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.96)',
        defaultBorderColor: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(60, 60, 67, 0.14)',
        defaultHoverBorderColor: isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(60, 60, 67, 0.22)',
      },
      Card: {
        borderRadiusLG: 16,
        colorBgContainer: isDark ? 'rgba(24, 27, 36, 0.90)' : 'rgba(255, 255, 255, 0.92)',
        colorBorderSecondary: isDark ? 'rgba(255, 255, 255, 0.095)' : 'rgba(60, 60, 67, 0.10)',
        boxShadowTertiary: isDark
          ? 'inset 0 0.5px 0 rgba(255, 255, 255, 0.075), 0 4px 12px rgba(0, 0, 0, 0.26)'
          : '0 1px 3px rgba(15, 23, 42, 0.045), 0 6px 16px rgba(15, 23, 42, 0.03)',
      },
      Segmented: {
        trackBg: isDark ? 'rgba(255, 255, 255, 0.095)' : 'rgba(118, 118, 128, 0.12)',
        itemSelectedBg: isDark ? 'rgba(255, 255, 255, 0.17)' : 'rgba(255, 255, 255, 0.94)',
        itemColor: isDark ? '#AAB1BF' : '#434A57',
        itemHoverColor: isDark ? '#F5F5F7' : '#1D1D1F',
        itemSelectedColor: isDark ? '#F5F5F7' : '#1D1D1F',
        borderRadius: 10,
        borderRadiusSM: 8,
        borderRadiusXS: 6,
        trackPadding: 3,
      },
      Switch: {
        colorPrimary: isDark ? '#30D158' : '#34C759',
        colorPrimaryHover: isDark ? '#34D960' : '#2EB850',
        colorTextQuaternary: isDark ? '#39393D' : '#D1D1D6',
      },
      Input: {
        borderRadius: 9,
        colorBgContainer: isDark ? 'rgba(255, 255, 255, 0.068)' : 'rgba(118, 118, 128, 0.085)',
        hoverBg: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(118, 118, 128, 0.11)',
        activeBg: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(255, 255, 255, 0.92)',
      },
      InputNumber: {
        borderRadius: 9,
        colorBgContainer: isDark ? 'rgba(255, 255, 255, 0.068)' : 'rgba(118, 118, 128, 0.085)',
      },
      Select: {
        borderRadius: 9,
        colorBgContainer: isDark ? 'rgba(255, 255, 255, 0.068)' : 'rgba(118, 118, 128, 0.085)',
        colorBgElevated: isDark ? '#1B1F2C' : '#FFFFFF',
        optionSelectedBg: isDark ? 'rgba(129, 140, 248, 0.20)' : 'rgba(79, 70, 229, 0.10)',
      },
      Table: {
        colorBgContainer: 'transparent',
        headerBg: isDark ? '#181B25' : '#F6F7FB',
        headerSortActiveBg: isDark ? '#212536' : '#ECEEF7',
        fixedHeaderSortActiveBg: isDark ? '#212536' : '#ECEEF7',
        headerSortHoverBg: isDark ? '#282D42' : '#E3E6F4',
        bodySortBg: isDark ? 'rgba(129, 140, 248, 0.045)' : 'rgba(79, 70, 229, 0.025)',
        headerColor: isDark ? '#AAB1BF' : '#434A57',
        headerSplitColor: 'transparent',
        borderColor: isDark ? 'rgba(255, 255, 255, 0.075)' : 'rgba(60, 60, 67, 0.075)',
        rowHoverBg: isDark ? 'rgba(255, 255, 255, 0.085)' : 'rgba(118, 118, 128, 0.10)',
        rowExpandedBg: isDark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(118, 118, 128, 0.06)',
        cellPaddingBlockSM: 9,
        cellPaddingInlineSM: 12,
      },
      Tag: {
        borderRadiusSM: 999,
      },
      Tooltip: {
        colorBgSpotlight: isDark ? 'rgba(36, 40, 54, 0.92)' : 'rgba(29, 29, 31, 0.90)',
        colorTextLightSolid: '#F5F5F7',
        borderRadius: 8,
      },
      Modal: {
        borderRadiusLG: 20,
        contentBg: 'transparent',
        headerBg: 'transparent',
        footerBg: 'transparent',
      },
      Notification: {
        borderRadiusLG: 16,
        colorBgElevated: 'transparent',
      },
      Alert: {
        borderRadiusLG: 12,
      },
      Progress: {
        defaultColor: isDark ? '#5B54F0' : '#4F46E5',
        remainingColor: isDark ? 'rgba(255, 255, 255, 0.095)' : 'rgba(118, 118, 128, 0.12)',
      },
      Descriptions: {
        labelColor: isDark ? '#8E95A6' : '#5E6675',
        contentColor: isDark ? '#F5F5F7' : '#1D1D1F',
      },
    },
  };
}
