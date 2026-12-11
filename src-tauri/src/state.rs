use crate::core::disk::scanner::DiskScanSummary;
use crate::core::disk::tree_store::DiskTreeStore;
use crate::core::memory::{MemorySnapshotPayload, MemoryTracker};
use crate::core::rules::RuleEvaluator;
use crate::storage::Storage;
use std::collections::HashMap;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

pub struct ActiveScanSession {
    pub store: DiskTreeStore,
    pub summary: DiskScanSummary,
}

/// Centralized application state shared across all Tauri commands and background services.
/// Designed so future modules (e.g. startup manager, network monitor) can simply register new fields here.
pub struct AppState {
    pub storage: Arc<Storage>,
    pub scan_sessions: Arc<Mutex<HashMap<String, ActiveScanSession>>>,
    pub scan_cancel_tokens: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    pub memory_tracker: Arc<Mutex<MemoryTracker>>,
    pub latest_memory: Arc<Mutex<Option<MemorySnapshotPayload>>>,
    pub rule_evaluator: Arc<Mutex<RuleEvaluator>>,
    pub memory_paused: Arc<AtomicBool>,
    pub cleaner_cancel: Arc<AtomicBool>,
    pub window_material: Arc<Mutex<String>>,
}

impl AppState {
    pub fn new(storage: Storage) -> Self {
        Self {
            storage: Arc::new(storage),
            scan_sessions: Arc::new(Mutex::new(HashMap::new())),
            scan_cancel_tokens: Arc::new(Mutex::new(HashMap::new())),
            memory_tracker: Arc::new(Mutex::new(MemoryTracker::new())),
            latest_memory: Arc::new(Mutex::new(None)),
            rule_evaluator: Arc::new(Mutex::new(RuleEvaluator::default())),
            memory_paused: Arc::new(AtomicBool::new(false)),
            cleaner_cancel: Arc::new(AtomicBool::new(false)),
            window_material: Arc::new(Mutex::new("none".to_string())),
        }
    }
}
