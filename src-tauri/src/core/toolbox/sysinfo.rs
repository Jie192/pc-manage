use crate::error::{AppError, AppResult};
use chrono::{Duration, Utc};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSummary {
    pub os_name: String,
    pub display_version: String,
    pub build_number: String,
    pub architecture: String,
    pub hostname: String,
    pub username: String,
    pub cpu_name: String,
    pub cpu_base_mhz: u32,
    pub physical_cores: u32,
    pub logical_processors: u32,
    pub gpus: Vec<String>,
    pub system_manufacturer: String,
    pub system_model: String,
    pub motherboard: String,
    pub bios_version: String,
    pub total_memory_bytes: u64,
    pub available_memory_bytes: u64,
    pub uptime_seconds: u64,
    pub boot_time_iso: String,
}

/// Windows 11 keeps "Windows 10 ..." in registry `ProductName`; normalize it when Build >= 22000.
pub fn normalize_windows_product_name(raw_product_name: &str, build_num: u32) -> String {
    let trimmed = raw_product_name.trim();
    if trimmed.is_empty() {
        return if build_num >= 22000 {
            "Windows 11".to_string()
        } else {
            "Windows".to_string()
        };
    }
    if build_num >= 22000 && trimmed.contains("Windows 10") {
        trimmed.replacen("Windows 10", "Windows 11", 1)
    } else {
        trimmed.to_string()
    }
}

pub fn format_build_string(current_build: &str, ubr: Option<u32>) -> String {
    let base = current_build.trim();
    if base.is_empty() {
        return "—".to_string();
    }
    match ubr {
        Some(rev) => format!("{}.{}", base, rev),
        None => base.to_string(),
    }
}

#[cfg(windows)]
fn count_physical_cores(fallback_logical: u32) -> u32 {
    use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    use windows::Win32::System::SystemInformation::{
        GetLogicalProcessorInformationEx, RelationProcessorCore, SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
    };

    let mut len = 0u32;
    let first = unsafe { GetLogicalProcessorInformationEx(RelationProcessorCore, None, &mut len) };
    if first.is_ok() || len == 0 {
        return fallback_logical;
    }
    if unsafe { windows::Win32::Foundation::GetLastError() } != ERROR_INSUFFICIENT_BUFFER {
        return fallback_logical;
    }

    let mut buf = vec![0u8; len as usize];
    let ok = unsafe {
        GetLogicalProcessorInformationEx(
            RelationProcessorCore,
            Some(buf.as_mut_ptr() as *mut SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX),
            &mut len,
        )
    };
    if ok.is_err() {
        return fallback_logical;
    }

    let mut cores = 0u32;
    let mut offset = 0usize;
    while offset + std::mem::size_of::<SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX>() <= len as usize {
        let info =
            unsafe { &*(buf.as_ptr().add(offset) as *const SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX) };
        if info.Size == 0 {
            break;
        }
        cores += 1;
        offset += info.Size as usize;
    }

    if cores > 0 { cores } else { fallback_logical }
}

fn is_virtual_or_software_gpu(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    const SKIP_KEYWORDS: &[&str] = &[
        "microsoft basic render",
        "microsoft basic display",
        "orayidd",
        "sunlogin",
        "todesk",
        "parsec virtual",
        "iddsample",
        "virtual display",
        "mirror driver",
        "rdpdd",
        "teamviewer",
        "citrix indirect",
        "spacedesk",
    ];
    SKIP_KEYWORDS.iter().any(|kw| lower.contains(kw))
}

/// Deduplicate and rank detected GPUs: real hardware GPUs (sorted by VRAM desc, discrete before iGPU)
/// come first; virtual display drivers are omitted whenever at least one real GPU is present.
pub fn normalize_gpu_list(mut raw: Vec<(String, u64)>) -> Vec<String> {
    raw.retain(|(name, _)| !name.trim().is_empty());
    for (name, _) in &mut raw {
        *name = name.trim().to_string();
    }

    let has_real = raw.iter().any(|(name, _)| !is_virtual_or_software_gpu(name));
    if has_real {
        raw.retain(|(name, _)| !is_virtual_or_software_gpu(name));
    }

    // Sort highest dedicated VRAM first (discrete GPUs ahead of integrated GPUs)
    raw.sort_by(|a, b| b.1.cmp(&a.1));

    let mut out = Vec::new();
    for (name, _) in raw {
        if !out.iter().any(|existing: &String| existing.eq_ignore_ascii_case(&name)) {
            out.push(name);
        }
    }
    out
}

#[cfg(windows)]
fn read_gpus_via_dxgi() -> Vec<(String, u64)> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
    };

    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return Vec::new();
    };

    let mut result = Vec::new();
    let mut idx = 0u32;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(idx) } {
        idx += 1;
        if let Ok(desc) = unsafe { adapter.GetDesc1() } {
            if (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
                continue;
            }
            let end = desc
                .Description
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(desc.Description.len());
            let name = OsString::from_wide(&desc.Description[..end])
                .to_string_lossy()
                .trim()
                .to_string();
            if !name.is_empty() {
                result.push((name, desc.DedicatedVideoMemory as u64));
            }
        }
    }
    result
}

#[cfg(windows)]
fn read_gpus_via_gdi() -> Vec<(String, u64)> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayDevicesW, DISPLAY_DEVICEW, DISPLAY_DEVICE_MIRRORING_DRIVER,
    };

    let mut result = Vec::new();
    let mut idx = 0u32;
    loop {
        let mut dev = DISPLAY_DEVICEW {
            cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
            ..Default::default()
        };
        let ok = unsafe { EnumDisplayDevicesW(PCWSTR::null(), idx, &mut dev, 0) };
        if !ok.as_bool() {
            break;
        }
        idx += 1;
        if (dev.StateFlags & DISPLAY_DEVICE_MIRRORING_DRIVER) != 0 {
            continue;
        }
        let end = dev
            .DeviceString
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(dev.DeviceString.len());
        let name = OsString::from_wide(&dev.DeviceString[..end])
            .to_string_lossy()
            .trim()
            .to_string();
        if !name.is_empty() {
            result.push((name, 0));
        }
    }
    result
}

#[cfg(windows)]
fn read_gpu_names() -> Vec<String> {
    let mut found = read_gpus_via_dxgi();
    if found.is_empty() {
        found = read_gpus_via_gdi();
    }
    normalize_gpu_list(found)
}

#[cfg(windows)]
pub fn read_cpu_static_info() -> (String, u32, u32) {
    use crate::core::toolbox::reg;
    use windows::Win32::System::Registry::HKEY_LOCAL_MACHINE;

    const CPU0: &str = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0";
    let cpu_name = reg::read_string(HKEY_LOCAL_MACHINE, CPU0, "ProcessorNameString")
        .unwrap_or_else(|| "未知处理器".to_string())
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let logical_processors = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1);
    let physical_cores = count_physical_cores(logical_processors);
    (cpu_name, physical_cores, logical_processors)
}

#[cfg(not(windows))]
pub fn read_cpu_static_info() -> (String, u32, u32) {
    let logical = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1);
    ("CPU".to_string(), logical, logical)
}

#[cfg(windows)]
pub fn get_system_summary() -> AppResult<SystemSummary> {
    use crate::core::toolbox::reg;
    use windows::Win32::System::Registry::HKEY_LOCAL_MACHINE;
    use windows::Win32::System::SystemInformation::{
        GetTickCount64, GlobalMemoryStatusEx, MEMORYSTATUSEX,
    };

    const NT_CV: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    const CPU0: &str = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0";
    const BIOS_KEY: &str = r"HARDWARE\DESCRIPTION\System\BIOS";

    let raw_product = reg::read_string(HKEY_LOCAL_MACHINE, NT_CV, "ProductName").unwrap_or_default();
    let current_build =
        reg::read_string(HKEY_LOCAL_MACHINE, NT_CV, "CurrentBuildNumber").unwrap_or_default();
    let build_num: u32 = current_build.trim().parse().unwrap_or(0);
    let ubr = reg::read_dword(HKEY_LOCAL_MACHINE, NT_CV, "UBR");
    let display_version = reg::read_string(HKEY_LOCAL_MACHINE, NT_CV, "DisplayVersion")
        .or_else(|| reg::read_string(HKEY_LOCAL_MACHINE, NT_CV, "ReleaseId"))
        .unwrap_or_default()
        .trim()
        .to_string();

    let os_name = normalize_windows_product_name(&raw_product, build_num);
    let build_number = format_build_string(&current_build, ubr);

    let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "—".to_string());
    let username = std::env::var("USERNAME").unwrap_or_else(|_| "—".to_string());

    let (cpu_name, physical_cores, logical_processors) = read_cpu_static_info();
    let cpu_base_mhz = reg::read_dword(HKEY_LOCAL_MACHINE, CPU0, "~MHz").unwrap_or(0);

    let system_manufacturer =
        reg::read_string(HKEY_LOCAL_MACHINE, BIOS_KEY, "SystemManufacturer")
            .unwrap_or_default()
            .trim()
            .to_string();
    let system_model = reg::read_string(HKEY_LOCAL_MACHINE, BIOS_KEY, "SystemProductName")
        .unwrap_or_default()
        .trim()
        .to_string();
    let board_vendor = reg::read_string(HKEY_LOCAL_MACHINE, BIOS_KEY, "BaseBoardManufacturer")
        .unwrap_or_default()
        .trim()
        .to_string();
    let board_product = reg::read_string(HKEY_LOCAL_MACHINE, BIOS_KEY, "BaseBoardProduct")
        .unwrap_or_default()
        .trim()
        .to_string();
    let motherboard = [board_vendor, board_product]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let bios_version = reg::read_string(HKEY_LOCAL_MACHINE, BIOS_KEY, "BIOSVersion")
        .unwrap_or_default()
        .trim()
        .to_string();

    let gpus = read_gpu_names();

    let mut mem = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let (total_memory_bytes, available_memory_bytes) =
        if unsafe { GlobalMemoryStatusEx(&mut mem) }.is_ok() {
            (mem.ullTotalPhys, mem.ullAvailPhys)
        } else {
            (0, 0)
        };

    let uptime_ms = unsafe { GetTickCount64() };
    let uptime_seconds = uptime_ms / 1000;
    let boot_time_iso = (Utc::now() - Duration::seconds(uptime_seconds as i64)).to_rfc3339();

    Ok(SystemSummary {
        os_name,
        display_version,
        build_number,
        architecture: std::env::consts::ARCH.to_string(),
        hostname,
        username,
        cpu_name,
        cpu_base_mhz,
        physical_cores,
        logical_processors,
        gpus,
        system_manufacturer,
        system_model,
        motherboard,
        bios_version,
        total_memory_bytes,
        available_memory_bytes,
        uptime_seconds,
        boot_time_iso,
    })
}

#[cfg(not(windows))]
pub fn get_system_summary() -> AppResult<SystemSummary> {
    Err(AppError::System("仅 Windows 支持系统硬件摘要采集".into()))
}

/// Safely open a whitelisted Windows Settings URI (`ms-settings:*`).
pub fn open_windows_settings(uri: &str) -> AppResult<()> {
    const ALLOWED: &[&str] = &[
        "ms-settings:about",
        "ms-settings:network",
        "ms-settings:network-proxy",
        "ms-settings:startupapps",
        "ms-settings:storagesense",
    ];
    if !ALLOWED.contains(&uri) {
        return Err(AppError::InvalidArgument(format!(
            "不支持的系统设置入口: {}",
            uri
        )));
    }

    #[cfg(windows)]
    {
        use crate::core::toolbox::reg::to_wide_null;
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let op = to_wide_null("open");
        let target = to_wide_null(uri);
        let res = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(op.as_ptr()),
                PCWSTR(target.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) <= 32 {
            return Err(AppError::System(format!("无法打开系统设置: {}", uri)));
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err(AppError::System("仅 Windows 支持打开系统设置".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_windows_product_name() {
        assert_eq!(
            normalize_windows_product_name("Windows 10 Pro", 22631),
            "Windows 11 Pro"
        );
        assert_eq!(
            normalize_windows_product_name("Windows 10 Pro", 19045),
            "Windows 10 Pro"
        );
        assert_eq!(
            normalize_windows_product_name("Windows 11 Home", 26100),
            "Windows 11 Home"
        );
    }

    #[test]
    fn test_format_build_string() {
        assert_eq!(format_build_string("26100", Some(2605)), "26100.2605");
        assert_eq!(format_build_string("19045", None), "19045");
        assert_eq!(format_build_string("", Some(1)), "—");
    }

    #[test]
    fn test_normalize_gpu_list_filters_virtual_and_ranks_vram() {
        let igpu_with_virtual = normalize_gpu_list(vec![
            ("OrayIddDriver Device".to_string(), 0),
            ("Intel(R) UHD Graphics 630".to_string(), 128 * 1024 * 1024),
            ("Microsoft Basic Render Driver".to_string(), 0),
        ]);
        assert_eq!(igpu_with_virtual, vec!["Intel(R) UHD Graphics 630"]);

        let hybrid = normalize_gpu_list(vec![
            ("Intel(R) UHD Graphics 630".to_string(), 128 * 1024 * 1024),
            ("NVIDIA GeForce RTX 4060".to_string(), 8 * 1024 * 1024 * 1024),
        ]);
        assert_eq!(
            hybrid,
            vec!["NVIDIA GeForce RTX 4060", "Intel(R) UHD Graphics 630"]
        );
    }
}
