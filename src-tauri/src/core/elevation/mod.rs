use crate::error::{AppError, AppResult};
use std::process::Command;

/// Check whether the current process is running with Administrator privileges on Windows.
#[cfg(windows)]
pub fn is_elevated() -> bool {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut ret_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_elevated() -> bool {
    false
}

/// Request UAC elevation by launching a fresh elevated instance of this application.
#[cfg(windows)]
pub fn relaunch_as_admin() -> AppResult<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let exe = std::env::current_exe()?;
    let verb: Vec<u16> = std::ffi::OsStr::new("runas")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let file: Vec<u16> = exe
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (result.0 as isize) <= 32 {
        return Err(AppError::PermissionDenied(
            "用户取消了管理员授权或 UAC 提权失败".to_string(),
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn relaunch_as_admin() -> AppResult<()> {
    Err(AppError::PermissionDenied("仅 Windows 支持 UAC 提权".to_string()))
}

/// Open a file or directory in Windows Explorer, highlighting the target item.
pub fn reveal_in_explorer(path: &str) -> AppResult<()> {
    let p = std::path::Path::new(path);
    if !p.exists() {
        return Err(AppError::NotFound(format!("路径不存在: {}", path)));
    }
    #[cfg(windows)]
    {
        let win = std::env::var("SystemRoot")
            .or_else(|_| std::env::var("WINDIR"))
            .unwrap_or_else(|_| r"C:\Windows".to_string());
        let explorer = std::path::PathBuf::from(win).join("explorer.exe");
        if p.is_file() {
            Command::new(&explorer)
                .arg(format!("/select,{}", path))
                .spawn()?;
        } else {
            Command::new(&explorer).arg(path).spawn()?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err(AppError::System("Unsupported OS".into()))
    }
}
