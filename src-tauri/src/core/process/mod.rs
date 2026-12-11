use crate::error::{AppError, AppResult};
use crate::storage::WhitelistEntry;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimResult {
    pub target: String,
    pub trimmed_count: usize,
    pub before_bytes: u64,
    pub after_bytes: u64,
    pub freed_bytes: u64,
    pub skipped_protected: usize,
}

/// Critical Windows processes and desktop/VM host processes that must NEVER be terminated or trimmed.
const PROTECTED_PROCESS_NAMES: &[&str] = &[
    "system",
    "system idle process",
    "registry",
    "memory compression",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "lsaiso.exe",
    "winlogon.exe",
    "logonui.exe",
    "userinit.exe",
    "fontdrvhost.exe",
    "dwm.exe",
    "explorer.exe",
    "sihost.exe",
    "taskhostw.exe",
    "runtimebroker.exe",
    "startmenuexperiencehost.exe",
    "shellexperiencehost.exe",
    "searchhost.exe",
    "svchost.exe",
    "spoolsv.exe",
    "wudfhost.exe",
    "dashost.exe",
    "msmpeng.exe",
    "securityhealthservice.exe",
    "audiodg.exe",
    "ntoskrnl.exe",
    "ctfmon.exe",
    "vmmem",
    "vmmemwsl",
    "pc-manage.exe",
];

pub fn is_protected_process(pid: u32, exe_name: &str) -> bool {
    if pid <= 4 || pid == std::process::id() {
        return true;
    }
    let lower = exe_name.trim().to_lowercase();
    PROTECTED_PROCESS_NAMES.iter().any(|&p| p == lower)
}

pub fn is_whitelisted_process(exe_name: &str, whitelist: &[WhitelistEntry]) -> bool {
    let lower = exe_name.trim().to_lowercase();
    whitelist
        .iter()
        .any(|w| w.entry_type == "process" && w.value.trim().to_lowercase() == lower)
}

#[cfg(windows)]
fn query_live_exe_name(handle: windows::Win32::Foundation::HANDLE) -> Option<String> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use std::path::Path;
    use windows::core::PWSTR;
    use windows::Win32::System::Threading::{QueryFullProcessImageNameW, PROCESS_NAME_WIN32};

    let mut buf = [0u16; 512];
    let mut len = buf.len() as u32;
    let ok = unsafe {
        QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len)
            .is_ok()
    };
    if !ok || len == 0 {
        return None;
    }
    let full = OsString::from_wide(&buf[..len as usize])
        .to_string_lossy()
        .to_string();
    Path::new(&full)
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
}

#[cfg(windows)]
fn query_working_set_bytes(handle: windows::Win32::Foundation::HANDLE) -> u64 {
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};

    let mut pmc = PROCESS_MEMORY_COUNTERS_EX::default();
    let ok = unsafe {
        K32GetProcessMemoryInfo(
            handle,
            &mut pmc as *mut _ as *mut _,
            std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32,
        )
        .as_bool()
    };
    if ok {
        pmc.WorkingSetSize as u64
    } else {
        0
    }
}

/// Return freed heap pages from this process's working set back to Windows immediately
/// (e.g., right after a large disk scan completes or a scan session is cleared).
#[cfg(windows)]
pub fn trim_self_working_set() {
    use windows::Win32::System::ProcessStatus::K32EmptyWorkingSet;
    use windows::Win32::System::Threading::GetCurrentProcess;
    unsafe {
        let _ = K32EmptyWorkingSet(GetCurrentProcess());
    }
}

#[cfg(not(windows))]
pub fn trim_self_working_set() {}

/// Trim working set of a list of non-protected PIDs using Win32 `K32EmptyWorkingSet`.
#[cfg(windows)]
pub fn trim_pids(
    target_label: &str,
    items: &[(u32, String)],
    whitelist: &[WhitelistEntry],
) -> AppResult<TrimResult> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::K32EmptyWorkingSet;
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };

    let mut trimmed_count = 0usize;
    let mut before_bytes = 0u64;
    let mut after_bytes = 0u64;
    let mut skipped_protected = 0usize;

    for (pid, name) in items {
        if is_protected_process(*pid, name) || is_whitelisted_process(name, whitelist) {
            skipped_protected += 1;
            continue;
        }
        let Ok(handle) = (unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                false,
                *pid,
            )
        }) else {
            continue;
        };

        if let Some(live_name) = query_live_exe_name(handle) {
            if is_protected_process(*pid, &live_name) || is_whitelisted_process(&live_name, whitelist) {
                unsafe {
                    let _ = CloseHandle(handle);
                }
                skipped_protected += 1;
                continue;
            }
        }

        let before = query_working_set_bytes(handle);
        let ok = unsafe { K32EmptyWorkingSet(handle).as_bool() };
        let after = query_working_set_bytes(handle);
        unsafe {
            let _ = CloseHandle(handle);
        }

        if ok {
            trimmed_count += 1;
            before_bytes = before_bytes.saturating_add(before);
            after_bytes = after_bytes.saturating_add(after);
        }
    }

    Ok(TrimResult {
        target: target_label.to_string(),
        trimmed_count,
        before_bytes,
        after_bytes,
        freed_bytes: before_bytes.saturating_sub(after_bytes),
        skipped_protected,
    })
}

#[cfg(not(windows))]
pub fn trim_pids(
    target_label: &str,
    _items: &[(u32, String)],
    _whitelist: &[WhitelistEntry],
) -> AppResult<TrimResult> {
    Ok(TrimResult {
        target: target_label.to_string(),
        trimmed_count: 0,
        before_bytes: 0,
        after_bytes: 0,
        freed_bytes: 0,
        skipped_protected: 0,
    })
}

/// Terminate one or more non-protected, non-whitelisted processes.
/// Re-verifies the live OS image name on the opened handle before terminating to avoid PID-reuse races.
#[cfg(windows)]
pub fn terminate_pids(items: &[(u32, String)], whitelist: &[WhitelistEntry]) -> AppResult<usize> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, TerminateProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
    };

    let mut terminated = 0usize;
    for (pid, name) in items {
        if is_protected_process(*pid, name) {
            return Err(AppError::Protected(format!(
                "受保护的系统关键进程，禁止结束: {} (PID {})",
                name, pid
            )));
        }
        if is_whitelisted_process(name, whitelist) {
            return Err(AppError::Protected(format!(
                "该进程位于用户保护白名单中，禁止结束: {}",
                name
            )));
        }
        let expected_lower = name.trim().to_lowercase();
        if let Ok(handle) = unsafe {
            OpenProcess(
                PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION,
                false,
                *pid,
            )
        } {
            let safe_to_kill = match query_live_exe_name(handle) {
                Some(live_name) => {
                    !is_protected_process(*pid, &live_name)
                        && !is_whitelisted_process(&live_name, whitelist)
                        && (expected_lower.is_empty() || live_name == expected_lower)
                }
                None => false,
            };
            let ok = if safe_to_kill {
                unsafe { TerminateProcess(handle, 1).is_ok() }
            } else {
                false
            };
            unsafe {
                let _ = CloseHandle(handle);
            }
            if ok {
                terminated += 1;
            }
        }
    }
    if terminated == 0 {
        return Err(AppError::PermissionDenied(
            "无法结束目标进程（可能权限不足、进程已退出或受保护）".into(),
        ));
    }
    Ok(terminated)
}

#[cfg(not(windows))]
pub fn terminate_pids(_items: &[(u32, String)], _whitelist: &[WhitelistEntry]) -> AppResult<usize> {
    Err(AppError::System("Unsupported OS".into()))
}

/// Adjust process priority class on Windows.
#[cfg(windows)]
pub fn set_priority(
    items: &[(u32, String)],
    level: &str,
    whitelist: &[WhitelistEntry],
) -> AppResult<usize> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, SetPriorityClass, ABOVE_NORMAL_PRIORITY_CLASS, BELOW_NORMAL_PRIORITY_CLASS,
        HIGH_PRIORITY_CLASS, IDLE_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS, PROCESS_SET_INFORMATION,
    };

    let class = match level {
        "idle" | "low" => IDLE_PRIORITY_CLASS,
        "below_normal" => BELOW_NORMAL_PRIORITY_CLASS,
        "normal" => NORMAL_PRIORITY_CLASS,
        "above_normal" => ABOVE_NORMAL_PRIORITY_CLASS,
        "high" => HIGH_PRIORITY_CLASS,
        _ => return Err(AppError::InvalidArgument(format!("未知优先级: {}", level))),
    };

    let mut updated = 0usize;
    for (pid, name) in items {
        if is_protected_process(*pid, name) {
            return Err(AppError::Protected(format!(
                "受保护系统进程不允许调整优先级: {}",
                name
            )));
        }
        if is_whitelisted_process(name, whitelist) {
            return Err(AppError::Protected(format!(
                "该进程位于用户保护白名单中，不允许调整优先级: {}",
                name
            )));
        }
        if let Ok(handle) = unsafe { OpenProcess(PROCESS_SET_INFORMATION, false, *pid) } {
            let ok = unsafe { SetPriorityClass(handle, class).is_ok() };
            unsafe {
                let _ = CloseHandle(handle);
            }
            if ok {
                updated += 1;
            }
        }
    }
    Ok(updated)
}

#[cfg(not(windows))]
pub fn set_priority(
    _items: &[(u32, String)],
    _level: &str,
    _whitelist: &[WhitelistEntry],
) -> AppResult<usize> {
    Ok(0)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EcoModeResult {
    pub updated_count: usize,
    pub total_count: usize,
    pub enabled: bool,
}

/// Toggle Windows Efficiency Mode (EcoQoS) using `SetProcessInformation(ProcessPowerThrottling)`
/// combined with priority adjustment, matching Windows Task Manager behavior.
#[cfg(windows)]
pub fn set_eco_mode(
    items: &[(u32, String)],
    enabled: bool,
    whitelist: &[WhitelistEntry],
) -> AppResult<EcoModeResult> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, ProcessPowerThrottling, SetPriorityClass, SetProcessInformation,
        IDLE_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS, PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
        PROCESS_SET_INFORMATION,
    };

    let mut updated = 0usize;
    let total = items.len();
    for (pid, name) in items {
        if is_protected_process(*pid, name) {
            return Err(AppError::Protected(format!(
                "受保护系统进程不允许切换能效模式: {}",
                name
            )));
        }
        if is_whitelisted_process(name, whitelist) {
            return Err(AppError::Protected(format!(
                "该进程位于用户保护白名单中，不允许切换能效模式: {}",
                name
            )));
        }
        if let Ok(handle) = unsafe { OpenProcess(PROCESS_SET_INFORMATION, false, *pid) } {
            let state = PROCESS_POWER_THROTTLING_STATE {
                Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
                ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
                StateMask: if enabled {
                    PROCESS_POWER_THROTTLING_EXECUTION_SPEED
                } else {
                    0
                },
            };
            let ok_eco = unsafe {
                SetProcessInformation(
                    handle,
                    ProcessPowerThrottling,
                    &state as *const _ as *const _,
                    std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
                )
                .is_ok()
            };
            let ok_prio = unsafe {
                SetPriorityClass(
                    handle,
                    if enabled {
                        IDLE_PRIORITY_CLASS
                    } else {
                        NORMAL_PRIORITY_CLASS
                    },
                )
                .is_ok()
            };
            unsafe {
                let _ = CloseHandle(handle);
            }
            if ok_eco || ok_prio {
                updated += 1;
            }
        }
    }
    if updated == 0 && total > 0 {
        return Err(AppError::PermissionDenied(
            "未能切换该应用的能效模式（目标进程可能需要管理员权限）".into(),
        ));
    }
    Ok(EcoModeResult {
        updated_count: updated,
        total_count: total,
        enabled,
    })
}

#[cfg(not(windows))]
pub fn set_eco_mode(
    items: &[(u32, String)],
    enabled: bool,
    _whitelist: &[WhitelistEntry],
) -> AppResult<EcoModeResult> {
    Ok(EcoModeResult {
        updated_count: 0,
        total_count: items.len(),
        enabled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protects_critical_windows_processes() {
        assert!(is_protected_process(4, "System"));
        assert!(is_protected_process(620, "CSRSS.EXE"));
        assert!(is_protected_process(800, "lsass.exe"));
        assert!(is_protected_process(900, "explorer.exe"));
        assert!(is_protected_process(901, "VmmemWSL"));
        assert!(is_protected_process(std::process::id(), "anything.exe"));
        assert!(!is_protected_process(12345, "chrome.exe"));
    }

    #[test]
    fn blocks_terminating_whitelisted_process() {
        let wl = vec![WhitelistEntry {
            id: 1,
            entry_type: "process".into(),
            value: "obs64.exe".into(),
            note: "recording".into(),
            created_at: "".into(),
        }];
        let res = terminate_pids(&[(99999, "OBS64.EXE".into())], &wl);
        assert!(matches!(res, Err(AppError::Protected(_))));
    }
}
