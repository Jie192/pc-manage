# PC Manage — Windows 轻量电脑管家

基于 **Tauri v2（Rust + React 19 + TypeScript + Tailwind CSS v4 + Zustand + SQLite）** 构建的高性能、低占用 Windows 桌面电脑管理软件。

> 第一期工程已完成核心功能开发、Liquid Glass 视觉重构、内存回收优化与 Windows 安装包/绿色版打包交付。

---

## 核心功能（第一期已交付）

1. **系统健康总览（Dashboard）**
   - 聚合实时物理内存水位、最紧张磁盘分区、可安全释放缓存预估与各盘快速入口
   - 一键跳转智能清理向导或全局整理内存工作集
2. **磁盘空间分析与文件管理（Disk Explorer）**
   - 枚举本机全部固定/移动磁盘分区及实时占用率
   - 深度扫描自动跳过 Windows 目录联接点（Reparse Point）与 OneDrive 云端占位文件（绝不触发云端回拉），支持即时取消与 150ms 节流进度流
   - **空间大户自动归因引擎**：识别 `node_modules`、`target`/`.gradle`、`WeChat Files`/`Tencent Files`、`hiberfil.sys`/`pagefile.sys`、`WinSxS`、`SteamLibrary`、`.vhdx`/`.iso` 等并给出针对性建议
   - **紧凑目录索引树**：百万级文件全盘扫描后常驻内存仅约 10–25 MB，支持交互式 Treemap 下钻、虚拟滚动目录明细、Top 100 大文件榜、文件类型占比及一键「释放扫描缓存」
3. **智能清理、深度系统清理与重复文件查重（Cleaner & Dedup）**
   - 安全缓存扫描：Windows 临时文件、回收站、Chrome/Edge/Brave 静态缓存、npm/pnpm/pip/cargo/gradle 包缓存、超 30 天下载安装包
   - 系统关键路径硬编码黑名单 + SQLite 用户白名单双重保护，常规文件默认移入 Windows 回收站，32 项分批处理并支持全局跨页进度保留与中途取消
   - 按需管理员（UAC）深度清理：休眠文件 `powercfg /h` 双向开关、官方 `DISM /StartComponentCleanup`、Windows Update 缓存安全停启清理
   - 三阶段 **BLAKE3** 极速查重（按大小分组 → 首尾采样哈希 → 全文 BLAKE3 精确比对）
4. **实时内存监控与软件内存管控（Memory Monitor）**
   - 后台 1Hz Win32 遥测（物理内存、可用内存、已提交 Commit、内核分页/非分页池）+ 实时趋势曲线
   - 多进程应用自动聚合（Chrome、Edge、VS Code、微信等），标注 5 分钟持续上涨趋势
   - 私有工作集修剪（`K32EmptyWorkingSet`）、结束进程树（系统关键进程硬保护）、优先级调整与 Windows 能效模式（EcoQoS）双态切换
   - 满屏自适应布局（无外层窗口滚动条），内置常见 Windows 术语悬浮说明
5. **自动化内存规则与审计日志（Rules & Audit）**
   - 支持全局百分比或单进程阈值规则，强制持续超标时长（≥ 5 秒）与冷却保护（≥ 5 分钟）防抖动
   - 触发时联动 Windows 原生 Toast 通知并写入 SQLite 审计日志
6. **外观主题与安全白名单（Settings）**
   - **星云靛紫（Indigo Mist）** 主题色 + **玄石暗夜（Dark）** / **云母晨雾（Light）** 双主题 + 三态自适应切换（跟随系统 / 暗夜 / 晨雾）
   - 融合 Apple Liquid Glass 侧栏岛设计、整窗 16px 抗锯齿圆角（Win11 自动启用原生 Mica + 投影，Win10 自动防黑边降级）

---

## 文档导航

| 文档 | 内容说明 |
|---|---|
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | 系统分层架构、目录结构、IPC 命令与事件清单、SQLite 表结构、关键工程踩坑记录与二期扩展开发指南 |
| [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) | 星云靛紫色彩体系、Liquid Glass 双层材质规范、窗口圆角与动效/无障碍降级规范 |
| [docs/PHASE1_SUMMARY.md](./docs/PHASE1_SUMMARY.md) | 第一期交付验收清单、性能与测试数据、问题修复记录与第二期演进路线图 |

---

## 本地开发与构建指南

### 环境要求
- **Node.js**：推荐 `v22.16.0`（项目依赖 Vite 6 + Tailwind CSS v4，Node 16 不兼容）
- **Rust**：`stable-x86_64-pc-windows-gnullvm`（或标准 MSVC 工具链）
- **WebView2 Runtime**：Windows 10/11 默认内置

### 常用命令（PowerShell）

```powershell
# 1. 确保 Node 22 在 PATH 中（如本机默认 Node 版本较低）
$env:PATH = "D:\nvm\v22.16.0;$env:PATH"

# 2. 安装前端依赖
npm install

# 3. 启动桌面开发模式（热更新）
npx tauri dev

# 4. 前端类型检查与构建
npm run build

# 5. 运行 Rust 单元测试（7 项核心安全与算法测试）
cargo test --manifest-path src-tauri/Cargo.toml

# 6. 构建 Windows Release 与 NSIS 安装包
npx tauri build --bundles nsis
```

### 发布产物路径
- **NSIS 安装包**：`src-tauri/target/release/bundle/nsis/PC Manage_0.1.0_x64-setup.exe`（已自动打包 `WebView2Loader.dll`）
- **免安装绿色版**：`release-portable/pc-manage.exe`（需与同目录 `WebView2Loader.dll` 一起分发）
