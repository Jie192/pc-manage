<div align="center">

<img src="./public/app-icon.png" alt="PC Manage Logo" width="84" />

# PC Manage

**A Lightweight, Clean, 100% Offline Windows PC Manager**

[![License: MIT](https://img.shields.io/badge/License-MIT-4F46E5.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0284C7.svg)](#installation)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2%20(Rust)-F97316.svg)](https://v2.tauri.app/)
[![100% Offline](https://img.shields.io/badge/Network-100%25%20Offline-047857.svg)](./SECURITY.md)

[简体中文](./README.md) · **English**

</div>

---

Built with **Tauri v2 (Rust + Win32 / DXGI + SQLite) + React 19 + TypeScript + Ant Design v6 + Tailwind CSS v4**, **PC Manage** is a fast, ultra-low-footprint Windows desktop utility for disk analysis, safe cleanup, real-time CPU/memory/network monitoring, and daily system diagnostics.

### Why PC Manage?
- **100% Offline Binary**: Zero outbound HTTP/network libraries compiled into the backend — no telemetry, no analytics, no background phone-home.
- **Zero Registry Writes & AV-Friendly**: Read-only registry inspection only; never modifies startup keys behind your back, never scans browser `User Data` profiles, and never silently stops Windows services.
- **Tiny Footprint**: ~2.5 MB NSIS installer, ~10 MB idle RAM, and compact directory-only tree indexing (~10–25 MB RAM even after scanning a million-file drive).
- **Native Desktop Craft**: Indigo Mist Light/Dark/System themes, Liquid Glass floating sidebar, native Windows 11 Mica material, and clean Windows 10 rounded-corner fallback.

---

## Screenshots

| Dashboard · Light Mode | Dashboard · Dark Mode |
| :---: | :---: |
| ![Dashboard Light](./docs/screenshots/dashboard-light.png) | ![Dashboard Dark](./docs/screenshots/dashboard-dark.png) |

| Disk Space Attribution | Interactive Squarified Treemap |
| :---: | :---: |
| ![Storage Attribution](./docs/screenshots/storage-attribution.png) | ![Storage Treemap](./docs/screenshots/storage-treemap.png) |

<details>
<summary>Expand: Settings & Security (Tray Guardian, Sampling Interval, Themes & Audit)</summary>
<br />

![Settings & Security](./docs/screenshots/settings-security.png)

</details>

---

## Features

1. **Dashboard Cockpit**
   - 4-column aligned live vitals (CPU 60s sparkline, Memory + Commit 60s sparkline, Local Network Rx/Tx 60s sparkline, Storage overview)
   - Conditional actionable health insights strip, interactive Top 6 live resource hogs (`RAM` / `CPU` / `5m Rising`) with 1-click **Trim Working Set** & **EcoQoS**, drive overview, quick ops, and recent audit activity.
2. **Process & Performance**
   - Switchable 1Hz **Memory** and **CPU** live trend charts (configurable `1s / 2s / 5s` interval)
   - Multi-process app grouping with virtualized tree table, 5-minute memory leak/growth tagging, working-set trimming (`K32EmptyWorkingSet`), priority control, Windows EcoQoS toggle, and automated threshold rules (with sustain duration ≥ 5s & cooldown ≥ 5 min).
3. **Storage Workbench**
   - **Disk Explorer**: Skips Windows Reparse Points and OneDrive cloud-only placeholders; interactive Squarified Treemap drill-down, automatic space-hog attribution (`node_modules`, `target`, `WinSxS`, `hiberfil.sys`, ISOs/VHDXs), Top 100 large files, and 1-click folder deduplication.
   - **Safe Cleaner & System Reclamation**: Cleans Windows temp files, Recycle Bin, developer package caches (`npm`/`pnpm`/`pip`/`cargo`/`gradle`), and aged installers — Recycle Bin first with hardcoded system blacklist + user whitelist. Includes on-demand UAC `powercfg /h` hibernation toggle and official `DISM` WinSxS cleanup.
   - **BLAKE3 Duplicate Finder**: 3-stage exact hashing (size → head/tail sample → full BLAKE3), never pre-selects deletions, enforces keeping at least 1 copy per group.
4. **Toolbox**
   - Flat top-tab utilities: **Network & IP** (offline adapters, 1Hz throughput, read-only proxy check, DNS flush), **Hosts Quick Entry**, **Environment Variables & PATH Inspector** (missing/duplicate detection), and **Hardware & System Summary** (DXGI/GDI discrete + integrated GPU detection, 1-click spec copy).
5. **Settings, System Tray & Global Audit Log**
   - Native Win32 folder picker (`IFileOpenDialog`), searchable running-process picker, system tray icon with 1-click memory trim & configurable close-to-tray behavior, UAC relaunch route restoration, and searchable global audit logs.

---

## Installation

Download the latest transparent GitHub Actions build from [Releases](https://github.com/Jie192/pc-manage/releases):
- **Installer**: `PC Manage_x.y.z_x64-setup.exe`
- **Portable**: `pc-manage-vx.y.z-windows-x64-portable.zip`
- Verify downloads against the included `SHA256SUMS.txt`.

---

## Building from Source

### Prerequisites
- Windows 10 (19041+) or Windows 11 (x64)
- Node.js `v20+` or `v22+`
- Rust `stable-x86_64-pc-windows-msvc` (with Visual Studio C++ Build Tools)
- WebView2 Runtime (built into Windows 10/11)

```powershell
npm install
npx tauri dev                                      # Development mode with HMR
npm run build                                      # Typecheck & build frontend
cargo test --manifest-path src-tauri/Cargo.toml --lib  # Run 25 Rust unit tests
npx tauri build --bundles nsis                     # Build release & NSIS installer
```

---

## Security & Contributing

- Read our offline & privacy guarantees in [SECURITY.md](./SECURITY.md).
- Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) and [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

## License

Released under the [MIT License](./LICENSE).
