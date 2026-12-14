# PC Manage · 系统架构与二次开发指南

本文档面向后续维护与第二期功能扩展，系统梳理前后端分层、IPC 契约、数据持久化、关键工程决策及新增功能模块的标准接入流程。

---

## 一、总体分层架构

```mermaid
flowchart TB
  subgraph FE["Frontend (React 19 + TypeScript + Tailwind CSS v4 + Zustand)"]
    Registry["modules/registry.ts\n(插件式功能模块注册表)"]
    Shell["components/Layout/AppShell.tsx\n(圆角窗口 + Liquid Glass 侧栏 + 顶栏)"]
    Mods["modules/{dashboard,disk,cleaner,memory,rules,toolbox,settings}"]
    Stores["stores/useAppStore + 各模块独立 Store"]
    IPC["services/ipc.ts + services/theme.ts"]
  end

  subgraph BE["Rust Backend (Tauri v2 + Tokio + Win32 + SQLite)"]
    Cmds["commands/{disk,cleaner,memory,toolbox}_cmds.rs + lib.rs\n(薄 IPC 适配层)"]
    State["state.rs (AppState 共享状态)"]
    Core["core/{disk,cleaner,dedup,memory,network_monitor,process,rules,toolbox,elevation}\n(纯业务逻辑，可独立 cargo test)"]
    DB["storage/mod.rs (SQLite WAL + 版本化迁移)"]
    BG["1Hz 后台 CPU/内存/网络采样与规则引擎协程"]
  end

  Registry --> Shell --> Mods --> Stores --> IPC
  IPC <-->|"invoke / event"| Cmds
  Cmds --> State
  Cmds --> Core
  BG --> Core
  BG --> DB
  Core --> DB
```

---

## 二、代码目录结构

```text
pc-manage/
├── docs/                          # 项目文档（架构、视觉规范、一期总结）
├── public/                        # 静态资源
├── src/                           # React + TypeScript 前端
│   ├── components/
│   │   ├── Audit/
│   │   │   └── AuditLogPanel.tsx  # 全局操作审计日志面板（中文分类、筛选、搜索与累计释放）
│   │   ├── Layout/
│   │   │   ├── AppShell.tsx       # 整窗圆角壳体、悬浮侧栏岛、滑动水滴导航、一键换肤、全局后台任务条
│   │   │   ├── PageLayout.tsx     # 固定顶栏 + 独立滚动内容区统一页面壳体
│   │   │   └── WindowTitlebar.tsx # 无边框拖拽条、扁平窗口按钮、最大化状态同步
│   │   ├── providers/
│   │   │   └── AntdThemeProvider.tsx # StyleProvider(@layer antd) + ConfigProvider + Notification 桥接
│   │   └── ui/
│   │       ├── Primitives.tsx     # 基于 Ant Design v6 封装的 RiskBadge / ProgressBar / SectionCard / SegmentedTabs / AppleSwitch
│   │       ├── Sparkline.tsx      # 轻量 SVG 实时趋势迷你折线图（单/双通道面积填充）
│   │       ├── ConfirmDialog.tsx  # 基于 Antd Modal + Liquid Glass 样式的二次确认弹窗
│   │       ├── InfoTooltip.tsx    # 基于 Antd Tooltip 的悬浮提示与名词解释 (?)
│   │       └── ErrorBoundary.tsx  # 模块级异常隔离（Antd Result 兜底），防止单页崩溃白屏
│   ├── constants/glossary.ts      # Windows 专业术语大白话词典
│   ├── theme/antdTheme.ts         # 星云靛紫（Indigo Mist）双主题 Ant Design v6 Token 映射
│   ├── modules/
│   │   ├── types.ts               # FeatureModule 接口定义
│   │   ├── registry.ts            # 中央功能注册表（5 项一级域导航：总览/进程与性能/存储/工具箱/设置与安全）
│   │   ├── dashboard/             # 系统总览驾驶舱（VitalsCockpit 四联实时指标、TopResourcesPanel 资源排行与直达管控、StorageDrivesPanel 分区快览、QuickOpsAndActivityRow 运维与审计）及 useNetworkTelemetryStore
│   │   ├── storage/               # 存储管理三联工作台（磁盘分析 | 垃圾清理 | 重复查重）与 useStorageStore
│   │   ├── disk/                  # 磁盘分析子页、TreemapView、useDiskStore
│   │   ├── cleaner/               # 常规安全清理、整合式进阶系统回收、BLAKE3 查重、useCleanerStore
│   │   ├── memory/                # 进程与性能外壳、实时监控（CPU/内存双图 + 虚拟滚动）、MemoryLineChart、useMemoryStore
│   │   ├── rules/                 # 自动化内存规则（支持新建/编辑/确认删除）
│   │   ├── toolbox/               # 实用工具箱（顶部平铺 Tab 直达：网络与 IP / Hosts / 环境变量体检 / 系统摘要）
│   │   └── settings/              # 常规与外观（托盘守护/采样间隔/开机自启指引）、白名单与全局审计日志
│   ├── services/
│   │   ├── ipc.ts                 # Tauri invoke/listen 封装与浏览器预览降级
│   │   └── theme.ts               # 三态主题切换 + 原生窗口/Mica 主题同步
│   ├── stores/useAppStore.ts      # 全局状态（路由、主题、运行时信息、白名单、审计、弹窗/Toast）
│   ├── styles/tokens.css          # 全量 Design Tokens 与 @layer components 样式体系
│   ├── types/index.ts             # 前后端共享 DTO（严格对应 Rust camelCase serde）
│   └── utils/format.ts            # 字节、相对时间、ISO 时间格式化
└── src-tauri/
    ├── tauri.conf.json            # 窗口配置（无边框、透明圆角、MSVC 零外部 DLL 打包）
    ├── tauri.gnullvm.conf.json    # 可选的 gnullvm 本地打包覆盖配置
    └── src/
        ├── lib.rs                 # 应用入口、Win11 Mica、系统托盘驻留、动态采样协程、命令注册
        ├── state.rs               # AppState 集中式共享状态
        ├── error.rs               # AppError 统一错误类型与前端可读错误码
        ├── storage/mod.rs         # SQLite（WAL 模式）+ schema_migrations 版本迁移
        ├── commands/              # 仅做参数校验、线程调度与审计写入的薄命令层
        └── core/
            ├── autostart.rs       # 纯只读 Startup 文件夹状态检测与一键打开（零注册表写入）
            ├── dialog.rs          # Win32 原生 IFileOpenDialog 文件夹选择器
            ├── disk/              # volume.rs / tree_store.rs / attribution.rs / scanner.rs
            ├── cleaner/           # safety.rs / rules.rs / executor.rs / deep_clean.rs
            ├── dedup/mod.rs       # 三阶段 BLAKE3 查重引擎
            ├── memory/mod.rs      # Win32 物理内存、CPU 总/进程差分使用率与多进程应用聚合 + 5 分钟趋势追踪
            ├── network_monitor/mod.rs # Win32 GetIfTable2 实时网卡上下行速率差分 + 系统代理只读采样
            ├── process/mod.rs     # 工作集修剪、结束进程树、优先级、EcoQoS、自身工作集回收
            ├── rules/mod.rs       # 持续超标 + 冷却保护规则评估器
            ├── toolbox/           # network.rs / hosts.rs / env_vars.rs / sysinfo.rs（DXGI+GDI 显卡识别）
            └── elevation/mod.rs   # 管理员权限检测、UAC 重启、资源管理器定位
```

---

## 三、Tauri IPC 契约清单

### 3.1 Invoke 命令（共 42 个，100% 纯本地离线）

| 领域 | 命令名 | 职责说明 |
|---|---|---|
| 核心与配置 | `get_runtime_info` | 返回管理员状态、版本号、自身 PID、窗口材质、数据与程序路径、自启只读状态 |
| | `sync_window_material_theme` | Win11 Mica 模式下同步深浅色 |
| | `request_admin_relaunch` | 触发 Windows UAC 以管理员身份重启（前端自动恢复原页面） |
| | `reveal_in_explorer` / `open_data_dir` | 在资源管理器定位文件/目录或打开本地 SQLite 数据目录 |
| | `pick_folder` | 呼出 Windows 原生文件夹选择器（`IFileOpenDialog`） |
| | `get_autostart_enabled` / `open_startup_folder` | 只读检测 Startup 快捷方式并打开启动文件夹（零注册表写入） |
| | `get_settings` / `save_settings` | 读写主题偏好、动态采样间隔与关闭到托盘偏好 |
| | `list_whitelist` / `add_whitelist` / `remove_whitelist` | 路径与进程保护白名单增删查 |
| | `list_audit_logs` | 查询清理与内存管控历史审计日志 |
| 磁盘空间分析 | `get_drives` | 枚举 Windows 固定/移动分区及剩余空间 |
| | `start_disk_scan` / `cancel_disk_scan` | 启动/取消异步磁盘扫描（扫描前自动清空旧树） |
| | `clear_disk_scan_session` | 手动释放当前磁盘扫描树并回收自身工作集 |
| | `get_scan_summary` | 获取扫描汇总（归因洞察、分类占比、Top 100 大文件） |
| | `get_directory_children` | 懒加载目录子项（子目录来自紧凑树 + 当前层文件实时读取） |
| | `get_directory_breadcrumbs` | 获取当前路径的面包屑导航链 |
| 智能/深度清理与查重 | `scan_cleaner_targets` | 扫描系统临时文件、回收站、浏览器与开发缓存、超龄安装包 |
| | `run_smart_clean` / `cancel_smart_clean` | 分批（32 项）移入回收站并实时推送进度，支持中途取消 |
| | `trash_paths` | 将指定路径安全移入回收站（经黑/白名单二次校验） |
| | `fetch_deep_clean_status` | 检测休眠文件与 Windows Update 缓存大小及权限状态 |
| | `run_deep_clean_action` | 执行休眠开关、DISM WinSxS 清理或 WU 缓存安全清理 |
| | `scan_duplicate_files` | 三阶段 BLAKE3 查重 |
| 内存监控与规则 | `get_memory_snapshot` / `get_memory_history` | 获取当前快照与最近历史曲线 |
| | `set_memory_sampling_paused` | 暂停/恢复 1Hz 后台采样 |
| | `trim_process_group` / `trim_all_memory` | 修剪指定应用组或全局可整理应用工作集 |
| | `kill_process_group` | 结束非保护应用进程树 |
| | `change_process_priority` | 调整进程优先级类 |
| | `toggle_process_eco_mode` | 切换 Windows 能效模式（EcoQoS + 优先级联动） |
| | `list_memory_rules` / `save_memory_rule` / `delete_memory_rule` | 自动化内存规则 CRUD |
| 实用工具箱 | `get_network_overview` | 枚举本机网卡 IPv4/IPv6、网关、DNS、MAC 及系统代理只读状态 |
| | `get_network_telemetry` / `get_network_telemetry_history` | 获取本机网卡实时下载/上传速率、主网卡链路与系统代理状态及最近 60s 历史（纯本地 Win32） |
| | `flush_dns_cache` | 无黑框刷新 Windows DNS 解析缓存并写入审计日志 |
| | `get_hosts_quick_info` / `open_hosts_file` | 读取 hosts 路径与有效映射数，支持免重启主程序的记事本 UAC 提权编辑 |
| | `get_env_inspect_summary` / `open_system_env_dialog` | 分离读取 HKCU/HKLM 环境变量、PATH 失效/重复体检与直达原生设置弹窗 |
| | `get_system_summary` / `open_windows_settings` | 原生采集系统版本/Build、DXGI/GDI 独显/集显、硬件与开机时长，及白名单系统设置直达 |

### 3.2 后端主动推送事件（共 9 个）

| 事件名 | 触发时机 | 前端监听位置 |
|---|---|---|
| `window:material` | 窗口初始化完成（`mica` / `none`） | `src/App.tsx` |
| `disk:scan_progress` | 磁盘扫描进行中（150ms 节流） | `src/App.tsx` → `useDiskStore` |
| `disk:scan_complete` | 磁盘扫描完成 | `src/App.tsx` → `useDiskStore` |
| `disk:scan_cancelled` | 磁盘扫描已取消 | `src/App.tsx` → `useDiskStore` |
| `disk:scan_error` | 磁盘扫描出错 | `src/App.tsx` → `useDiskStore` |
| `cleaner:progress` | 智能清理每批处理实时进度 | `src/App.tsx` → `useCleanerStore` |
| `memory:snapshot` | 后台 1Hz 实时内存与 CPU 快照 | `src/App.tsx` → `useMemoryStore` + `useAppStore` |
| `telemetry:network` | 后台 1Hz 实时网络上下行速率与系统代理状态快照 | `src/App.tsx` → `useNetworkTelemetryStore` |
| `memory:rule_triggered` | 自动化内存规则命中触发 | `src/App.tsx` → Toast & 审计刷新 |

---

## 四、SQLite 本地存储模型

数据库路径：`%LOCALAPPDATA%\PCManage\pc_manage.db`（WAL 日志模式，通过 `schema_migrations` 表控制版本化迁移）。

- `schema_migrations(version, applied_at)`：迁移版本号（当前 `v1`）
- `settings(key, value)`：主题模式（`system`/`dark`/`light`）、采样间隔
- `whitelist(id, entry_type, value, note, created_at)`：用户保护路径（`path`）与保护进程（`process`）
- `audit_logs(id, category, detail, freed_bytes, created_at)`：所有清理、修剪、结束进程与规则触发的审计记录
- `memory_rules(id, name, enabled, target_type, target_process, threshold_mb, threshold_percent, sustain_seconds, action, cooldown_seconds, last_triggered_at, last_result)`：自动化管控规则

---

## 五、一期关键工程决策与避坑备忘

1. **紧凑目录索引树 + 主动工作集回收（磁盘扫描内存降幅 ~97%）**
   - 早期把每个文件都存成带 4 个堆 `String` 的 `ArenaNode`，扫描百万级文件 C 盘会占用 544–680 MB 且驻留不释放。
   - 重构后 `DiskTreeStore` **仅存储目录节点**（`u32` 索引、`Box<str>` 仅存目录名按需还原路径、`&'static str` 零堆分配标签），文件分类/Top 100 大文件/特殊大文件在扫描中流式统计；浏览具体目录时，直属文件由 `std::fs::read_dir` 毫秒级实时读取。
   - 同时仅保留 1 份活跃扫描会话，扫描结束/取消/释放时调用 `compact()` + `K32EmptyWorkingSet(GetCurrentProcess())`，使内存维持在 ~10–25 MB，清空缓存后即时回落至 ~10 MB。
2. **Windows 10 与 Windows 11 无边框圆角窗口兼容**
   - 在 Windows 10（`build < 22000`）上，`decorations: false` 同时开启 `shadow: true` 会触发 `tao` 在左/右/下保留 7–8px 黑色系统边框；且 Mica 仅 Win11 支持。
   - 解决方案：`tauri.conf.json` 默认 `"decorations": false, "transparent": true, "shadow": false`；`lib.rs` 启动时调用 `window_vibrancy::apply_mica(&window, None)`，**仅在 Win11 成功时**动态开启 `set_shadow(true)` 与 `data-material="mica"`；Win10 自动保持 `shadow: false` + 透明画布 + CSS `16px` 抗锯齿圆角（最大化时切 `0px`），彻底消除黑边且实现外圆内圆协调。
3. **Tailwind CSS v4 × Ant Design v6 Cascade Layer 纪律**
   - `tokens.css` 顶部显式声明 `@layer theme, base, antd, components, utilities;` 并配合 `@ant-design/cssinjs` 的 `<StyleProvider layer>` 将 Antd 样式落入 `@layer antd`。
   - 规范：Tailwind Preflight（`base`）低于 `antd`，防止基础重置破坏组件样式；所有 `.pc-*` 组件类统一包在 `@layer components` 中，Tailwind 工具类在 `utilities` 最高层，可无痛覆盖组件样式；仅无障碍强制降级规则保留在未分层末尾。
   - 图标体系统一采用 `@ant-design/icons`，通过 `src/theme/antdTheme.ts` 按 `resolvedTheme` 注入具体双主题实色（规避 Antd 色彩派生不解析 CSS `light-dark()` 的问题）。
4. **Canvas 2D 与 CSS `light-dark()` 兼容**
   - `getComputedStyle()` 返回原始 `"light-dark(...)"` 字符串，直接传入 `CanvasGradient.addColorStop()` 会抛 `SyntaxError` 导致白屏。
   - 规范：Canvas 绘图使用按 `resolvedTheme` 映射的明确色值表，并在 `canvas.width/height` 真正变化时才重设尺寸以防每秒重建 GPU 纹理。
5. **MSVC 与 LLVM-MinGW (`gnullvm`) 工具链打包注意事项**
   - `src-tauri/Cargo.toml` 必须保持 `crate-type = ["rlib"]`（`cdylib` 会触发 PE 65535 符号导出上限报错）。
   - 标准 MSVC（含 GitHub Actions `windows-latest`）自动静态链接 WebView2Loader，无需额外 DLL；若本机使用 `gnullvm` 构建安装包，可将 `WebView2Loader.dll` 放至本地 `src-tauri/resources/`（已被 `.gitignore` 忽略）并运行 `npm run tauri:build:gnullvm`。

---

## 六、二期新增功能标准步骤（扩展指南）

假设后续新增「开机启动项管理（`startup`）」模块，按以下 4 步即可零侵入接入：

1. **Rust 领域逻辑**：新建 `src-tauri/src/core/startup/mod.rs`，编写纯业务函数及 `#[cfg(test)]` 单元测试（不直接依赖 Tauri `AppHandle`）。
2. **Rust IPC 命令与存储**：
   - 新建 `src-tauri/src/commands/startup_cmds.rs`，并在 `src-tauri/src/commands/mod.rs` 导出、在 `src-tauri/src/lib.rs` 的 `invoke_handler!` 注册；
   - 如需持久化新表，在 `src-tauri/src/storage/mod.rs` 的 `run_migrations()` 新增 `if current_version < 2 { ... }` 迁移分支。
3. **前端模块与 Store**：
   - 在 `src/types/index.ts` 补充对应 DTO；
   - 新建 `src/modules/startup/useStartupStore.ts`（跨页保持的异步进度状态统一放 Store，事件监听挂在 `src/App.tsx`）和 `src/modules/startup/StartupPage.tsx`。
4. **注册到侧栏与路由**：
   - 在 `src/modules/registry.ts` 的 `FEATURE_MODULES` 数组追加一条 `{ id: 'startup', label: '启动项管理', ... }`，侧边栏、窄屏导航与滑动水滴指示器将自动生效。
