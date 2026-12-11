use crate::error::AppResult;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub mount_point: String,
    pub label: String,
    pub fs_type: String,
    pub drive_kind: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub usage_percent: f32,
}

#[cfg(windows)]
pub fn list_drives() -> AppResult<Vec<DriveInfo>> {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDriveStringsW, GetVolumeInformationW,
    };

    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;
    const DRIVE_REMOTE: u32 = 4;
    const DRIVE_CDROM: u32 = 5;
    const DRIVE_RAMDISK: u32 = 6;

    let mut buffer = vec![0u16; 512];
    let len = unsafe { GetLogicalDriveStringsW(Some(&mut buffer)) } as usize;
    if len == 0 {
        return Ok(Vec::new());
    }

    let mut drives = Vec::new();
    let slice = &buffer[..len.min(buffer.len())];
    for part in slice.split(|&c| c == 0) {
        if part.is_empty() {
            continue;
        }
        let mount_point = OsString::from_wide(part).to_string_lossy().to_string();
        let wide_root: Vec<u16> = std::ffi::OsStr::new(&mount_point)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let dtype = unsafe { GetDriveTypeW(PCWSTR(wide_root.as_ptr())) };
        let drive_kind = match dtype {
            DRIVE_FIXED => "本地磁盘",
            DRIVE_REMOVABLE => "移动磁盘",
            DRIVE_REMOTE => "网络驱动器",
            DRIVE_RAMDISK => "内存盘",
            DRIVE_CDROM => continue, // Skip empty optical drives
            _ => "其他磁盘",
        };

        let mut free_avail = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        let ok_space = unsafe {
            GetDiskFreeSpaceExW(
                PCWSTR(wide_root.as_ptr()),
                Some(&mut free_avail),
                Some(&mut total_bytes),
                Some(&mut total_free),
            )
            .is_ok()
        };
        if !ok_space || total_bytes == 0 {
            continue;
        }

        let mut vol_name_buf = vec![0u16; 256];
        let mut fs_name_buf = vec![0u16; 64];
        let ok_vol = unsafe {
            GetVolumeInformationW(
                PCWSTR(wide_root.as_ptr()),
                Some(&mut vol_name_buf),
                None,
                None,
                None,
                Some(&mut fs_name_buf),
            )
            .is_ok()
        };

        let label = if ok_vol {
            let end = vol_name_buf.iter().position(|&c| c == 0).unwrap_or(0);
            let s = OsString::from_wide(&vol_name_buf[..end])
                .to_string_lossy()
                .trim()
                .to_string();
            if s.is_empty() {
                "本地卷".to_string()
            } else {
                s
            }
        } else {
            "本地卷".to_string()
        };

        let fs_type = if ok_vol {
            let end = fs_name_buf.iter().position(|&c| c == 0).unwrap_or(0);
            let s = OsString::from_wide(&fs_name_buf[..end])
                .to_string_lossy()
                .trim()
                .to_string();
            if s.is_empty() { "UNKNOWN".to_string() } else { s }
        } else {
            "UNKNOWN".to_string()
        };

        let used_bytes = total_bytes.saturating_sub(free_avail);
        let usage_percent = (used_bytes as f64 / total_bytes as f64 * 100.0) as f32;

        drives.push(DriveInfo {
            mount_point,
            label,
            fs_type,
            drive_kind: drive_kind.to_string(),
            total_bytes,
            available_bytes: free_avail,
            used_bytes,
            usage_percent,
        });
    }

    Ok(drives)
}

#[cfg(not(windows))]
pub fn list_drives() -> AppResult<Vec<DriveInfo>> {
    Ok(Vec::new())
}
