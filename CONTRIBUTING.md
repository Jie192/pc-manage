# Contributing to PC Manage · 参与贡献指南

欢迎任何形式的 Issue 反馈、体验建议、文档完善与 Pull Request！在开始开发前，请花 2 分钟阅读以下规范。

---

## 一、本地开发环境要求

- **操作系统**：Windows 10 (19041+) / Windows 11 (x64)
- **Node.js**：`v20+` 或 `v22+`（项目依赖 Vite 6 + Tailwind CSS v4）
- **Rust 工具链**：推荐标准 `stable-x86_64-pc-windows-msvc`（需安装 Visual Studio C++ Build Tools）；也兼容 `stable-x86_64-pc-windows-gnullvm`
- **WebView2 Runtime**：Windows 10/11 默认内置

---

## 二、快速启动与验证命令

```powershell
# 1. 安装前端依赖
npm install

# 2. 启动桌面开发模式（前后端热更新）
npx tauri dev

# 3. 前端类型检查与生产构建
npm run build

# 4. 运行 Rust 单元测试（25 项核心安全、算法与 Win32 只读冒烟测试）
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 5. 构建 Windows Release 与 NSIS 安装包（MSVC 标准工具链）
npx tauri build --bundles nsis

# （可选）如本机使用 gnullvm 工具链并已在 src-tauri/resources/ 放置 WebView2Loader.dll：
npm run tauri:build:gnullvm
```

---

## 三、架构与工程红线

开发新功能前建议先阅读 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) 与 [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md)，并务必遵守以下底线：

1. **保持 100% 离线与零风控**：不引入外联网络请求、不调用注册表写入 API、不硬编码扫描浏览器 `User Data` 目录、不静默启停系统服务。
2. **前后端分层清晰**：Rust 业务逻辑放入 `src-tauri/src/core/` 并补充 `#[cfg(test)]` 单元测试（不耦合 Tauri `AppHandle`），`commands/` 仅保留薄 IPC 适配层。
3. **数据安全优先**：涉及文件删除的操作必须经过 `core::cleaner::safety` 的系统黑名单与用户白名单双重校验，常规操作默认移入回收站。
4. **视觉与无障碍一致**：遵守 Content Layer（实底高对比）与 Functional Layer（Liquid Glass）双层隔离纪律，适配浅/深双主题与 `prefers-reduced-motion` / `prefers-reduced-transparency`。

---

## 四、提交规范（Conventional Commits）

PR 标题与 Commit 建议采用简洁的前缀格式：

- `feat:` 新增功能模块或交互能力
- `fix:` 修复 Bug 或兼容问题
- `refactor:` 代码或信息架构重构（无外部行为破坏）
- `docs:` 文档、注释与 README 更新
- `chore:` 构建脚本、CI 配置与依赖维护

提交 PR 前请确保本地通过 `npm run build` 与 `cargo test --manifest-path src-tauri/Cargo.toml --lib`。感谢你的贡献！
