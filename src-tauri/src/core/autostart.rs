use crate::error::{AppError, AppResult};
use std::path::PathBuf;

const SHORTCUT_FILE_NAME: &str = "PC Manage.lnk";

/// Locate the per-user Windows Startup folder (`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup`).
/// Purely read-only path computation; this application NEVER writes startup registry keys or shortcuts programmatically.
pub fn startup_folder_dir() -> Option<PathBuf> {
    let roaming = dirs::config_dir()?;
    Some(
        roaming
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("Startup"),
    )
}

/// Compute the expected per-user Startup shortcut path.
pub fn startup_shortcut_path() -> Option<PathBuf> {
    Some(startup_folder_dir()?.join(SHORTCUT_FILE_NAME))
}

/// Read-only check whether the user has placed a `PC Manage.lnk` shortcut in their Startup folder.
pub fn is_autostart_enabled() -> bool {
    startup_shortcut_path()
        .map(|p| p.is_file())
        .unwrap_or(false)
}

/// Open the current user's Windows Startup folder in File Explorer so the user has 100% explicit control.
pub fn open_startup_folder() -> AppResult<()> {
    let dir = startup_folder_dir()
        .ok_or_else(|| AppError::System("无法定位当前用户的 Windows 启动文件夹".into()))?;
    if !dir.exists() {
        return Err(AppError::NotFound(format!(
            "启动文件夹不存在: {}",
            dir.to_string_lossy()
        )));
    }
    crate::core::elevation::reveal_in_explorer(&dir.to_string_lossy())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_per_user_startup_shortcut_path() {
        let path = startup_shortcut_path().expect("should resolve startup path");
        let text = path.to_string_lossy();
        assert!(text.ends_with(r"Startup\PC Manage.lnk") || text.ends_with("Startup/PC Manage.lnk"));
    }
}
