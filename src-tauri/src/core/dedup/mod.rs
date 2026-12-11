use crate::core::cleaner::safety::{
    is_reparse_or_cloud, is_whitelisted_path, normalize_windows_path, system_drive_lower,
    system_root_lower,
};
use crate::error::{AppError, AppResult};
use crate::storage::WhitelistEntry;
use rayon::prelude::*;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateFileEntry {
    pub path: String,
    pub modified_ts: i64,
    pub recommended_keep: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub reclaimable_bytes: u64,
    pub files: Vec<DuplicateFileEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DedupResult {
    pub scanned_files: u64,
    pub total_groups: usize,
    pub total_reclaimable_bytes: u64,
    pub groups: Vec<DuplicateGroup>,
}

/// Directory names that belong to installed software, system internals, or dev tooling
/// and must NEVER be deduplicated (deleting shared DLLs/assets/objects breaks apps & repos).
const DEDUP_EXCLUDED_DIR_NAMES: &[&str] = &[
    "$recycle.bin",
    "system volume information",
    "windowsapps",
    "appdata",
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    ".gradle",
    ".cargo",
    "target",
    "steamapps",
    "epic games",
];

fn dedup_excluded_prefixes() -> Vec<String> {
    let drive = system_drive_lower();
    let win = system_root_lower();
    vec![
        win,
        format!(r"{}\program files", drive),
        format!(r"{}\program files (x86)", drive),
        format!(r"{}\programdata", drive),
        format!(r"{}\boot", drive),
        format!(r"{}\efi", drive),
        format!(r"{}\recovery", drive),
        format!(r"{}\windows.old", drive),
    ]
}

fn is_dedup_excluded_dir(path: &Path, excluded_prefixes: &[String]) -> bool {
    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
        let lower_name = name.to_lowercase();
        if DEDUP_EXCLUDED_DIR_NAMES.iter().any(|&ex| ex == lower_name) {
            return true;
        }
    }
    let norm = normalize_windows_path(&path.to_string_lossy());
    if norm.contains(r"\appdata\") && !norm.contains(r"\appdata\local\temp\") {
        return true;
    }
    for prefix in excluded_prefixes {
        if norm == *prefix
            || (norm.starts_with(prefix) && norm.as_bytes().get(prefix.len()) == Some(&b'\\'))
        {
            return true;
        }
    }
    false
}

/// Query NTFS (volume_serial, file_index) so multiple hardlinks pointing to the
/// exact same underlying data on disk are not falsely reported as duplicate files.
#[cfg(windows)]
fn file_identity(path: &Path) -> Option<(u32, u64)> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };

    let f = File::open(path).ok()?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    let ok = unsafe {
        GetFileInformationByHandle(HANDLE(f.as_raw_handle() as _), &mut info).is_ok()
    };
    if !ok {
        return None;
    }
    // Only need dedup tracking when nNumberOfLinks > 1, but returning the exact ID is always accurate
    let idx = ((info.nFileIndexHigh as u64) << 32) | (info.nFileIndexLow as u64);
    Some((info.dwVolumeSerialNumber, idx))
}

#[cfg(not(windows))]
fn file_identity(_path: &Path) -> Option<(u32, u64)> {
    None
}

fn partial_hash(path: &Path, file_size: u64) -> Option<[u8; 32]> {
    let mut f = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = [0u8; 4096];

    let n1 = f.read(&mut buf).ok()?;
    hasher.update(&buf[..n1]);

    if file_size > 8192 {
        f.seek(SeekFrom::End(-4096)).ok()?;
        let n2 = f.read(&mut buf).ok()?;
        hasher.update(&buf[..n2]);
    }
    Some(*hasher.finalize().as_bytes())
}

fn full_blake3_hash(path: &Path) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hasher.finalize().to_hex().to_string())
}

/// Three-stage duplicate file finder:
/// 1) Group by exact byte size (skipping system/program/AppData/dev dirs, reparse points, and cloud placeholders)
/// 2) Filter out NTFS hardlinks & compute 4KB head + 4KB tail fingerprint to eliminate false positives cheaply
/// 3) Parallel full BLAKE3 hash for exact confirmation
pub fn find_duplicates(
    root: &Path,
    min_size_bytes: u64,
    whitelist: &[WhitelistEntry],
) -> AppResult<DedupResult> {
    if !root.exists() {
        return Err(AppError::NotFound(format!("目录不存在: {}", root.display())));
    }
    if is_reparse_or_cloud(root) {
        return Err(AppError::Protected("不支持对符号链接或云端占位目录执行查重".into()));
    }

    let excluded_prefixes = dedup_excluded_prefixes();
    if is_dedup_excluded_dir(root, &excluded_prefixes) {
        return Err(AppError::Protected(
            "为防止破坏系统或已安装软件，禁止直接对系统目录、Program Files、AppData 或开发依赖目录查重".into(),
        ));
    }

    let mut size_buckets: HashMap<u64, Vec<(PathBuf, i64)>> = HashMap::new();
    let mut scanned_files = 0u64;
    let mut stack = vec![root.to_path_buf()];

    while let Some(dir) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let p = entry.path();
            if is_reparse_or_cloud(&p) {
                continue;
            }
            let p_str = p.to_string_lossy().to_string();
            if is_whitelisted_path(&p_str, whitelist) {
                continue;
            }
            let Ok(meta) = std::fs::symlink_metadata(&p) else { continue };
            if meta.is_dir() {
                if is_dedup_excluded_dir(&p, &excluded_prefixes) {
                    continue;
                }
                stack.push(p);
            } else if meta.is_file() {
                scanned_files += 1;
                let len = meta.len();
                if len >= min_size_bytes {
                    let mtime = meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64)
                        .unwrap_or(0);
                    size_buckets.entry(len).or_default().push((p, mtime));
                }
            }
        }
    }

    // Stage 2: Partial hash on buckets with >= 2 files (excluding NTFS hardlink aliases)
    let size_candidates: Vec<(u64, Vec<(PathBuf, i64)>)> = size_buckets
        .into_iter()
        .filter(|(_, list)| list.len() >= 2)
        .collect();

    let partial_groups: Vec<(u64, Vec<(PathBuf, i64)>)> = size_candidates
        .into_par_iter()
        .flat_map(|(size, files)| {
            let mut seen_ids: HashSet<(u32, u64)> = HashSet::new();
            let mut by_partial: HashMap<[u8; 32], Vec<(PathBuf, i64)>> = HashMap::new();
            for (p, mt) in files {
                if let Some(id) = file_identity(&p) {
                    if !seen_ids.insert(id) {
                        // Same underlying NTFS inode (hardlink), not a separate duplicate copy
                        continue;
                    }
                }
                if let Some(ph) = partial_hash(&p, size) {
                    by_partial.entry(ph).or_default().push((p, mt));
                }
            }
            by_partial
                .into_values()
                .filter(|v| v.len() >= 2)
                .map(|v| (size, v))
                .collect::<Vec<_>>()
        })
        .collect();

    // Stage 3: Full BLAKE3 verification
    let mut groups: Vec<DuplicateGroup> = partial_groups
        .into_par_iter()
        .flat_map(|(size, files)| {
            let mut by_full: HashMap<String, Vec<(PathBuf, i64)>> = HashMap::new();
            for (p, mt) in files {
                if let Some(fh) = full_blake3_hash(&p) {
                    by_full.entry(fh).or_default().push((p, mt));
                }
            }
            by_full
                .into_iter()
                .filter(|(_, v)| v.len() >= 2)
                .map(|(hash, mut v)| {
                    // Recommend keeping oldest original copy first, tie-break by shortest path
                    v.sort_by(|a, b| {
                        a.1.cmp(&b.1)
                            .then_with(|| a.0.as_os_str().len().cmp(&b.0.as_os_str().len()))
                    });
                    let reclaimable = size.saturating_mul((v.len() - 1) as u64);
                    let entries = v
                        .into_iter()
                        .enumerate()
                        .map(|(idx, (p, mt))| DuplicateFileEntry {
                            path: p.to_string_lossy().to_string(),
                            modified_ts: mt,
                            recommended_keep: idx == 0,
                        })
                        .collect();
                    DuplicateGroup {
                        hash,
                        size_bytes: size,
                        reclaimable_bytes: reclaimable,
                        files: entries,
                    }
                })
                .collect::<Vec<_>>()
        })
        .collect();

    groups.sort_by(|a, b| b.reclaimable_bytes.cmp(&a.reclaimable_bytes));
    let total_reclaimable_bytes = groups.iter().map(|g| g.reclaimable_bytes).sum();
    let total_groups = groups.len();
    groups.truncate(150);

    Ok(DedupResult {
        scanned_files,
        total_groups,
        total_reclaimable_bytes,
        groups,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_exact_duplicates_without_false_positives_and_skips_excluded_dirs() {
        let tmp = std::env::temp_dir().join(format!("pc_manage_dedup_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(tmp.join("node_modules")).unwrap();
        let data_a = vec![b'A'; 16 * 1024];
        let mut data_b = vec![b'A'; 16 * 1024];
        data_b[8192] = b'B'; // Same size + same head/tail 4KB, different middle!

        fs::write(tmp.join("orig.bin"), &data_a).unwrap();
        fs::write(tmp.join("copy.bin"), &data_a).unwrap();
        fs::write(tmp.join("diff_mid.bin"), &data_b).unwrap();
        // Should be skipped because it's inside node_modules
        fs::write(tmp.join("node_modules").join("dep.bin"), &data_a).unwrap();

        // Hardlink to orig.bin should NOT be counted as an extra duplicate
        let hl_path = tmp.join("hardlink.bin");
        let _ = fs::hard_link(tmp.join("orig.bin"), &hl_path);

        let res = find_duplicates(&tmp, 1024, &[]).unwrap();
        assert_eq!(res.total_groups, 1);
        assert_eq!(res.groups[0].files.len(), 2);
        assert_eq!(res.total_reclaimable_bytes, 16 * 1024);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn blocks_scanning_program_files_directly() {
        let pf = PathBuf::from(r"C:\Program Files");
        if pf.exists() {
            let res = find_duplicates(&pf, 1024 * 1024, &[]);
            assert!(res.is_err());
        }
    }
}
