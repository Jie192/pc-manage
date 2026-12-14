use crate::error::{AppError, AppResult};

/// Open the native Windows folder selection dialog (`IFileOpenDialog` with `FOS_PICKFOLDERS`).
/// Returns `Ok(None)` when the user cancels the dialog.
#[cfg(windows)]
pub fn pick_folder(title: Option<&str>, initial_dir: Option<&str>) -> AppResult<Option<String>> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Foundation::ERROR_CANCELLED;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName,
        FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let _guard = ComGuard(init_hr.is_ok());

        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| AppError::System(format!("无法创建系统文件夹选择对话框: {}", e)))?;

        if let Ok(mut opts) = dialog.GetOptions() {
            opts |= FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST;
            let _ = dialog.SetOptions(opts);
        }

        let dialog_title = title.unwrap_or("选择目录");
        let title_wide = to_wide(dialog_title);
        let _ = dialog.SetTitle(PCWSTR(title_wide.as_ptr()));

        if let Some(dir) = initial_dir {
            let trimmed = dir.trim();
            if !trimmed.is_empty() && std::path::Path::new(trimmed).exists() {
                let dir_wide = to_wide(trimmed);
                if let Ok(folder_item) =
                    SHCreateItemFromParsingName::<PCWSTR, _, IShellItem>(PCWSTR(dir_wide.as_ptr()), None)
                {
                    let _ = dialog.SetFolder(&folder_item);
                }
            }
        }

        match dialog.Show(None) {
            Ok(()) => {}
            Err(err) if err.code() == ERROR_CANCELLED.to_hresult() => {
                return Ok(None);
            }
            Err(err) => {
                return Err(AppError::System(format!("打开文件夹选择器失败: {}", err)));
            }
        }

        let item = dialog
            .GetResult()
            .map_err(|e| AppError::System(format!("读取所选目录失败: {}", e)))?;
        let display_name: PWSTR = item
            .GetDisplayName(SIGDN_FILESYSPATH)
            .map_err(|e| AppError::System(format!("解析目录路径失败: {}", e)))?;

        let path_str = display_name
            .to_string()
            .map_err(|e| AppError::System(format!("解码目录路径失败: {}", e)))?;
        CoTaskMemFree(Some(display_name.0 as *const _));

        let trimmed = path_str.trim().to_string();
        if trimmed.is_empty() {
            Ok(None)
        } else {
            Ok(Some(trimmed))
        }
    }
}

#[cfg(not(windows))]
pub fn pick_folder(_title: Option<&str>, _initial_dir: Option<&str>) -> AppResult<Option<String>> {
    Err(AppError::System("当前仅支持在 Windows 上打开系统目录选择器".into()))
}
