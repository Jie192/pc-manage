use crate::core::disk::scanner::DiskScanSummary;
use crate::core::disk::tree_store::DiskTreeStore;
use crate::core::memory::{MemorySnapshotPayload, MemoryTracker};
use crate::core::network_monitor::{NetworkSpeedTracker, NetworkTelemetrySnapshot};
use crate::core::rules::RuleEvaluator;
use crate::storage::Storage;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64};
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
    pub network_tracker: Arc<Mutex<NetworkSpeedTracker>>,
    pub latest_network: Arc<Mutex<Option<NetworkTelemetrySnapshot>>>,
    pub rule_evaluator: Arc<Mutex<RuleEvaluator>>,
    pub memory_paused: Arc<AtomicBool>,
    pub cleaner_cancel: Arc<AtomicBool>,
    pub window_material: Arc<Mutex<String>>,
    pub close_to_tray: Arc<AtomicBool>,
    pub sample_interval_ms: Arc<AtomicU64>,
}

impl AppState {
    pub fn new(storage: Storage) -> Self {
        let initial_settings = storage.get_settings().unwrap_or_default();
        Self {
            storage: Arc::new(storage),
            scan_sessions: Arc::new(Mutex::new(HashMap::new())),
            scan_cancel_tokens: Arc::new(Mutex::new(HashMap::new())),
            memory_tracker: Arc::new(Mutex::new(MemoryTracker::new())),
            latest_memory: Arc::new(Mutex::new(None)),
            network_tracker: Arc::new(Mutex::new(NetworkSpeedTracker::new())),
            latest_network: Arc::new(Mutex::new(None)),
            rule_evaluator: Arc::new(Mutex::new(RuleEvaluator::default())),
            memory_paused: Arc::new(AtomicBool::new(false)),
            cleaner_cancel: Arc::new(AtomicBool::new(false)),
            window_material: Arc::new(Mutex::new("none".to_string())),
            close_to_tray: Arc::new(AtomicBool::new(initial_settings.close_to_tray)),
            sample_interval_ms: Arc::new(AtomicU64::new(
                initial_settings.memory_sample_interval_ms.clamp(1000, 10000),
            )),
        }
    }
}
