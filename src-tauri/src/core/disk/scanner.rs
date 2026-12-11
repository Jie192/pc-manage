use crate::core::cleaner::safety::is_system_protected_path;
use crate::core::disk::attribution::{
    build_attribution, classify_file, match_special_file_rule, tag_directory, CategoryBreakdown,
    SpaceInsight, SpecialFileHit,
};
use crate::core::disk::tree_store::{DirNode, DiskNodeItem, DiskTreeStore};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, UNIX_EPOCH};

const MAX_LARGE_FILES: usize = 100;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskScanProgress {
    pub scan_id: String,
    pub root_path: String,
    pub scanned_files: u64,
    pub scanned_dirs: u64,
    pub scanned_bytes: u64,
    pub skipped_reparse: u64,
    pub skipped_cloud: u64,
    pub current_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskScanSummary {
    pub scan_id: String,
    pub root_path: String,
    pub root_node_id: usize,
    pub total_bytes: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub skipped_reparse: u64,
    pub skipped_cloud: u64,
    pub duration_ms: u64,
    pub insights: Vec<SpaceInsight>,
    pub categories: Vec<CategoryBreakdown>,
    pub large_files: Vec<DiskNodeItem>,
}

#[cfg(windows)]
fn inspect_windows_attributes(meta: &std::fs::Metadata) -> (bool, bool) {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;
    const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
    const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
    const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;

    let attrs = meta.file_attributes();
    let is_reparse = (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
    let is_cloud_only = (attrs
        & (FILE_ATTRIBUTE_OFFLINE
            | FILE_ATTRIBUTE_RECALL_ON_OPEN
            | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS))
        != 0;
    (is_reparse, is_cloud_only)
}

#[cfg(not(windows))]
fn inspect_windows_attributes(meta: &std::fs::Metadata) -> (bool, bool) {
    (meta.file_type().is_symlink(), false)
}

fn modified_unix(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

struct ScanCounters {
    scanned_files: u64,
    scanned_dirs: u64,
    scanned_bytes: u64,
    skipped_reparse: u64,
    skipped_cloud: u64,
    last_emit: Instant,
}

struct LargeFileCandidate {
    name: String,
    path: String,
    size_bytes: u64,
    category: &'static str,
    tag: &'static str,
    is_protected: bool,
    modified_ts: i64,
}

/// Maintain a bounded top-100 largest files buffer during streaming scan (uses < 30 KB RAM).
fn consider_large_file(
    top: &mut Vec<LargeFileCandidate>,
    min_size: &mut u64,
    size_bytes: u64,
    name: &str,
    path_str: &str,
    cat: &'static str,
    tag: &'static str,
    modified_ts: i64,
) {
    if size_bytes == 0 || (top.len() >= MAX_LARGE_FILES && size_bytes <= *min_size) {
        return;
    }
    top.push(LargeFileCandidate {
        name: name.to_string(),
        path: path_str.to_string(),
        size_bytes,
        category: cat,
        tag,
        is_protected: is_system_protected_path(path_str),
        modified_ts,
    });
    if top.len() > MAX_LARGE_FILES + 32 {
        top.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        top.truncate(MAX_LARGE_FILES);
        *min_size = top.last().map(|f| f.size_bytes).unwrap_or(0);
    }
}

/// Scan a drive or directory with ultra-low memory footprint (~10-20 MB even for 1.5M+ files):
/// - Stores ONLY compact directory nodes in DiskTreeStore (zero leaf-file retention)
/// - Streams category breakdowns, top-100 large files, and special file insights on the fly
/// - Skips Windows Reparse Points / Junctions and OneDrive cloud placeholders
/// - Supports instant cancellation via AtomicBool
pub fn scan_directory<F>(
    scan_id: String,
    root_path: &Path,
    cancel: Arc<AtomicBool>,
    mut on_progress: F,
) -> AppResult<(DiskTreeStore, DiskScanSummary)>
where
    F: FnMut(DiskScanProgress),
{
    if !root_path.exists() {
        return Err(AppError::NotFound(format!(
            "路径不存在: {}",
            root_path.display()
        )));
    }

    let started = Instant::now();
    let root_str = root_path.to_string_lossy().to_string();
    let root_name = root_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| root_str.clone());

    let mut store = DiskTreeStore::new(root_name, root_str.clone());
    let mut counters = ScanCounters {
        scanned_files: 0,
        scanned_dirs: 1,
        scanned_bytes: 0,
        skipped_reparse: 0,
        skipped_cloud: 0,
        last_emit: Instant::now(),
    };

    let mut cat_map: HashMap<&'static str, (u64, u64)> = HashMap::with_capacity(8);
    let mut special_files: Vec<SpecialFileHit> = Vec::new();
    let mut top_large: Vec<LargeFileCandidate> = Vec::with_capacity(MAX_LARGE_FILES + 34);
    let mut min_large_size: u64 = 0;

    // Iterative DFS stack: (dir_node_id, path, visited_children_flag)
    let mut stack: Vec<(usize, std::path::PathBuf, bool)> =
        vec![(0, root_path.to_path_buf(), false)];

    while let Some((node_id, dir_path, expanded)) = stack.pop() {
        if cancel.load(Ordering::Relaxed) {
            return Err(AppError::Cancelled);
        }

        if expanded {
            // Post-order aggregation: add child directory totals into this directory's own direct-file totals
            let (child_bytes, child_files) = {
                let parent = &store.nodes[node_id];
                let mut sb = 0u64;
                let mut sf = 0u64;
                for &cid in &parent.children {
                    let child = &store.nodes[cid as usize];
                    sb = sb.saturating_add(child.size_bytes);
                    sf = sf.saturating_add(child.file_count);
                }
                (sb, sf)
            };
            store.nodes[node_id].size_bytes =
                store.nodes[node_id].size_bytes.saturating_add(child_bytes);
            store.nodes[node_id].file_count =
                store.nodes[node_id].file_count.saturating_add(child_files);
            continue;
        }

        stack.push((node_id, dir_path.clone(), true));

        let read_dir = match std::fs::read_dir(&dir_path) {
            Ok(rd) => rd,
            Err(_) => continue,
        };

        let mut direct_file_bytes = 0u64;
        let mut direct_file_count = 0u64;

        for entry_res in read_dir {
            if cancel.load(Ordering::Relaxed) {
                return Err(AppError::Cancelled);
            }
            let Ok(entry) = entry_res else { continue };
            let entry_path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&entry_path) else {
                continue;
            };

            let (is_reparse, is_cloud_only) = inspect_windows_attributes(&meta);
            let name = entry.file_name().to_string_lossy().to_string();
            let path_str = entry_path.to_string_lossy().to_string();

            if meta.is_dir() {
                if is_reparse {
                    counters.skipped_reparse += 1;
                    continue;
                }
                counters.scanned_dirs += 1;
                let tag = tag_directory(&path_str, &name);
                let protected = is_system_protected_path(&path_str);
                let child_id = store.add_dir(DirNode {
                    parent_id: node_id as u32,
                    name: name.into_boxed_str(),
                    size_bytes: 0,
                    file_count: 0,
                    children: Vec::new(),
                    tag,
                    is_protected: protected,
                    modified_ts: modified_unix(&meta),
                });
                stack.push((child_id, entry_path, false));
            } else {
                let local_size = if is_cloud_only {
                    counters.skipped_cloud += 1;
                    0
                } else {
                    meta.len()
                };
                counters.scanned_files += 1;
                counters.scanned_bytes = counters.scanned_bytes.saturating_add(local_size);
                direct_file_bytes = direct_file_bytes.saturating_add(local_size);
                direct_file_count += 1;

                if !is_cloud_only {
                    let (cat, tag) = classify_file(&path_str, &name);
                    let c_entry = cat_map.entry(cat).or_insert((0, 0));
                    c_entry.0 = c_entry.0.saturating_add(local_size);
                    c_entry.1 += 1;

                    if local_size >= 1024 * 1024 {
                        if let Some(rule_id) = match_special_file_rule(&name) {
                            special_files.push(SpecialFileHit {
                                rule_id,
                                path: path_str.clone(),
                                size_bytes: local_size,
                            });
                        }
                    }

                    consider_large_file(
                        &mut top_large,
                        &mut min_large_size,
                        local_size,
                        &name,
                        &path_str,
                        cat,
                        tag,
                        modified_unix(&meta),
                    );
                }
            }

            if counters.last_emit.elapsed().as_millis() >= 150 {
                counters.last_emit = Instant::now();
                on_progress(DiskScanProgress {
                    scan_id: scan_id.clone(),
                    root_path: root_str.clone(),
                    scanned_files: counters.scanned_files,
                    scanned_dirs: counters.scanned_dirs,
                    scanned_bytes: counters.scanned_bytes,
                    skipped_reparse: counters.skipped_reparse,
                    skipped_cloud: counters.skipped_cloud,
                    current_path: path_str,
                });
            }
        }

        store.nodes[node_id].size_bytes = direct_file_bytes;
        store.nodes[node_id].file_count = direct_file_count;
    }

    store.compact();

    let total_bytes = store.nodes[0].size_bytes;
    let total_f = total_bytes.max(1) as f64;
    let (insights, categories) = build_attribution(&store, cat_map, &special_files, total_bytes);

    top_large.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    top_large.truncate(MAX_LARGE_FILES);
    let large_files: Vec<DiskNodeItem> = top_large
        .into_iter()
        .enumerate()
        .map(|(idx, f)| DiskNodeItem {
            id: idx + 1,
            name: f.name,
            path: f.path,
            size_bytes: f.size_bytes,
            is_dir: false,
            file_count: 1,
            share_percent: (f.size_bytes as f64 / total_f * 100.0) as f32,
            category: f.category.to_string(),
            tag: f.tag.to_string(),
            is_protected: f.is_protected,
            is_cloud_only: false,
            modified_ts: f.modified_ts,
        })
        .collect();

    let summary = DiskScanSummary {
        scan_id,
        root_path: root_str,
        root_node_id: 0,
        total_bytes,
        total_files: counters.scanned_files,
        total_dirs: counters.scanned_dirs,
        skipped_reparse: counters.skipped_reparse,
        skipped_cloud: counters.skipped_cloud,
        duration_ms: started.elapsed().as_millis() as u64,
        insights,
        categories,
        large_files,
    };

    Ok((store, summary))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn scans_nested_directories_accurately_and_supports_cancel() {
        let tmp = std::env::temp_dir().join(format!("pc_manage_scan_test_{}", uuid::Uuid::new_v4()));
        let sub = tmp.join("project").join("node_modules");
        fs::create_dir_all(&sub).unwrap();
        fs::write(tmp.join("a.txt"), vec![1u8; 1024]).unwrap();
        fs::write(sub.join("bundle.js"), vec![2u8; 2048]).unwrap();

        let cancel = Arc::new(AtomicBool::new(false));
        let (store, summary) = scan_directory("test-1".into(), &tmp, cancel, |_| {}).unwrap();
        assert_eq!(summary.total_bytes, 3072);
        assert_eq!(summary.total_files, 2);
        let root_children = store.get_children(0, 50);
        assert_eq!(root_children.len(), 2); // project dir + a.txt live file
        assert_eq!(summary.large_files.len(), 2);

        // Verify cancellation
        let cancel_now = Arc::new(AtomicBool::new(true));
        let res = scan_directory("test-2".into(), &tmp, cancel_now, |_| {});
        assert!(matches!(res, Err(AppError::Cancelled)));

        let _ = fs::remove_dir_all(&tmp);
    }
}
