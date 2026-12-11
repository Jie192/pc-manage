use crate::core::cleaner::safety::{
    is_reparse_or_cloud, is_system_protected_path, is_whitelisted_for_deletion, is_whitelisted_path,
    normalize_windows_path, system_root_lower,
};
use crate::storage::WhitelistEntry;
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// Minimum age (24 hours) before items in Temp directories are eligible for cleanup,
/// preventing deletion of freshly unpacked installer or active-app temp files.
pub const TEMP_MIN_AGE_SECS: u64 = 24 * 3600;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanCandidate {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    pub paths: Vec<String>,
    pub size_bytes: u64,
    pub file_count: u64,
    pub risk_level: String, // "safe" | "caution"
    pub default_checked: bool,
    pub requires_admin: bool,
}

pub fn is_older_than(meta: &std::fs::Metadata, cutoff: SystemTime) -> bool {
    meta.modified().map(|t| t <= cutoff).unwrap_or(false)
}

/// Ensure an environment-supplied TEMP path actually points to a temp directory
/// rather than a misconfigured drive root or normal user work folder.
pub fn is_valid_temp_dir(path: &Path) -> bool {
    if !path.exists() || !path.is_dir() || is_reparse_or_cloud(path) {
        return false;
    }
    let p_str = path.to_string_lossy();
    if is_system_protected_path(&p_str) {
        return false;
    }
    let norm = normalize_windows_path(&p_str);
    norm.ends_with(r"\temp")
        || norm.ends_with(r"\tmp")
        || norm.contains(r"\temp\")
        || norm.contains(r"\tmp\")
}

fn dir_size_and_count(root: &Path, max_depth: usize) -> (u64, u64) {
    if is_reparse_or_cloud(root) {
        return (0, 0);
    }
    let mut size = 0u64;
    let mut count = 0u64;
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > max_depth {
            continue;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let path = entry.path();
            if is_reparse_or_cloud(&path) {
                continue;
            }
            let Ok(meta) = std::fs::symlink_metadata(&path) else { continue };
            if meta.is_dir() {
                stack.push((path, depth + 1));
            } else {
                size = size.saturating_add(meta.len());
                count += 1;
            }
        }
    }
    (size, count)
}

fn measure_aged_temp_dir(root: &Path, cutoff: SystemTime, whitelist: &[WhitelistEntry]) -> (u64, u64) {
    if !is_valid_temp_dir(root) {
        return (0, 0);
    }
    let mut size = 0u64;
    let mut count = 0u64;
    let Ok(rd) = std::fs::read_dir(root) else {
        return (0, 0);
    };
    for entry in rd.flatten() {
        let p = entry.path();
        if is_reparse_or_cloud(&p) {
            continue;
        }
        let p_str = p.to_string_lossy();
        if is_whitelisted_for_deletion(&p_str, whitelist) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(&p) else { continue };
        if !is_older_than(&meta, cutoff) {
            continue;
        }
        if meta.is_dir() {
            let (s, c) = dir_size_and_count(&p, 5);
            size = size.saturating_add(s);
            count += c.max(1);
        } else {
            size = size.saturating_add(meta.len());
            count += 1;
        }
    }
    (size, count)
}

#[cfg(windows)]
pub fn query_recycle_bin_stats() -> (u64, u64) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};

    let mut info = SHQUERYRBINFO {
        cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
        i64Size: 0,
        i64NumItems: 0,
    };
    let ok = unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.is_ok();
    if ok {
        (info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64)
    } else {
        (0, 0)
    }
}

#[cfg(not(windows))]
pub fn query_recycle_bin_stats() -> (u64, u64) {
    (0, 0)
}

fn collect_existing_paths(candidates: Vec<PathBuf>, whitelist: &[WhitelistEntry]) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for p in candidates {
        if !p.exists() || is_reparse_or_cloud(&p) {
            continue;
        }
        let p_str = p.to_string_lossy();
        if is_whitelisted_path(&p_str, whitelist) {
            continue;
        }
        let norm = normalize_windows_path(&p_str);
        if seen.insert(norm) {
            out.push(p);
        }
    }
    out
}

/// Scan standard Windows cache & safe-to-clean targets.
pub fn scan_clean_candidates(whitelist: &[WhitelistEntry]) -> Vec<CleanCandidate> {
    let mut results = Vec::new();
    let local_app = dirs::data_local_dir();
    let roaming_app = dirs::config_dir();
    let home = dirs::home_dir();

    // 1. Windows User Temp & System Temp (only items untouched for >= 24h)
    let mut raw_temp_dirs = Vec::new();
    if let Ok(t) = std::env::var("TEMP") {
        let p = PathBuf::from(t);
        if is_valid_temp_dir(&p) {
            raw_temp_dirs.push(p);
        }
    }
    let sys_temp = PathBuf::from(format!(r"{}\Temp", system_root_lower()));
    if is_valid_temp_dir(&sys_temp) {
        raw_temp_dirs.push(sys_temp);
    }
    let temp_dirs = collect_existing_paths(raw_temp_dirs, whitelist);
    if !temp_dirs.is_empty() {
        let cutoff = SystemTime::now()
            .checked_sub(Duration::from_secs(TEMP_MIN_AGE_SECS))
            .unwrap_or(SystemTime::UNIX_EPOCH);
        let mut size = 0u64;
        let mut count = 0u64;
        for d in &temp_dirs {
            let (s, c) = measure_aged_temp_dir(d, cutoff, whitelist);
            size = size.saturating_add(s);
            count += c;
        }
        results.push(CleanCandidate {
            id: "windows-temp".into(),
            name: "Windows 临时文件与安装残留".into(),
            category: "system_temp".into(),
            description: "仅清理 24 小时前未修改的临时文件，自动跳过正在占用、软链接与云端占位文件。".into(),
            paths: temp_dirs.iter().map(|p| p.to_string_lossy().to_string()).collect(),
            size_bytes: size,
            file_count: count,
            risk_level: "safe".into(),
            default_checked: true,
            requires_admin: false,
        });
    }

    // 2. Recycle Bin (NEVER default-checked; empties pre-existing Recycle Bin items BEFORE trashing new ones)
    let (rb_size, rb_count) = query_recycle_bin_stats();
    results.push(CleanCandidate {
        id: "recycle-bin".into(),
        name: "清空 Windows 回收站（永久删除）".into(),
        category: "recycle_bin".into(),
        description: "永久清空此前已移入回收站的旧文件（清空后不可恢复，默认不勾选；本次清理的其他项目仍会保留在回收站中）。".into(),
        paths: vec!["各盘 $Recycle.Bin".into()],
        size_bytes: rb_size,
        file_count: rb_count,
        risk_level: "caution".into(),
        default_checked: false,
        requires_admin: false,
    });

    // 3. Browser Static Caches (NEVER touches cookies, bookmarks, logins)
    if let Some(ref la) = local_app {
        let browser_caches = collect_existing_paths(
            vec![
                la.join(r"Google\Chrome\User Data\Default\Cache\Cache_Data"),
                la.join(r"Google\Chrome\User Data\Default\Code Cache"),
                la.join(r"Microsoft\Edge\User Data\Default\Cache\Cache_Data"),
                la.join(r"Microsoft\Edge\User Data\Default\Code Cache"),
                la.join(r"BraveSoftware\Brave-Browser\User Data\Default\Cache\Cache_Data"),
            ],
            whitelist,
        );
        if !browser_caches.is_empty() {
            let mut size = 0u64;
            let mut count = 0u64;
            for d in &browser_caches {
                let (s, c) = dir_size_and_count(d, 4);
                size = size.saturating_add(s);
                count += c;
            }
            results.push(CleanCandidate {
                id: "browser-cache".into(),
                name: "浏览器静态网页与脚本缓存 (Chrome / Edge)".into(),
                category: "browser".into(),
                description: "仅清理静态图片与 JS/CSS 缓存，绝不删除密码、Cookie、书签和登录态。".into(),
                paths: browser_caches.iter().map(|p| p.to_string_lossy().to_string()).collect(),
                size_bytes: size,
                file_count: count,
                risk_level: "safe".into(),
                default_checked: true,
                requires_admin: false,
            });
        }
    }

    // 4. Developer Package Caches (npm / pnpm / pip / cargo / gradle)
    let mut dev_caches = Vec::new();
    if let Some(ref la) = local_app {
        dev_caches.push(la.join("npm-cache"));
        dev_caches.push(la.join(r"pip\Cache"));
        dev_caches.push(la.join(r"pnpm-cache"));
        dev_caches.push(la.join(r"Yarn\Cache"));
    }
    if let Some(ref ra) = roaming_app {
        dev_caches.push(ra.join("npm-cache"));
    }
    if let Some(ref h) = home {
        dev_caches.push(h.join(r".cargo\registry\cache"));
        dev_caches.push(h.join(r".gradle\caches\modules-2"));
    }
    let dev_caches = collect_existing_paths(dev_caches, whitelist);
    if !dev_caches.is_empty() {
        let mut size = 0u64;
        let mut count = 0u64;
        for d in &dev_caches {
            let (s, c) = dir_size_and_count(d, 6);
            size = size.saturating_add(s);
            count += c;
        }
        results.push(CleanCandidate {
            id: "dev-caches".into(),
            name: "开发工具包缓存 (npm / pnpm / pip / cargo / gradle)".into(),
            category: "dev".into(),
            description: "包管理器本地下载缓存，清空后不影响已安装项目，下次装包时按需重新拉取。".into(),
            paths: dev_caches.iter().map(|p| p.to_string_lossy().to_string()).collect(),
            size_bytes: size,
            file_count: count,
            risk_level: "safe".into(),
            default_checked: true,
            requires_admin: false,
        });
    }

    // 5. Aged Download Installers (> 30 days old .exe / .msi / .msix / .iso; NEVER touches .zip/.7z/.rar user archives)
    if let Some(downloads) = dirs::download_dir() {
        if downloads.exists()
            && !is_reparse_or_cloud(&downloads)
            && !is_whitelisted_path(&downloads.to_string_lossy(), whitelist)
        {
            let cutoff = SystemTime::now()
                .checked_sub(Duration::from_secs(30 * 24 * 3600))
                .unwrap_or(SystemTime::UNIX_EPOCH);
            let mut aged_paths = Vec::new();
            let mut size = 0u64;
            if let Ok(rd) = std::fs::read_dir(&downloads) {
                for entry in rd.flatten() {
                    let p = entry.path();
                    if is_reparse_or_cloud(&p) {
                        continue;
                    }
                    let Ok(meta) = std::fs::symlink_metadata(&p) else { continue };
                    if !meta.is_file() {
                        continue;
                    }
                    let ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("")
                        .to_lowercase();
                    if !matches!(ext.as_str(), "exe" | "msi" | "msix" | "iso") {
                        continue;
                    }
                    if is_older_than(&meta, cutoff) {
                        let p_str = p.to_string_lossy().to_string();
                        if !is_whitelisted_path(&p_str, whitelist) {
                            size = size.saturating_add(meta.len());
                            aged_paths.push(p_str);
                        }
                    }
                }
            }
            if !aged_paths.is_empty() {
                let count = aged_paths.len() as u64;
                results.push(CleanCandidate {
                    id: "aged-installers".into(),
                    name: "超过 30 天未动过的下载安装包与镜像".into(),
                    category: "downloads".into(),
                    description: "仅筛选下载目录中超过 30 天的 .exe / .msi / .msix / .iso 安装包（不碰 .zip/.7z/.rar 压缩资料），默认不勾选，可展开逐项核对。".into(),
                    paths: aged_paths,
                    size_bytes: size,
                    file_count: count,
                    risk_level: "caution".into(),
                    default_checked: false,
                    requires_admin: false,
                });
            }
        }
    }

    results.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_temp_directories_as_temp_targets() {
        let tmp = std::env::temp_dir();
        assert!(is_valid_temp_dir(&tmp));
        if let Some(home) = dirs::home_dir() {
            assert!(!is_valid_temp_dir(&home));
        }
    }
}
