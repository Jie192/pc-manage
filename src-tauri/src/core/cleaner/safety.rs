use crate::error::{AppError, AppResult};
use crate::storage::WhitelistEntry;
use std::path::Path;

/// Normalize a Windows path lexically (resolving slashes, `\\?\` / `\\.\`, `.`, and `..`)
/// for consistent case-insensitive safety checks even when the path does not exist.
pub fn normalize_windows_path(raw: &str) -> String {
    let mut s = raw.trim().replace('/', "\\");
    if s.is_empty() {
        return String::new();
    }

    let is_unc = if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
        s = format!(r"\\{}", stripped);
        true
    } else if let Some(stripped) = s.strip_prefix(r"\\?\") {
        s = stripped.to_string();
        false
    } else if let Some(stripped) = s.strip_prefix(r"\\.\") {
        s = stripped.to_string();
        false
    } else {
        s.starts_with(r"\\")
    };

    let (prefix, rest) = if is_unc {
        (r"\\".to_string(), s.trim_start_matches('\\'))
    } else if s.len() >= 2 && s.as_bytes()[1] == b':' {
        let drive = format!("{}:", (s.as_bytes()[0] as char).to_ascii_lowercase());
        (drive, &s[2..])
    } else {
        (String::new(), s.as_str())
    };

    let mut stack: Vec<String> = Vec::new();
    for seg in rest.split('\\') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            stack.pop();
        } else {
            stack.push(seg.to_lowercase());
        }
    }

    if is_unc {
        if stack.is_empty() {
            return String::new();
        }
        return format!(r"\\{}", stack.join("\\"));
    }

    if !prefix.is_empty() {
        if stack.is_empty() {
            format!(r"{}\", prefix)
        } else {
            format!(r"{}\{}", prefix, stack.join("\\"))
        }
    } else {
        stack.join("\\")
    }
}

/// Returns both the lexically normalized input path and (if the path exists on disk)
/// its OS-canonicalized normalized path so symlinks, junctions, and 8.3 short names
/// cannot bypass safety checks.
fn normalized_candidates(raw: &str) -> Vec<String> {
    let lex = normalize_windows_path(raw);
    let mut out = vec![lex.clone()];
    if let Ok(canon) = std::fs::canonicalize(raw) {
        let cn = normalize_windows_path(&canon.to_string_lossy());
        if !cn.is_empty() && cn != lex {
            out.push(cn);
        }
    }
    out
}

/// Check if a file or directory is a Windows reparse point (symlink/junction) or
/// OneDrive/cloud-only placeholder.
#[cfg(windows)]
pub fn is_reparse_or_cloud(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
    const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
    const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
    const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
    const MASK: u32 = FILE_ATTRIBUTE_REPARSE_POINT
        | FILE_ATTRIBUTE_OFFLINE
        | FILE_ATTRIBUTE_RECALL_ON_OPEN
        | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS;

    std::fs::symlink_metadata(path)
        .map(|m| (m.file_attributes() & MASK) != 0)
        .unwrap_or(false)
}

#[cfg(not(windows))]
pub fn is_reparse_or_cloud(path: &Path) -> bool {
    std::fs::symlink_metadata(path)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
}

pub fn system_drive_lower() -> String {
    let raw = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    let trimmed = raw.trim().trim_end_matches('\\').to_lowercase();
    if trimmed.len() == 2 && trimmed.as_bytes()[1] == b':' {
        trimmed
    } else {
        "c:".to_string()
    }
}

pub fn system_root_lower() -> String {
    let raw = std::env::var("SystemRoot")
        .or_else(|_| std::env::var("WINDIR"))
        .unwrap_or_else(|_| format!(r"{}\Windows", system_drive_lower()));
    normalize_windows_path(&raw)
}

fn is_same_or_descendant(path: &str, base: &str) -> bool {
    path == base || (path.starts_with(base) && path.as_bytes().get(base.len()) == Some(&b'\\'))
}

fn is_ancestor(potential_ancestor: &str, target: &str) -> bool {
    target.starts_with(potential_ancestor)
        && target.as_bytes().get(potential_ancestor.len()) == Some(&b'\\')
}

fn protected_prefixes() -> Vec<String> {
    let drive = system_drive_lower();
    let win = system_root_lower();
    let mut list = vec![
        format!(r"{}\system32", win),
        format!(r"{}\syswow64", win),
        format!(r"{}\winsxs", win),
        format!(r"{}\boot", win),
        format!(r"{}\servicing", win),
        format!(r"{}\security", win),
        format!(r"{}\drivers", win),
        format!(r"{}\systemapps", win),
        format!(r"{}\fonts", win),
        format!(r"{}\installer", win),
        format!(r"{}\microsoft.net", win),
        format!(r"{}\assembly", win),
        format!(r"{}\inf", win),
        format!(r"{}\registration", win),
        format!(r"{}\boot", drive),
        format!(r"{}\efi", drive),
        format!(r"{}\recovery", drive),
        format!(r"{}\system volume information", drive),
        format!(r"{}\$recycle.bin", drive),
        format!(r"{}\programdata\microsoft\windows defender", drive),
        format!(r"{}\program files\windowsapps", drive),
        format!(r"{}\program files\windows defender", drive),
        format!(r"{}\program files\common files", drive),
        format!(r"{}\program files (x86)\common files", drive),
        format!(r"{}\hiberfil.sys", drive),
        format!(r"{}\pagefile.sys", drive),
        format!(r"{}\swapfile.sys", drive),
        format!(r"{}\bootmgr", drive),
    ];

    if let Some(la) = dirs::data_local_dir() {
        let self_dir = normalize_windows_path(&la.join("PCManage").to_string_lossy());
        if !self_dir.is_empty() {
            list.push(self_dir);
        }
    }
    list
}

fn protected_exact_paths() -> Vec<String> {
    let drive = system_drive_lower();
    let win = system_root_lower();
    let mut list = vec![
        format!(r"{}\", drive),
        win,
        format!(r"{}\users", drive),
        format!(r"{}\users\default", drive),
        format!(r"{}\users\public", drive),
        format!(r"{}\program files", drive),
        format!(r"{}\program files (x86)", drive),
        format!(r"{}\programdata", drive),
        format!(r"{}\programdata\microsoft", drive),
    ];

    if let Some(home) = dirs::home_dir() {
        let h = normalize_windows_path(&home.to_string_lossy());
        if !h.is_empty() {
            list.push(h.clone());
            for sub in [
                "desktop",
                "documents",
                "pictures",
                "videos",
                "music",
                "downloads",
                "appdata",
                r"appdata\local",
                r"appdata\roaming",
                r"appdata\locallow",
            ] {
                list.push(format!(r"{}\{}", h, sub));
            }
        }
    }
    list
}

fn check_single_protected(norm: &str, prefixes: &[String], exacts: &[String]) -> bool {
    if norm.is_empty() {
        return true;
    }
    // Any drive root like "d:\" or "d:"
    if norm.len() <= 3 && norm.as_bytes().get(1) == Some(&b':') {
        return true;
    }
    if exacts.iter().any(|p| norm == p) {
        return true;
    }
    for prefix in prefixes {
        if is_same_or_descendant(norm, prefix) || is_ancestor(norm, prefix) {
            return true;
        }
    }
    false
}

/// Returns true if a path points to a drive root, hardcoded critical Windows path,
/// user profile root directory, or an ancestor containing a protected system directory.
pub fn is_system_protected_path(path: &str) -> bool {
    let prefixes = protected_prefixes();
    let exacts = protected_exact_paths();
    normalized_candidates(path)
        .iter()
        .any(|norm| check_single_protected(norm, &prefixes, &exacts))
}

/// Returns true if `path` is itself a whitelisted path or inside a whitelisted directory.
/// Used during scanning/traversal so whitelisting a child does not hide sibling files.
pub fn is_whitelisted_path(path: &str, whitelist: &[WhitelistEntry]) -> bool {
    let candidates = normalized_candidates(path);
    for entry in whitelist {
        if entry.entry_type != "path" {
            continue;
        }
        let w = normalize_windows_path(&entry.value);
        if w.is_empty() {
            continue;
        }
        if candidates.iter().any(|norm| is_same_or_descendant(norm, &w)) {
            return true;
        }
    }
    false
}

/// Returns true if deleting `path` would delete a whitelisted item — either because `path`
/// is inside a whitelisted path OR because a whitelisted path lives inside `path` (parent bypass).
pub fn is_whitelisted_for_deletion(path: &str, whitelist: &[WhitelistEntry]) -> bool {
    let candidates = normalized_candidates(path);
    for entry in whitelist {
        if entry.entry_type != "path" {
            continue;
        }
        let w = normalize_windows_path(&entry.value);
        if w.is_empty() {
            continue;
        }
        if candidates
            .iter()
            .any(|norm| is_same_or_descendant(norm, &w) || is_ancestor(norm, &w))
        {
            return true;
        }
    }
    false
}

/// Guard check executed before any deletion or cleanup action.
pub fn ensure_safe_to_delete(path: &str, whitelist: &[WhitelistEntry]) -> AppResult<()> {
    if is_system_protected_path(path) {
        return Err(AppError::Protected(format!(
            "系统关键路径或用户根目录受保护，禁止删除: {}",
            path
        )));
    }
    if is_whitelisted_for_deletion(path, whitelist) {
        return Err(AppError::Protected(format!(
            "该路径或其子目录位于用户白名单中，已跳过: {}",
            path
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_critical_system_paths_extended_prefixes_and_traversal() {
        assert!(is_system_protected_path(r"C:\Windows\System32\cmd.exe"));
        assert!(is_system_protected_path(r"\\?\c:\WINDOWS\syswow64\ntdll.dll"));
        assert!(is_system_protected_path(r"\\.\C:\Windows\System32\cmd.exe"));
        assert!(is_system_protected_path(r"C:\Windows\Temp\..\System32"));
        assert!(is_system_protected_path(r"C:\Windows\\System32\cmd.exe"));
        assert!(is_system_protected_path("C:/Windows/WinSxS/foo"));
        assert!(is_system_protected_path(r"C:\ProgramData\Microsoft"));
        assert!(is_system_protected_path(r"C:\hiberfil.sys"));
        assert!(is_system_protected_path(r"D:\"));
        assert!(is_system_protected_path(r"C:\Users"));
        assert!(!is_system_protected_path(r"C:\Users\someone\AppData\Local\Temp\foo.tmp"));
    }

    #[test]
    fn protects_user_home_root_but_allows_files_inside_downloads() {
        if let Some(home) = dirs::home_dir() {
            let home_str = home.to_string_lossy().to_string();
            let docs_str = home.join("Documents").to_string_lossy().to_string();
            let dl_str = home.join("Downloads").to_string_lossy().to_string();
            let dl_file = home
                .join("Downloads")
                .join("old_setup.exe")
                .to_string_lossy()
                .to_string();
            assert!(is_system_protected_path(&home_str));
            assert!(is_system_protected_path(&docs_str));
            assert!(is_system_protected_path(&dl_str));
            assert!(!is_system_protected_path(&dl_file));
        }
    }

    #[test]
    fn respects_user_whitelist_including_parent_directory_deletion() {
        let wl = vec![WhitelistEntry {
            id: 1,
            entry_type: "path".into(),
            value: r"D:\Projects\Important".into(),
            note: "keep".into(),
            created_at: "".into(),
        }];
        // Descendant of whitelist -> blocked
        assert!(ensure_safe_to_delete(r"d:\projects\important\node_modules", &wl).is_err());
        // Ancestor of whitelist -> blocked (prevents parent-directory bypass!)
        assert!(ensure_safe_to_delete(r"D:\Projects", &wl).is_err());
        // Sibling -> allowed
        assert!(ensure_safe_to_delete(r"D:\Projects\Other\node_modules", &wl).is_ok());
        // Traversal helper should NOT block scanning parent dir
        assert!(!is_whitelisted_path(r"D:\Projects", &wl));
        assert!(is_whitelisted_path(r"D:\Projects\Important\a.txt", &wl));
    }
}
