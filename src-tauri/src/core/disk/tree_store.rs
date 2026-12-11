use crate::core::cleaner::safety::is_system_protected_path;
use crate::core::disk::attribution::classify_file;
use serde::Serialize;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;

pub const NO_PARENT: u32 = u32::MAX;

/// Ultra-compact directory-only node stored in Rust memory.
/// Leaf files are aggregated into directory totals during scan and read live for the
/// single currently-viewed directory on drill-down — reducing RAM on a 1.4M-file drive
/// from ~650 MB down to ~10-20 MB (~97% savings).
#[derive(Debug)]
pub struct DirNode {
    pub parent_id: u32,
    pub name: Box<str>,
    pub size_bytes: u64,
    pub file_count: u64,
    pub children: Vec<u32>,
    pub tag: &'static str,
    pub is_protected: bool,
    pub modified_ts: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskNodeItem {
    pub id: usize,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_dir: bool,
    pub file_count: u64,
    pub share_percent: f32,
    pub category: String,
    pub tag: String,
    pub is_protected: bool,
    pub is_cloud_only: bool,
    pub modified_ts: i64,
}

/// Compact directory-only Arena tree stored in Rust memory.
pub struct DiskTreeStore {
    pub root_id: usize,
    pub root_path: Box<str>,
    pub nodes: Vec<DirNode>,
}

impl DiskTreeStore {
    pub fn new(root_name: String, root_path: String) -> Self {
        let root = DirNode {
            parent_id: NO_PARENT,
            name: root_name.into_boxed_str(),
            size_bytes: 0,
            file_count: 0,
            children: Vec::new(),
            tag: "",
            is_protected: false,
            modified_ts: 0,
        };
        Self {
            root_id: 0,
            root_path: root_path.into_boxed_str(),
            nodes: vec![root],
        }
    }

    pub fn add_dir(&mut self, node: DirNode) -> usize {
        let id = self.nodes.len();
        let parent_id = node.parent_id;
        self.nodes.push(node);
        if parent_id != NO_PARENT {
            if let Some(parent) = self.nodes.get_mut(parent_id as usize) {
                parent.children.push(id as u32);
            }
        }
        id
    }

    /// Reclaim over-allocated Vec capacities once scan finishes.
    pub fn compact(&mut self) {
        self.nodes.shrink_to_fit();
        for node in &mut self.nodes {
            node.children.shrink_to_fit();
        }
    }

    /// Reconstruct full absolute path on demand from parent chain (avoids storing
    /// hundreds of thousands of duplicated full path strings in RAM).
    pub fn full_path(&self, node_id: usize) -> String {
        if node_id == 0 {
            return self.root_path.to_string();
        }
        let mut parts: Vec<&str> = Vec::with_capacity(12);
        let mut cur = node_id;
        while cur != 0 {
            let Some(n) = self.nodes.get(cur) else { break };
            parts.push(&n.name);
            if n.parent_id == NO_PARENT {
                break;
            }
            cur = n.parent_id as usize;
        }
        let mut p = PathBuf::from(self.root_path.as_ref());
        for part in parts.into_iter().rev() {
            p.push(part);
        }
        p.to_string_lossy().to_string()
    }

    pub fn get_children(&self, node_id: usize, limit: usize) -> Vec<DiskNodeItem> {
        let Some(parent) = self.nodes.get(node_id) else {
            return Vec::new();
        };
        let parent_size = parent.size_bytes.max(1) as f64;
        let parent_path = self.full_path(node_id);

        // 1. Subdirectories from compact arena (exact precomputed recursive sizes)
        let mut items: Vec<DiskNodeItem> = Vec::with_capacity(parent.children.len() + 32);
        for &cid_u32 in &parent.children {
            let cid = cid_u32 as usize;
            let Some(n) = self.nodes.get(cid) else { continue };
            let mut child_path = PathBuf::from(&parent_path);
            child_path.push(n.name.as_ref());
            items.push(DiskNodeItem {
                id: cid,
                name: n.name.to_string(),
                path: child_path.to_string_lossy().to_string(),
                size_bytes: n.size_bytes,
                is_dir: true,
                file_count: n.file_count,
                share_percent: (n.size_bytes as f64 / parent_size * 100.0) as f32,
                category: "dir".to_string(),
                tag: n.tag.to_string(),
                is_protected: n.is_protected,
                is_cloud_only: false,
                modified_ts: n.modified_ts,
            });
        }

        // 2. Direct files inside ONLY this currently viewed directory (read live in <1ms)
        if let Ok(rd) = std::fs::read_dir(&parent_path) {
            let mut synthetic_file_id = self.nodes.len() + 1;
            for entry in rd.flatten() {
                let entry_path = entry.path();
                let Ok(meta) = std::fs::symlink_metadata(&entry_path) else { continue };
                if meta.is_dir() {
                    continue;
                }
                let is_cloud_only = is_cloud_placeholder(&meta);
                let size_bytes = if is_cloud_only { 0 } else { meta.len() };
                let name = entry.file_name().to_string_lossy().to_string();
                let path_str = entry_path.to_string_lossy().to_string();
                let (cat, tag) = classify_file(&path_str, &name);
                let modified_ts = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);

                items.push(DiskNodeItem {
                    id: synthetic_file_id,
                    name,
                    path: path_str.clone(),
                    size_bytes,
                    is_dir: false,
                    file_count: 1,
                    share_percent: (size_bytes as f64 / parent_size * 100.0) as f32,
                    category: cat.to_string(),
                    tag: if is_cloud_only {
                        "云端占位文件 (不占本地空间)".to_string()
                    } else {
                        tag.to_string()
                    },
                    is_protected: is_system_protected_path(&path_str),
                    is_cloud_only,
                    modified_ts,
                });
                synthetic_file_id += 1;
            }
        }

        items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        if limit > 0 && items.len() > limit {
            items.truncate(limit);
        }
        items
    }

    pub fn get_breadcrumbs(&self, mut node_id: usize) -> Vec<DiskNodeItem> {
        let mut chain = Vec::new();
        let total = self.nodes.get(self.root_id).map(|n| n.size_bytes).unwrap_or(1).max(1) as f64;
        while let Some(n) = self.nodes.get(node_id) {
            chain.push(DiskNodeItem {
                id: node_id,
                name: n.name.to_string(),
                path: self.full_path(node_id),
                size_bytes: n.size_bytes,
                is_dir: true,
                file_count: n.file_count,
                share_percent: (n.size_bytes as f64 / total * 100.0) as f32,
                category: "dir".to_string(),
                tag: n.tag.to_string(),
                is_protected: n.is_protected,
                is_cloud_only: false,
                modified_ts: n.modified_ts,
            });
            if n.parent_id == NO_PARENT {
                break;
            }
            node_id = n.parent_id as usize;
        }
        chain.reverse();
        chain
    }
}

#[cfg(windows)]
fn is_cloud_placeholder(meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
    const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
    const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
    (meta.file_attributes()
        & (FILE_ATTRIBUTE_OFFLINE
            | FILE_ATTRIBUTE_RECALL_ON_OPEN
            | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS))
        != 0
}

#[cfg(not(windows))]
fn is_cloud_placeholder(_meta: &std::fs::Metadata) -> bool {
    false
}
