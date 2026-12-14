# PC Manage · 视觉与交互设计规范（第一期定稿）

本规范记录 PC Manage 第一期最终落地的视觉设计系统（定义于 `src/styles/tokens.css`），遵循 **星云靛紫（Indigo Mist）** 品牌识别与 **Apple HIG Liquid Glass 双层材质纪律**，并针对 Windows 10/11 桌面体验做了原生适配。

---

## 一、品牌色彩与双主题体系

应用支持 **三态主题切换**（`自动跟随系统` / `深色模式` / `浅色模式`），通过 `<meta name="color-scheme">` 与 `html[data-theme]` 驱动 CSS 原生 `light-dark()`，并同步 Windows 窗口明暗与 Win11 Mica 色调。

### 1.1 表面与画布色板

| Token | 浅色模式 | 深色模式 | 用途 |
|---|---|---|---|
| `--pc-bg-canvas` | `#F2F4F8` | `#0A0C12` | Win10 主窗口画布底色 |
| `--pc-bg-canvas-mica` | `rgba(242,244,248,0.58)` | `rgba(10,12,18,0.56)` | Win11 Mica 模式下透出壁纸的半透明着色层 |
| `--pc-bg-card` | `rgba(255,255,255,0.92)` | `rgba(24,27,36,0.90)` | 内容层卡片表面（高对比实底，禁用毛玻璃） |
| `--pc-bg-elevated` | `rgba(118,118,128,0.085)` | `rgba(255,255,255,0.068)` | 列表次级表面、输入框与默认按钮底色 |
| `--pc-divider` | `rgba(60,60,67,0.075)` | `rgba(255,255,255,0.075)` | 表格与审计日志列表柔和发丝分割线 |

### 1.2 品牌强调色与语义状态色

| 角色 | Token | 浅色模式 | 深色模式 | 使用规则 |
|---|---|---|---|---|
| 品牌主色（星云靛紫） | `--pc-brand` | `#4F46E5` | `#5B54F0` | 每个视图至多 1 个主操作按钮、选中态图标 |
| 品牌文本 | `--pc-brand-text` | `#4338CA` | `#A5B4FC` | 链接、侧栏激活图标、排序高亮箭头 |
| 安全 / 可清理 | `--pc-safe` | `#047857` | `#34D399` | 可安全删除标识、低内存负载、可释放缓存金额 |
| 谨慎 / 偏高 | `--pc-caution` | `#B45309` | `#FBBF24` | 需人工确认项、内存 70–85% 警戒水位 |
| 危险 / 保护 | `--pc-danger` | `#BE123C` | `#FB7185` | 系统关键保护项、结束进程、内存 ≥ 85% 告警 |
| 信息 / 引导 | `--pc-info` | `#0369A1` | `#38BDF8` | 建议手工处理类提示 |

### 1.3 数据可视化 6 色板
用于磁盘占比条、Treemap 与实时内存趋势图：
- `--pc-chart-1`：`#4F46E5` / `#818CF8`（物理内存 / 开发与系统主力）
- `--pc-chart-2`：`#0D9488` / `#2DD4BF`（已提交 Commit / 媒体）
- `--pc-chart-3`：`#D97706` / `#FBBF24`（镜像与压缩包）
- `--pc-chart-4`：`#E11D48` / `#FB7185`（程序与安装包）
- `--pc-chart-5`：`#0284C7` / `#38BDF8`（文档与数据）
- `--pc-chart-6`：`#9333EA` / `#C084FC`（缓存与其他）

---

## 二、Liquid Glass 双层材质与布局纪律

### 2.1 严格的“功能层 vs 内容层”隔离
- **功能层（允许使用 `.pc-glass` / `.pc-antd-glass-*`）**：仅限 4 处——左侧悬浮导航侧栏岛、Antd 确认弹窗（`Modal`）、右下角通知（`App.notification`）、悬浮术语提示（`Tooltip`）。
- **内容层（严禁使用毛玻璃）**：KPI 卡片、Antd `Card` / `Table` / `Descriptions`、Treemap、清理清单统一使用高对比实底表面，保障数据密集场景下的清晰可读性。
- **组件与图标体系**：基础交互控件与表格/表单统一基于 **Ant Design v6（`antd`）** + **`@ant-design/icons`**，由 `src/theme/antdTheme.ts` 同步映射星云靛紫浅/深双主题 Token。

### 2.2 整窗圆角与同心几何
- 窗口默认无边框透明（`decorations: false, transparent: true`），`.pc-window-shell` 采用 **`16px` 抗锯齿圆角** + `1px` 细外描边；窗口最大化时自动通过 `data-maximized="true"` 切回 `0px` 直角贴边。
- 左侧悬浮侧栏岛与窗口顶部、左侧、底部保持对称 `12px` 外距，采用 **`14px` 同心圆角**，上方直接延升至窗口顶部；右侧顶部保持极简无框拖拽条 + 扁平化窗口控制按钮（`— □ ×`）与敞开式大号页面标题。
- 静态全幅星云底色铺满整窗并延伸至侧栏下方，不启用后台无限漂移动画（空闲 GPU 开销 < 1%）。

### 2.3 玻璃上的色彩与动效规范
- **单色图标原则**：侧栏未选中导航图标默认单色 `currentColor`，仅选中项图标着星云靛紫；选中背景为带方向性高光的**滑动玻璃水滴**（`cubic-bezier(0.32, 0.72, 0, 1)`，380ms，切换时带 `scaleY(0.92)` 微弹性形变）。
- **单主按钮原则**：每个页面视图同时最多存在 1 个 `.pc-btn-primary` 主按钮，避免视觉重心分散。
- **字阶与可读性**：正文基准 `14px`，页面标题 `23–24px` 粗体，数据数字统一开启 `font-variant-numeric: tabular-nums`（`.tabular`）防止实时刷新抖动；文字对比度在浅/深双模式下均 ≥ 4.5:1。

---

## 三、交互细节与无障碍降级

- **手势规范**：全部按钮、开关、下拉、复选框与可点击项统一 `cursor: pointer`，禁用态 `cursor: not-allowed`。
- **术语悬浮提示（`InfoTooltip.tsx`）**：基于 `antd Tooltip` + `@ant-design/icons` 提供 `?` 触发的 Liquid Glass 气泡提示，自动处理视口边缘翻转防遮挡。
- **通知队列（`AntdThemeProvider.tsx` + `services/feedback.ts`）**：统一使用 `Antd App` + `notification` 呈现右下角毛玻璃通知（最多 4 条、悬停自动暂停计时），通过桥接函数兼容全站 Zustand Store 与 Tauri 后台事件调用。
- **满屏无外层滚动**：实时内存监控页通过模块声明 `fullHeight: true` 自适应窗口高度，仅进程表格内部滚动，整窗不出现多余滚动条。
- **系统无障碍降级**：完整适配 `prefers-reduced-transparency: reduce`（退回实底高对比并移除 `backdrop-filter`）、`prefers-contrast: more`（加强边框与填充对比）和 `prefers-reduced-motion: reduce`（关闭过渡与形变动效）。
