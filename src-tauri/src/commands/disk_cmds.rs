use crate::core::disk::scanner::{scan_directory, DiskScanSummary};
use crate::core::disk::tree_store::DiskNodeItem;
use crate::core::disk::volume::{list_drives, DriveInfo};
use crate::core::process::trim_self_working_set;
use crate::error::{AppError, AppResult};
use crate::state::{ActiveScanSession, AppState};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[tauri::command]
pub fn get_drives() -> AppResult<Vec<DriveInfo>> {
    list_drives()
}

#[tauri::command]
pub async fn start_disk_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    root_path: String,
) -> AppResult<String> {
    let path = PathBuf::from(&root_path);
    if !path.exists() {
        return Err(AppError::NotFound(format!("目录不存在: {}", root_path)));
    }

    let scan_id = Uuid::new_v4().to_string();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        // Drop any previous scan tree BEFORE starting a new scan so memory never accumulates
        let mut map = state.scan_sessions.lock().unwrap();
        map.clear();
        map.shrink_to_fit();
    }
    trim_self_working_set();
    {
        let mut tokens = state.scan_cancel_tokens.lock().unwrap();
        tokens.insert(scan_id.clone(), cancel.clone());
    }

    let sessions = state.scan_sessions.clone();
    let tokens = state.scan_cancel_tokens.clone();
    let id_clone = scan_id.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let app_for_progress = app.clone();
        let res = scan_directory(id_clone.clone(), &path, cancel, move |progress| {
            let _ = app_for_progress.emit("disk:scan_progress", &progress);
        });

        {
            let mut t = tokens.lock().unwrap();
            t.remove(&id_clone);
        }

        match res {
            Ok((store, summary)) => {
                {
                    let mut map = sessions.lock().unwrap();
                    // Keep only the latest scan tree in memory to stay ultra-lightweight
                    map.clear();
                    map.insert(
                        id_clone.clone(),
                        ActiveScanSession {
                            store,
                            summary: summary.clone(),
                        },
                    );
                }
                // Reclaim temporary scan heap pages back to Windows immediately
                trim_self_working_set();
                let _ = app.emit("disk:scan_complete", &summary);
            }
            Err(AppError::Cancelled) => {
                trim_self_working_set();
                let _ = app.emit("disk:scan_cancelled", &id_clone);
            }
            Err(err) => {
                trim_self_working_set();
                let _ = app.emit(
                    "disk:scan_error",
                    serde_json::json!({ "scanId": id_clone, "message": err.to_string() }),
                );
            }
        }
    });

    Ok(scan_id)
}

#[tauri::command]
pub fn cancel_disk_scan(state: State<'_, AppState>, scan_id: String) -> AppResult<()> {
    let tokens = state.scan_cancel_tokens.lock().unwrap();
    if let Some(flag) = tokens.get(&scan_id) {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub fn clear_disk_scan_session(state: State<'_, AppState>) -> AppResult<()> {
    {
        let mut map = state.scan_sessions.lock().unwrap();
        map.clear();
        map.shrink_to_fit();
    }
    trim_self_working_set();
    Ok(())
}

#[tauri::command]
pub fn get_scan_summary(state: State<'_, AppState>, scan_id: String) -> AppResult<DiskScanSummary> {
    let map = state.scan_sessions.lock().unwrap();
    map.get(&scan_id)
        .map(|s| s.summary.clone())
        .ok_or_else(|| AppError::NotFound("扫描会话已过期，请重新扫描".into()))
}

#[tauri::command]
pub fn get_directory_children(
    state: State<'_, AppState>,
    scan_id: String,
    node_id: usize,
    limit: Option<usize>,
) -> AppResult<Vec<DiskNodeItem>> {
    let map = state.scan_sessions.lock().unwrap();
    let session = map
        .get(&scan_id)
        .ok_or_else(|| AppError::NotFound("扫描会话已过期，请重新扫描".into()))?;
    Ok(session.store.get_children(node_id, limit.unwrap_or(500)))
}

#[tauri::command]
pub fn get_directory_breadcrumbs(
    state: State<'_, AppState>,
    scan_id: String,
    node_id: usize,
) -> AppResult<Vec<DiskNodeItem>> {
    let map = state.scan_sessions.lock().unwrap();
    let session = map
        .get(&scan_id)
        .ok_or_else(|| AppError::NotFound("扫描会话已过期，请重新扫描".into()))?;
    Ok(session.store.get_breadcrumbs(node_id))
}
