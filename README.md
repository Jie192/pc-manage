<div align="center">

<img src="./public/app-icon.png" alt="PC Manage Logo" width="84" />

# PC Manage

**轻量、纯净、100% 离线的 Windows 桌面电脑管家**

[![License: MIT](https://img.shields.io/badge/License-MIT-4F46E5.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0284C7.svg)](#快速安装与使用)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2%20(Rust)-F97316.svg)](https://v2.tauri.app/)
[![100% Offline](https://img.shields.io/badge/Network-100%25%20Offline-047857.svg)](./SECURITY.md)

**简体中文** · [English](./README_EN.md)

</div>

---

基于 **Tauri v2（Rust + Win32 / DXGI + SQLite）+ React 19 + TypeScript + Ant Design v6 + Tailwind CSS v4** 构建的高性能、低占用 Windows 电脑管理软件。

区别于传统臃肿、捆绑推广、后台常驻弹窗的“电脑管家”，**PC Manage** 坚持：
- **100% 纯离线零外联**：编译产物不含任何 HTTP/外联网络库，绝不上传任何遥测与隐私数据。
- **零注册表写入 & 零杀软风控**：绝不私自修改注册表、不写开机自启项、不扫描浏览器 `User Data` 目录、不静默启停系统服务。
- **极致轻量化**：安装包仅 **~2.5 MB**，空闲常驻内存约 **10 MB**，百万级文件全盘扫描后内存可即时回收至 ~10–25 MB。
- **现代原生质感**：星云靛紫（Indigo Mist）双主题 + Liquid Glass 侧栏岛，Win11 自动启用原生 Mica，Win10 自动防黑边圆角降级。

---

## 界面预览

| 系统总览 · 浅色模式 (Light) | 系统总览 · 深色模式 (Dark) |
| :---: | :---: |
| ![系统总览 浅色模式](./docs/screenshots/dashboard-light.png) | ![系统总览 深色模式](./docs/screenshots/dashboard-dark.png) |

| 磁盘空间构成与大户归因 | 交互式 Squarified Treemap 树图 |
| :---: | :---: |
| ![磁盘空间大户归因](./docs/screenshots/storage-attribution.png) | ![交互式 Treemap 树图](./docs/screenshots/storage-treemap.png) |

<details>
<summary>展开查看：设置与安全（开机自启指引、托盘守护、采样间隔与主题切换）</summary>
<br />

![设置与安全](./docs/screenshots/settings-security.png)

</details>

---

## 核心功能

### 1. 系统总览驾驶舱（Dashboard）
- **四联实时指标卡**：一屏同览 **CPU 负载（60s 曲线）**、**物理内存与已提交（60s 曲线）**、**本地网卡上下行速率（60s 双曲线）** 与 **全盘存储水位**。
- **条件式健康诊断条**：仅在磁盘紧张、内存偏高、软件内存持续上涨、系统代理开启或存在可清理缓存时按需提醒，支持一键直达处理。
- **实时资源占用 Top 6**：支持切换 `内存排行` / `CPU 排行` / `5m 上涨`，行内直接执行 **修剪内存** 与 **能效模式（EcoQoS）**。
- **磁盘分区快览 + 快捷运维 + 最近审计动态**：点击任意分区直达空间分析，快速复制 IPv4、刷新 DNS、查看最近清理与管控记录。

### 2. 进程与性能（Process & Performance）
- **实时双趋势监控**：支持切换 **内存趋势（物理 + Commit）** 与 **CPU 负载趋势**（采样间隔支持 `1s / 2s / 5s` 实时生效）。
- **多进程应用聚合 + 虚拟滚动**：自动合并 Chrome、Edge、VS Code、微信等多进程应用，标注近 5 分钟持续上涨软件，点击行展开单 PID 明细。
- **精细化进程管控**：私有工作集修剪（`K32EmptyWorkingSet`）、优先级调整、Windows 能效模式（EcoQoS）与结束进程树（系统关键进程硬保护）。
- **自动化内存规则**：支持全局百分比或单进程阈值规则（支持新建、编辑、开关、删除），强制持续超标时长（≥ 5 秒）与冷却保护（≥ 5 分钟）防抖动，触发时弹出 Windows 原生通知。

### 3. 存储管理三联工作台（Storage）
- **磁盘空间分析**：
  - 自动跳过 Windows 目录联接点（Reparse Point）与 OneDrive 云端占位文件（绝不触发云端回拉），支持即时取消与一键释放扫描缓存。
  - 交互式 **Squarified Treemap 下钻** + 空间大户自动归因（`node_modules`、`target`/`.gradle`、`WinSxS`、`hiberfil.sys`、大镜像等）+ Top 100 大文件榜 + 一键带入当前目录查重。
- **垃圾清理（含进阶系统回收）**：
  - 覆盖 Windows 临时目录、回收站、npm / pnpm / pip / cargo / gradle 开发包缓存与超 30 天下载安装包；默认移入回收站，受系统黑名单 + 用户白名单双重保护，支持全局后台进度与取消。
  - 整合按需管理员（UAC）官方命令：休眠文件 `powercfg /h` 双向可逆开关、官方 `DISM /StartComponentCleanup` WinSxS 精简，以及 Windows 原生「存储感知」直达入口。
- **重复文件查重（BLAKE3）**：按大小分组 → 首尾采样 → 全文 BLAKE3 精确哈希三阶段极速查重，默认不预选删除，每组强制至少保留 1 份原件。

### 4. 实用工具箱（Toolbox）
顶部平铺 Tab 一键直达，零多余跳转：
- **网络与 IP**：纯离线网卡 IPv4/IPv6、网关、DNS、MAC 与 1Hz 吞吐监测、系统代理只读排查（直达系统代理设置）、无黑框刷新 DNS 缓存。
- **Hosts 快捷入口**：读取有效映射条数，支持按需免重启主程序以管理员记事本打开编辑。
- **环境变量与 PATH 体检**：分离检索用户与系统环境变量，自动高亮 PATH 中的失效目录与重复条目，一键直达系统环境变量弹窗。
- **系统与硬件摘要**：原生 Win32 + DXGI/GDI 采集系统版本/Build、CPU、独显/集成显卡、主板、内存与持续运行时长，支持一键复制配置报告。

### 5. 设置与安全（Settings & Audit）
- **后台守护与托盘驻留**：系统托盘左键唤醒、右键一键整理内存；可自由配置点击关闭按钮为「最小化到托盘」或「直接退出」；开机自启提供只读状态检测与系统启动文件夹直达（零注册表写入）。
- **三态外观主题**：跟随系统 / 深色模式 / 浅色模式，侧栏左下角支持一键快捷切换。
- **原生选择器 & 安全白名单**：内置 Win32 原生文件夹选择弹窗（`IFileOpenDialog`）与运行中进程下拉选择器；全局透明审计日志支持分类筛选、关键词搜索与累计释放统计。

---

## 快速安装与使用

1. 前往 [GitHub Releases](https://github.com/Jie192/pc-manage/releases) 下载最新版本：
   - **安装版**：`PC Manage_x.y.z_x64-setup.exe`（NSIS 标准安装/卸载）
   - **绿色版**：`pc-manage-vx.y.z-windows-x64-portable.zip`（解压即用）
2. 建议对照同版本附带的 `SHA256SUMS.txt` 校验文件完整性。

> 关于安全与离线架构说明，请查阅 [SECURITY.md](./SECURITY.md)。

---

## 本地开发与从源码构建

### 环境要求
- **Windows 10 (19041+) / Windows 11 (x64)**
- **Node.js**：`v20+` 或 `v22+`
- **Rust**：`stable-x86_64-pc-windows-msvc`（推荐，需 Visual Studio C++ Build Tools）或 `stable-x86_64-pc-windows-gnullvm`
- **WebView2 Runtime**：Windows 10/11 默认内置

### 常用命令（PowerShell）

```powershell
# 1. 安装前端依赖
npm install

# 2. 启动桌面开发模式（热更新）
npx tauri dev

# 3. 前端类型检查与构建
npm run build

# 4. 运行 Rust 单元测试（25 项核心安全、算法与 Win32 冒烟测试）
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 5. 构建 Windows Release 与 NSIS 安装包（MSVC 标准工具链）
npx tauri build --bundles nsis
```

---

## 文档导航

| 文档 | 内容说明 |
|---|---|
| [SECURITY.md](./SECURITY.md) | 100% 离线架构、零注册表写入承诺、权限边界与漏洞反馈方式 |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 本地开发环境、工程红线与 PR 提交规范 |
| [CHANGELOG.md](./CHANGELOG.md) | 版本更新日志 |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | 系统分层架构、IPC 契约清单、SQLite 表结构与二次开发指南 |
| [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) | 星云靛紫色彩体系、Liquid Glass 双层材质与无障碍降级规范 |

---

## License

本项目基于 [MIT License](./LICENSE) 开源。
