use crate::core::elevation::is_elevated;
use crate::core::toolbox::system32_exe;
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostsQuickInfo {
    pub path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub modified_ts: i64,
    pub active_entry_count: usize,
}

pub fn resolve_hosts_path() -> PathBuf {
    let win = std::env::var("SystemRoot")
        .or_else(|_| std::env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\Windows".to_string());
    PathBuf::from(win)
        .join("System32")
        .join("drivers")
        .join("etc")
        .join("hosts")
}

/// Count valid, uncommented host mapping lines (each containing an IP and at least one hostname).
pub fn count_active_hosts_entries(content: &str) -> usize {
    content
        .lines()
        .filter(|raw| {
            let line = raw.split('#').next().unwrap_or("").trim();
            if line.is_empty() {
                return false;
            }
            let mut parts = line.split_whitespace();
            let ip = parts.next();
            let host = parts.next();
            ip.is_some() && host.is_some()
        })
        .count()
}

pub fn get_hosts_quick_info() -> HostsQuickInfo {
    let path_buf = resolve_hosts_path();
    let path = path_buf.to_string_lossy().to_string();
    let Ok(meta) = std::fs::metadata(&path_buf) else {
        return HostsQuickInfo {
            path,
            exists: false,
            size_bytes: 0,
            modified_ts: 0,
            active_entry_count: 0,
        };
    };

    let modified_ts = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    // Guard against huge files; normal hosts files are a few KB.
    let active_entry_count = if meta.len() <= 2 * 1024 * 1024 {
        std::fs::read(&path_buf)
            .ok()
            .map(|bytes| {
                let text = String::from_utf8_lossy(&bytes);
                count_active_hosts_entries(&text)
            })
            .unwrap_or(0)
    } else {
        0
    };

    HostsQuickInfo {
        path,
        exists: true,
        size_bytes: meta.len(),
        modified_ts,
        active_entry_count,
    }
}

/// Open the Windows hosts file in Notepad.
/// When `as_admin` is true and PC Manage itself is not elevated, requests UAC only for Notepad
/// via `ShellExecuteW("runas", notepad.exe, hosts_path)` so PC Manage does not need to restart.
pub fn open_hosts_file(as_admin: bool) -> AppResult<()> {
    let hosts = resolve_hosts_path();
    if !hosts.exists() {
        return Err(AppError::NotFound(format!(
            "系统 hosts 文件不存在: {}",
            hosts.to_string_lossy()
        )));
    }

    #[cfg(windows)]
    {
        let notepad = system32_exe("notepad.exe");
        if !as_admin || is_elevated() {
            Command::new(&notepad).arg(&hosts).spawn()?;
            return Ok(());
        }

        use crate::core::toolbox::reg::to_wide_null;
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let verb = to_wide_null("runas");
        let file = to_wide_null(&notepad.to_string_lossy());
        let params = to_wide_null(&format!("\"{}\"", hosts.to_string_lossy()));

        let res = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(verb.as_ptr()),
                PCWSTR(file.as_ptr()),
                PCWSTR(params.as_ptr()),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) <= 32 {
            return Err(AppError::PermissionDenied(
                "已取消管理员授权，未能以编辑权限打开 hosts 文件".to_string(),
            ));
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = as_admin;
        Err(AppError::System("仅 Windows 支持快捷打开 hosts 文件".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_count_active_hosts_entries() {
        let sample = r#"
# Copyright (c) Microsoft Corp.
# 127.0.0.1 localhost

127.0.0.1       local.dev
::1             ip6-local.dev # inline comment
192.168.1.10    api.test admin.test
   # indented comment
invalid_single_token
"#;
        assert_eq!(count_active_hosts_entries(sample), 3);
    }
}
