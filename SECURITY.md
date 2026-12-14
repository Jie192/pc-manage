# Security & Privacy Policy · 安全与隐私声明

PC Manage 是一款面向 Windows 桌面用户的系统管理工具。由于系统工具不可避免地涉及磁盘扫描、缓存清理与进程管理，我们将**可审计性、最小权限与零隐蔽行为**作为最高工程原则。

---

## 一、核心安全与隐私承诺

1. **100% 纯离线运行（零外联网络代码）**
   - 编译后的 Rust 后端不包含任何 HTTP/HTTPS 客户端或外联网络库（已从依赖树彻底移除 `WinHTTP`）。
   - 不采集、不上传任何遥测、崩溃日志、硬件指纹或用户文件清单；所有本地配置、白名单与审计记录仅存储在 `%LOCALAPPDATA%\PCManage\pc_manage.db`。
2. **零注册表写入 & 零静默持久化**
   - 本软件对 Windows 注册表仅执行**只读查询**（读取系统代理状态、环境变量、硬件/版本信息），不调用任何 `RegSetValue` / `RegCreateKey` / `RegDeleteValue` 写入接口。
   - **绝不私自修改注册表或写入开机启动项**；如需开机自启，软件仅提供只读状态检测与一键打开 Windows 启动文件夹 / 系统「启动应用」设置，完全由用户自主控制。
   - 不读取或扫描任何浏览器 `User Data`（Chrome / Edge / Brave 等）目录，保护密码、Cookie 与登录态。
3. **默认可逆清理与双重路径保护**
   - 常规清理、磁盘文件删除与重复文件清理默认全部移入 **Windows 回收站**（可在回收站恢复），并强制经过**系统关键路径硬编码黑名单 + 用户自定义白名单**双重校验。
   - 磁盘分析与查重自动跳过 Windows 目录联接点（Reparse Point）与 OneDrive 云端占位文件，绝不陷入死循环或触发云端回拉。
   - 重复文件查重（BLAKE3 三阶段校验）默认**不预选任何删除项**，每组强制至少保留 1 份原件。
4. **最小权限原则与透明审计**
   - 主程序默认以标准用户权限运行；仅在执行官方 `powercfg /h`（休眠文件开关）与 `Dism.exe /Online /Cleanup-Image /StartComponentCleanup`（WinSxS 精简）时按需触发 Windows UAC 提权。
   - 所有清理、内存整理、进程结束、自动规则触发与工具箱操作均透明留痕于「设置与安全 → 审计日志」。

---

## 二、关于未签名可执行文件与杀软提示

由于个人开源项目尚未购入商业 EV 代码签名证书，在部分 Windows 环境下首次运行安装包或绿色版时可能会遇到 Windows SmartScreen 提示。我们建议通过以下方式验证二进制可信度：

1. 优先从本仓库 [GitHub Releases](https://github.com/Jie192/pc-manage/releases) 下载由公开 **GitHub Actions** 流水线直接从源码构建的产物，并核对同版本附带的 `SHA256SUMS.txt`；
2. 或直接克隆本仓库源码在本地编译运行。

---

## 三、报告安全漏洞

如果你发现了潜在的安全漏洞（例如路径遍历绕过、白名单失效、误删风险或提权边界问题），请**不要**直接在公开 Issue 中披露利用细节，请通过以下方式私下反馈：

- 使用 GitHub 仓库的 **Security → Report a vulnerability**（Private Vulnerability Reporting）通道提交；
- 或在提交报告时附上：Windows 版本、复现步骤、影响范围与预期修复建议。

我们将在收到报告后尽快核实并发布修复版本。
