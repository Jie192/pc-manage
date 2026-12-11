use crate::core::process::is_protected_process;
use chrono::Utc;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMemorySnapshot {
    pub timestamp_ms: i64,
    pub total_physical: u64,
    pub used_physical: u64,
    pub available_physical: u64,
    pub commit_total: u64,
    pub commit_limit: u64,
    pub kernel_paged: u64,
    pub kernel_nonpaged: u64,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMemoryItem {
    pub pid: u32,
    pub parent_pid: u32,
    pub name: String,
    pub exe_path: Option<String>,
    pub private_working_set: u64,
    pub working_set: u64,
    pub commit_bytes: u64,
    pub priority: String,
    pub is_eco_mode: bool,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppMemoryGroup {
    pub group_key: String,
    pub display_name: String,
    pub exe_name: String,
    pub exe_path: Option<String>,
    pub process_count: usize,
    pub private_working_set: u64,
    pub working_set: u64,
    pub commit_bytes: u64,
    pub trend_delta_5m: i64,
    pub priority: String,
    pub is_eco_mode: bool,
    pub is_protected: bool,
    pub processes: Vec<ProcessMemoryItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemorySnapshotPayload {
    pub system: SystemMemorySnapshot,
    pub apps: Vec<AppMemoryGroup>,
    pub self_memory_bytes: u64,
}

fn friendly_app_name(exe_name: &str) -> String {
    match exe_name.to_lowercase().as_str() {
        "chrome.exe" => "Google Chrome".into(),
        "msedge.exe" => "Microsoft Edge".into(),
        "firefox.exe" => "Mozilla Firefox".into(),
        "code.exe" => "Visual Studio Code".into(),
        "wechat.exe" | "weixin.exe" => "微信 (WeChat)".into(),
        "qq.exe" => "QQ".into(),
        "feishu.exe" | "lark.exe" => "飞书".into(),
        "dingtalk.exe" => "钉钉".into(),
        "explorer.exe" => "Windows 资源管理器".into(),
        "vmmem" | "vmmemwsl" => "WSL2 / Docker 虚拟机".into(),
        "docker desktop.exe" => "Docker Desktop".into(),
        "steam.exe" | "steamwebhelper.exe" => "Steam".into(),
        "msmpeng.exe" => "Windows Defender".into(),
        "svchost.exe" => "Windows 服务宿主 (svchost)".into(),
        "pc-manage.exe" => "PC Manage (本软件)".into(),
        "node.exe" => "Node.js".into(),
        "python.exe" => "Python".into(),
        "rust-analyzer.exe" => "Rust Analyzer".into(),
        "idea64.exe" => "IntelliJ IDEA".into(),
        "webstorm64.exe" => "WebStorm".into(),
        "wps.exe" => "WPS Office".into(),
        "winword.exe" => "Microsoft Word".into(),
        "excel.exe" => "Microsoft Excel".into(),
        "powerpnt.exe" => "Microsoft PowerPoint".into(),
        _ => exe_name
            .strip_suffix(".exe")
            .or_else(|| exe_name.strip_suffix(".EXE"))
            .unwrap_or(exe_name)
            .to_string(),
    }
}

#[cfg(windows)]
pub fn collect_system_memory() -> SystemMemorySnapshot {
    use windows::Win32::System::ProcessStatus::{K32GetPerformanceInfo, PERFORMANCE_INFORMATION};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

    let now_ms = Utc::now().timestamp_millis();
    let mut mem = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let _ = unsafe { GlobalMemoryStatusEx(&mut mem) };

    let total_physical = mem.ullTotalPhys;
    let available_physical = mem.ullAvailPhys;
    let used_physical = total_physical.saturating_sub(available_physical);
    let usage_percent = if total_physical > 0 {
        (used_physical as f64 / total_physical as f64 * 100.0) as f32
    } else {
        0.0
    };

    let mut perf = PERFORMANCE_INFORMATION {
        cb: std::mem::size_of::<PERFORMANCE_INFORMATION>() as u32,
        ..Default::default()
    };
    let ok_perf = unsafe { K32GetPerformanceInfo(&mut perf, perf.cb).as_bool() };
    let (commit_total, commit_limit, kernel_paged, kernel_nonpaged) = if ok_perf {
        let ps = perf.PageSize as u64;
        (
            (perf.CommitTotal as u64).saturating_mul(ps),
            (perf.CommitLimit as u64).saturating_mul(ps),
            (perf.KernelPaged as u64).saturating_mul(ps),
            (perf.KernelNonpaged as u64).saturating_mul(ps),
        )
    } else {
        (0, 0, 0, 0)
    };

    SystemMemorySnapshot {
        timestamp_ms: now_ms,
        total_physical,
        used_physical,
        available_physical,
        commit_total,
        commit_limit,
        kernel_paged,
        kernel_nonpaged,
        usage_percent,
    }
}

#[cfg(not(windows))]
pub fn collect_system_memory() -> SystemMemorySnapshot {
    SystemMemorySnapshot {
        timestamp_ms: Utc::now().timestamp_millis(),
        total_physical: 0,
        used_physical: 0,
        available_physical: 0,
        commit_total: 0,
        commit_limit: 0,
        kernel_paged: 0,
        kernel_nonpaged: 0,
        usage_percent: 0.0,
    }
}

#[cfg(windows)]
fn priority_label(class: u32) -> (&'static str, bool) {
    use windows::Win32::System::Threading::{
        ABOVE_NORMAL_PRIORITY_CLASS, BELOW_NORMAL_PRIORITY_CLASS, HIGH_PRIORITY_CLASS,
        IDLE_PRIORITY_CLASS, REALTIME_PRIORITY_CLASS,
    };
    if class == IDLE_PRIORITY_CLASS.0 {
        ("低", true)
    } else if class == BELOW_NORMAL_PRIORITY_CLASS.0 {
        ("低于正常", false)
    } else if class == ABOVE_NORMAL_PRIORITY_CLASS.0 {
        ("高于正常", false)
    } else if class == HIGH_PRIORITY_CLASS.0 {
        ("高", false)
    } else if class == REALTIME_PRIORITY_CLASS.0 {
        ("实时", false)
    } else {
        ("正常", false)
    }
}

#[cfg(windows)]
pub fn collect_processes() -> Vec<ProcessMemoryItem> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};
    use windows::Win32::System::Threading::{
        GetPriorityClass, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
        return Vec::new();
    };

    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };

    let mut items = Vec::with_capacity(256);
    let mut path_buf = [0u16; 512];
    if unsafe { Process32FirstW(snap, &mut entry).is_ok() } {
        loop {
            let pid = entry.th32ProcessID;
            let parent_pid = entry.th32ParentProcessID;
            let end = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            let name = OsString::from_wide(&entry.szExeFile[..end])
                .to_string_lossy()
                .to_string();

            if pid > 0 {
                let mut working_set = 0u64;
                let mut commit_bytes = 0u64;
                let mut private_ws = 0u64;
                let mut exe_path = None;
                let mut priority = "正常".to_string();
                let mut is_eco_mode = false;

                if let Ok(handle) =
                    unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }
                {
                    let mut pmc = PROCESS_MEMORY_COUNTERS_EX::default();
                    let ok_mem = unsafe {
                        K32GetProcessMemoryInfo(
                            handle,
                            &mut pmc as *mut _ as *mut _,
                            std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32,
                        )
                        .as_bool()
                    };
                    if ok_mem {
                        working_set = pmc.WorkingSetSize as u64;
                        commit_bytes = pmc.PrivateUsage as u64;
                        // Align closely with Task Manager Active Private Working Set on Windows 10/11
                        private_ws = if commit_bytes > 0 {
                            working_set.min(commit_bytes)
                        } else {
                            working_set
                        };
                    }

                    let mut path_len = path_buf.len() as u32;
                    if unsafe {
                        QueryFullProcessImageNameW(
                            handle,
                            PROCESS_NAME_WIN32,
                            PWSTR(path_buf.as_mut_ptr()),
                            &mut path_len,
                        )
                        .is_ok()
                    } {
                        exe_path = Some(
                            OsString::from_wide(&path_buf[..path_len as usize])
                                .to_string_lossy()
                                .to_string(),
                        );
                    }

                    let pclass = unsafe { GetPriorityClass(handle) };
                    if pclass != 0 {
                        let (lbl, eco_hint) = priority_label(pclass);
                        priority = lbl.to_string();
                        is_eco_mode = eco_hint;
                    }

                    unsafe {
                        let _ = CloseHandle(handle);
                    }
                }

                let protected = is_protected_process(pid, &name);
                items.push(ProcessMemoryItem {
                    pid,
                    parent_pid,
                    name,
                    exe_path,
                    private_working_set: private_ws,
                    working_set,
                    commit_bytes,
                    priority: if protected {
                        "系统关键".to_string()
                    } else {
                        priority
                    },
                    is_eco_mode,
                    is_protected: protected,
                });
            }

            if unsafe { Process32NextW(snap, &mut entry).is_err() } {
                break;
            }
        }
    }

    unsafe {
        let _ = CloseHandle(snap);
    }

    items
}

#[cfg(not(windows))]
pub fn collect_processes() -> Vec<ProcessMemoryItem> {
    Vec::new()
}

/// Groups multi-process apps (Chrome, Edge, VS Code, Electron, etc.) and tracks 5-minute memory trends.
pub struct MemoryTracker {
    trend_history: HashMap<String, VecDeque<(i64, u64)>>,
    system_history: VecDeque<SystemMemorySnapshot>,
}

impl Default for MemoryTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl MemoryTracker {
    pub fn new() -> Self {
        Self {
            trend_history: HashMap::new(),
            system_history: VecDeque::with_capacity(120),
        }
    }

    pub fn get_system_history(&self) -> Vec<SystemMemorySnapshot> {
        self.system_history.iter().cloned().collect()
    }

    pub fn sample_now(&mut self) -> MemorySnapshotPayload {
        let system = collect_system_memory();
        let processes = collect_processes();
        let now_sec = system.timestamp_ms / 1000;
        let self_pid = std::process::id();

        let self_memory_bytes = processes
            .iter()
            .find(|p| p.pid == self_pid)
            .map(|p| p.private_working_set)
            .unwrap_or(0);

        if self.system_history.len() >= 120 {
            self.system_history.pop_front();
        }
        self.system_history.push_back(system.clone());

        let apps = self.group_and_update_trends(processes, now_sec);

        MemorySnapshotPayload {
            system,
            apps,
            self_memory_bytes,
        }
    }

    pub fn group_and_update_trends(
        &mut self,
        processes: Vec<ProcessMemoryItem>,
        now_sec: i64,
    ) -> Vec<AppMemoryGroup> {
        let mut by_key: HashMap<String, Vec<ProcessMemoryItem>> = HashMap::new();
        for proc_item in processes {
            let key = proc_item.name.to_lowercase();
            by_key.entry(key).or_default().push(proc_item);
        }

        let cutoff = now_sec - 300; // 5-minute rolling window
        let mut groups = Vec::with_capacity(by_key.len());

        for (group_key, mut list) in by_key {
            list.sort_by(|a, b| b.private_working_set.cmp(&a.private_working_set));
            let first = &list[0];
            let exe_name = first.name.clone();
            let exe_path = list.iter().find_map(|p| p.exe_path.clone());
            let private_ws: u64 = list.iter().map(|p| p.private_working_set).sum();
            let working_set: u64 = list.iter().map(|p| p.working_set).sum();
            let commit_bytes: u64 = list.iter().map(|p| p.commit_bytes).sum();
            let is_protected = list.iter().any(|p| p.is_protected);
            // Consider a multi-process app in Eco Mode if any of its accessible processes are throttled/idle
            let is_eco_mode = !is_protected && list.iter().any(|p| p.is_eco_mode);
            let priority = if is_protected {
                "系统关键".to_string()
            } else {
                first.priority.clone()
            };

            let hist = self.trend_history.entry(group_key.clone()).or_default();
            hist.push_back((now_sec, private_ws));
            while hist.front().is_some_and(|(ts, _)| *ts < cutoff) {
                hist.pop_front();
            }
            let trend_delta_5m = if let Some((_, oldest_bytes)) = hist.front() {
                private_ws as i64 - *oldest_bytes as i64
            } else {
                0
            };

            groups.push(AppMemoryGroup {
                group_key,
                display_name: friendly_app_name(&exe_name),
                exe_name,
                exe_path,
                process_count: list.len(),
                private_working_set: private_ws,
                working_set,
                commit_bytes,
                trend_delta_5m,
                priority,
                is_eco_mode,
                is_protected,
                processes: list,
            });
        }

        groups.sort_by(|a, b| b.private_working_set.cmp(&a.private_working_set));
        groups
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_multi_process_apps_and_detects_5m_growth() {
        let mut tracker = MemoryTracker::new();
        let make_proc = |pid: u32, ws: u64| ProcessMemoryItem {
            pid,
            parent_pid: 1,
            name: "chrome.exe".into(),
            exe_path: Some(r"C:\Program Files\Google\Chrome\chrome.exe".into()),
            private_working_set: ws,
            working_set: ws,
            commit_bytes: ws,
            priority: "正常".into(),
            is_eco_mode: false,
            is_protected: false,
        };

        let g1 = tracker.group_and_update_trends(
            vec![make_proc(100, 500_000_000), make_proc(101, 300_000_000)],
            1000,
        );
        assert_eq!(g1.len(), 1);
        assert_eq!(g1[0].display_name, "Google Chrome");
        assert_eq!(g1[0].process_count, 2);
        assert_eq!(g1[0].private_working_set, 800_000_000);
        assert_eq!(g1[0].trend_delta_5m, 0);

        let g2 = tracker.group_and_update_trends(
            vec![make_proc(100, 900_000_000), make_proc(101, 300_000_000)],
            1120,
        );
        assert_eq!(g2[0].trend_delta_5m, 400_000_000);
    }
}
