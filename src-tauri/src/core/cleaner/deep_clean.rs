use crate::core::cleaner::safety::{is_reparse_or_cloud, system_drive_lower, system_root_lower};
use crate::core::elevation::is_elevated;
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepCleanStatus {
    pub is_elevated: bool,
    pub hibernation_enabled: bool,
    pub hiberfil_bytes: u64,
    pub windows_update_cache_bytes: u64,
    pub winsxs_reclaimable_note: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepCleanActionResult {
    pub action: String,
    pub success: bool,
    pub freed_bytes: u64,
    pub message: String,
}

fn system32_exe(exe_name: &str) -> PathBuf {
    let win = std::env::var("SystemRoot")
        .or_else(|_| std::env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\Windows".to_string());
    PathBuf::from(win).join("System32").join(exe_name)
}

fn hiberfil_path() -> PathBuf {
    PathBuf::from(format!(r"{}\hiberfil.sys", system_drive_lower()))
}

fn wu_download_dir() -> PathBuf {
    PathBuf::from(format!(r"{}\SoftwareDistribution\Download", system_root_lower()))
}

fn measure_dir(path: &Path) -> u64 {
    if !path.exists() || is_reparse_or_cloud(path) {
        return 0;
    }
    let mut sum = 0u64;
    let mut stack = vec![path.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let p = entry.path();
            if is_reparse_or_cloud(&p) {
                continue;
            }
            let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
            if m.is_dir() {
                stack.push(p);
            } else {
                sum = sum.saturating_add(m.len());
            }
        }
    }
    sum
}

pub fn get_deep_clean_status() -> DeepCleanStatus {
    let hiber = hiberfil_path();
    let hiberfil_bytes = std::fs::metadata(&hiber).map(|m| m.len()).unwrap_or(0);
    let wu_dir = wu_download_dir();
    let windows_update_cache_bytes = measure_dir(&wu_dir);

    DeepCleanStatus {
        is_elevated: is_elevated(),
        hibernation_enabled: hiberfil_bytes > 0,
        hiberfil_bytes,
        windows_update_cache_bytes,
        winsxs_reclaimable_note: "通过官方 DISM /StartComponentCleanup 安全压缩过期更新组件".into(),
    }
}

fn require_admin() -> AppResult<()> {
    if !is_elevated() {
        return Err(AppError::PermissionDenied(
            "深度系统清理需要管理员权限，请先点击「以管理员重启」授权".into(),
        ));
    }
    Ok(())
}

/// Toggle Windows hibernation via official `%SystemRoot%\System32\powercfg.exe /h off|on`.
pub fn set_hibernation(enabled: bool) -> AppResult<DeepCleanActionResult> {
    require_admin()?;
    let hiber = hiberfil_path();
    let before = std::fs::metadata(&hiber).map(|m| m.len()).unwrap_or(0);
    let arg = if enabled { "on" } else { "off" };
    let output = Command::new(system32_exe("powercfg.exe"))
        .args(["/h", arg])
        .output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::System(format!("powercfg 执行失败: {}", stderr)));
    }
    let after = std::fs::metadata(&hiber).map(|m| m.len()).unwrap_or(0);
    let freed = before.saturating_sub(after);
    Ok(DeepCleanActionResult {
        action: if enabled { "enable_hibernation" } else { "disable_hibernation" }.into(),
        success: true,
        freed_bytes: freed,
        message: if enabled {
            "已重新开启 Windows 休眠功能".into()
        } else {
            "已关闭休眠并安全回收 hiberfil.sys".into()
        },
    })
}

/// Safely stop wuauserv, clean SoftwareDistribution\Download, and always restart wuauserv.
pub fn clean_windows_update_cache() -> AppResult<DeepCleanActionResult> {
    require_admin()?;
    let wu_dir = wu_download_dir();
    if is_reparse_or_cloud(&wu_dir) {
        return Err(AppError::Protected(
            "SoftwareDistribution\\Download 是符号链接或联接点，已拒绝清理".into(),
        ));
    }

    let before = measure_dir(&wu_dir);
    let net_exe = system32_exe("net.exe");

    let _ = Command::new(&net_exe).args(["stop", "wuauserv"]).output();

    if wu_dir.exists() {
        if let Ok(rd) = std::fs::read_dir(&wu_dir) {
            for entry in rd.flatten() {
                let p = entry.path();
                if is_reparse_or_cloud(&p) {
                    continue;
                }
                let Ok(meta) = std::fs::symlink_metadata(&p) else {
                    continue;
                };
                if meta.is_dir() {
                    let _ = std::fs::remove_dir_all(&p);
                } else {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
    }

    // Always restore Windows Update service
    let restart_ok = Command::new(&net_exe)
        .args(["start", "wuauserv"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    let after = measure_dir(&wu_dir);
    let freed = before.saturating_sub(after);
    Ok(DeepCleanActionResult {
        action: "clean_windows_update".into(),
        success: true,
        freed_bytes: freed,
        message: if restart_ok {
            "已安全清理 Windows 更新下载缓存并恢复更新服务".into()
        } else {
            "已清理 Windows 更新下载缓存（请确认 Windows Update 服务状态正常）".into()
        },
    })
}

/// Run official DISM component store cleanup (`%SystemRoot%\System32\Dism.exe /Online /Cleanup-Image /StartComponentCleanup`).
pub fn run_winsxs_cleanup() -> AppResult<DeepCleanActionResult> {
    require_admin()?;
    let output = Command::new(system32_exe("Dism.exe"))
        .args(["/Online", "/Cleanup-Image", "/StartComponentCleanup"])
        .output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        return Err(AppError::System(format!(
            "DISM 组件清理失败: {} {}",
            stderr.trim(),
            stdout.trim()
        )));
    }
    Ok(DeepCleanActionResult {
        action: "winsxs_cleanup".into(),
        success: true,
        freed_bytes: 0,
        message: "DISM 组件存储清理完成（过期更新组件已安全回收）".into(),
    })
}
