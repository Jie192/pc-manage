use crate::core::cleaner::rules::{
    is_older_than, query_recycle_bin_stats, scan_clean_candidates, TEMP_MIN_AGE_SECS,
};
use crate::core::cleaner::safety::{ensure_safe_to_delete, is_reparse_or_cloud};
use crate::error::AppResult;
use crate::storage::WhitelistEntry;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanExecutionResult {
    pub cleaned_items: u64,
    pub freed_bytes: u64,
    pub skipped_locked: u64,
    pub skipped_protected: u64,
    pub cancelled: bool,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanerProgress {
    pub current_category: String,
    pub current_path: String,
    pub processed_items: u64,
    pub total_items: u64,
    pub freed_bytes: u64,
    pub percent: f32,
}

fn item_size(path: &Path) -> u64 {
    if is_reparse_or_cloud(path) {
        return 0;
    }
    let Ok(meta) = std::fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    let mut total = 0u64;
    let mut stack = vec![path.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let p = entry.path();
            if is_reparse_or_cloud(&p) {
                continue;
            }
            let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
            if m.is_dir() {
                stack.push(p);
            } else {
                total = total.saturating_add(m.len());
            }
        }
    }
    total
}

#[cfg(windows)]
fn empty_recycle_bin() -> AppResult<(u64, u64)> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };
    let (before_bytes, before_count) = query_recycle_bin_stats();
    if before_bytes == 0 && before_count == 0 {
        return Ok((0, 0));
    }
    let flags = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
    let _ = unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), flags) };
    Ok((before_bytes, before_count))
}

#[cfg(not(windows))]
fn empty_recycle_bin() -> AppResult<(u64, u64)> {
    Ok((0, 0))
}

/// Move a list of explicit file/directory paths to the Windows Recycle Bin with full safety validation.
/// Uses chunked `trash::delete_all` for high throughput, falling back per-item if any file is locked.
/// Automatically skips protected paths, whitelisted paths (and their ancestors), reparse points, and cloud placeholders.
pub fn move_paths_to_trash(
    paths: &[String],
    whitelist: &[WhitelistEntry],
) -> AppResult<CleanExecutionResult> {
    let mut res = CleanExecutionResult {
        cleaned_items: 0,
        freed_bytes: 0,
        skipped_locked: 0,
        skipped_protected: 0,
        cancelled: false,
        errors: Vec::new(),
    };

    let mut safe_items: Vec<(PathBuf, u64)> = Vec::new();
    for p_str in paths {
        if ensure_safe_to_delete(p_str, whitelist).is_err() {
            res.skipped_protected += 1;
            continue;
        }
        let path = PathBuf::from(p_str);
        if is_reparse_or_cloud(&path) {
            res.skipped_protected += 1;
            continue;
        }
        if !path.exists() {
            continue;
        }
        let sz = item_size(&path);
        safe_items.push((path, sz));
    }

    for chunk in safe_items.chunks(32) {
        let chunk_paths: Vec<&Path> = chunk.iter().map(|(p, _)| p.as_path()).collect();
        if trash::delete_all(&chunk_paths).is_ok() {
            res.cleaned_items += chunk.len() as u64;
            res.freed_bytes = res
                .freed_bytes
                .saturating_add(chunk.iter().map(|(_, s)| *s).sum::<u64>());
        } else {
            for (path, sz) in chunk {
                match trash::delete(path) {
                    Ok(_) => {
                        res.cleaned_items += 1;
                        res.freed_bytes = res.freed_bytes.saturating_add(*sz);
                    }
                    Err(err) => {
                        res.skipped_locked += 1;
                        if res.errors.len() < 10 {
                            res.errors.push(format!("{}: {}", path.display(), err));
                        }
                    }
                }
            }
        }
    }

    Ok(res)
}

/// Execute selected smart cleanup candidate IDs with real-time progress reporting,
/// fast chunked Recycle Bin batching, and instant cancellation support.
///
/// Safety guarantees:
/// 1) If `recycle-bin` is selected, pre-existing Recycle Bin contents are emptied FIRST,
///    so files cleaned during THIS run remain safely recoverable in the Recycle Bin afterwards.
/// 2) Reparse points (symlinks/junctions) and OneDrive cloud placeholders are always skipped.
/// 3) Temp items modified within the last 24 hours are skipped.
/// 4) If `explicit_paths` specifies exact paths for a candidate (e.g. `aged-installers`),
///    only those user-confirmed files are processed.
pub fn execute_smart_clean_with_progress<F>(
    candidate_ids: &[String],
    explicit_paths: Option<&HashMap<String, Vec<String>>>,
    whitelist: &[WhitelistEntry],
    cancel: Arc<AtomicBool>,
    mut on_progress: F,
) -> AppResult<CleanExecutionResult>
where
    F: FnMut(CleanerProgress),
{
    let candidates = scan_clean_candidates(whitelist);
    let mut total = CleanExecutionResult {
        cleaned_items: 0,
        freed_bytes: 0,
        skipped_locked: 0,
        skipped_protected: 0,
        cancelled: false,
        errors: Vec::new(),
    };

    on_progress(CleanerProgress {
        current_category: "准备清理任务".into(),
        current_path: "正在汇总待清理文件列表...".into(),
        processed_items: 0,
        total_items: 0,
        freed_bytes: 0,
        percent: 2.0,
    });

    let temp_cutoff = SystemTime::now()
        .checked_sub(Duration::from_secs(TEMP_MIN_AGE_SECS))
        .unwrap_or(SystemTime::UNIX_EPOCH);

    // Collect work items up front so we can report accurate percentage progress
    let mut work_items: Vec<(String, PathBuf)> = Vec::new();
    let mut include_recycle_bin = false;

    for cand in &candidates {
        if !candidate_ids.iter().any(|id| id == &cand.id) {
            continue;
        }
        if cand.id == "recycle-bin" {
            include_recycle_bin = true;
            continue;
        }

        // If frontend passed explicit user-confirmed paths for this candidate (e.g., aged-installers),
        // intersect strictly with scanned candidate paths so it can only narrow, never expand scope.
        let narrowed_paths: Vec<String>;
        let target_paths: &[String] = if let Some(selected) =
            explicit_paths.and_then(|m| m.get(&cand.id))
        {
            let allowed: std::collections::HashSet<String> = cand
                .paths
                .iter()
                .map(|p| crate::core::cleaner::safety::normalize_windows_path(p))
                .collect();
            narrowed_paths = selected
                .iter()
                .filter(|p| allowed.contains(&crate::core::cleaner::safety::normalize_windows_path(p)))
                .cloned()
                .collect();
            narrowed_paths.as_slice()
        } else {
            cand.paths.as_slice()
        };

        let is_temp_cat = cand.id == "windows-temp";

        for p_str in target_paths {
            let p = Path::new(p_str);
            if is_reparse_or_cloud(p) {
                total.skipped_protected += 1;
                continue;
            }
            let Ok(meta) = std::fs::symlink_metadata(p) else {
                continue;
            };
            if meta.is_file() {
                work_items.push((cand.name.clone(), p.to_path_buf()));
            } else if meta.is_dir() {
                if let Ok(rd) = std::fs::read_dir(p) {
                    for entry in rd.flatten() {
                        let ep = entry.path();
                        if is_reparse_or_cloud(&ep) {
                            total.skipped_protected += 1;
                            continue;
                        }
                        if is_temp_cat {
                            let Ok(em) = std::fs::symlink_metadata(&ep) else {
                                continue;
                            };
                            if !is_older_than(&em, temp_cutoff) {
                                continue;
                            }
                        }
                        work_items.push((cand.name.clone(), ep));
                    }
                }
            }
        }
    }

    let total_units = (work_items.len() as u64) + if include_recycle_bin { 1 } else { 0 };
    let denom = total_units.max(1) as f32;
    let mut processed: u64 = 0;

    // Step 1: Empty pre-existing Recycle Bin FIRST so items trashed in Step 2 remain recoverable!
    if include_recycle_bin && !cancel.load(Ordering::Relaxed) {
        on_progress(CleanerProgress {
            current_category: "清空原有回收站".into(),
            current_path: "正在清空此前已删除的回收站旧文件...".into(),
            processed_items: processed,
            total_items: total_units,
            freed_bytes: total.freed_bytes,
            percent: ((processed as f32 / denom) * 100.0).clamp(3.0, 95.0),
        });
        if let Ok((freed, items)) = empty_recycle_bin() {
            total.freed_bytes = total.freed_bytes.saturating_add(freed);
            total.cleaned_items += items;
        }
        processed += 1;
    }

    // Step 2: Process in chunks of 32 for fast Windows Recycle Bin IFileOperation batching
    for chunk in work_items.chunks(32) {
        if cancel.load(Ordering::Relaxed) {
            total.cancelled = true;
            break;
        }

        let cat_name = chunk
            .first()
            .map(|(c, _)| c.clone())
            .unwrap_or_else(|| "安全清理".into());
        let sample_path = chunk
            .first()
            .map(|(_, p)| p.to_string_lossy().to_string())
            .unwrap_or_default();

        // Filter protected, reparse/cloud & compute chunk sizes
        let mut safe_chunk: Vec<(&Path, u64)> = Vec::with_capacity(chunk.len());
        for (_, path) in chunk {
            let p_str = path.to_string_lossy();
            if ensure_safe_to_delete(&p_str, whitelist).is_err() || is_reparse_or_cloud(path) {
                total.skipped_protected += 1;
                continue;
            }
            if !path.exists() {
                continue;
            }
            let sz = item_size(path);
            safe_chunk.push((path.as_path(), sz));
        }

        if !safe_chunk.is_empty() {
            let batch_paths: Vec<&Path> = safe_chunk.iter().map(|(p, _)| *p).collect();
            if trash::delete_all(&batch_paths).is_ok() {
                total.cleaned_items += safe_chunk.len() as u64;
                total.freed_bytes = total
                    .freed_bytes
                    .saturating_add(safe_chunk.iter().map(|(_, s)| *s).sum::<u64>());
            } else {
                // Fallback per-item when a single file in the chunk is locked
                for (path, sz) in safe_chunk {
                    if cancel.load(Ordering::Relaxed) {
                        total.cancelled = true;
                        break;
                    }
                    match trash::delete(path) {
                        Ok(_) => {
                            total.cleaned_items += 1;
                            total.freed_bytes = total.freed_bytes.saturating_add(sz);
                        }
                        Err(err) => {
                            total.skipped_locked += 1;
                            if total.errors.len() < 10 {
                                total.errors.push(format!("{}: {}", path.display(), err));
                            }
                        }
                    }
                }
            }
        }

        processed += chunk.len() as u64;
        on_progress(CleanerProgress {
            current_category: cat_name,
            current_path: sample_path,
            processed_items: processed,
            total_items: total_units,
            freed_bytes: total.freed_bytes,
            percent: ((processed as f32 / denom) * 100.0).min(99.0),
        });
    }

    on_progress(CleanerProgress {
        current_category: if total.cancelled { "已取消清理" } else { "清理完成" }.into(),
        current_path: String::new(),
        processed_items: processed,
        total_items: total_units,
        freed_bytes: total.freed_bytes,
        percent: 100.0,
    });

    Ok(total)
}
