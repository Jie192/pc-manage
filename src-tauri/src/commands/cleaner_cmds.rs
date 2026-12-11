use crate::core::cleaner::deep_clean::{
    clean_windows_update_cache, get_deep_clean_status, run_winsxs_cleanup, set_hibernation,
    DeepCleanActionResult, DeepCleanStatus,
};
use crate::core::cleaner::executor::{
    execute_smart_clean_with_progress, move_paths_to_trash, CleanExecutionResult,
};
use crate::core::cleaner::rules::{scan_clean_candidates, CleanCandidate};
use crate::core::dedup::{find_duplicates, DedupResult};
use crate::error::AppResult;
use crate::state::AppState;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn scan_cleaner_targets(state: State<'_, AppState>) -> AppResult<Vec<CleanCandidate>> {
    let wl = state.storage.list_whitelist()?;
    tauri::async_runtime::spawn_blocking(move || scan_clean_candidates(&wl))
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))
}

#[tauri::command]
pub async fn run_smart_clean(
    app: AppHandle,
    state: State<'_, AppState>,
    candidate_ids: Vec<String>,
    explicit_paths: Option<HashMap<String, Vec<String>>>,
) -> AppResult<CleanExecutionResult> {
    let wl = state.storage.list_whitelist()?;
    let storage = state.storage.clone();
    let cancel = state.cleaner_cancel.clone();
    cancel.store(false, Ordering::Relaxed);
    let ids = candidate_ids.clone();

    let res = tauri::async_runtime::spawn_blocking(move || {
        execute_smart_clean_with_progress(&ids, explicit_paths.as_ref(), &wl, cancel, move |progress| {
            let _ = app.emit("cleaner:progress", &progress);
        })
    })
    .await
    .map_err(|e| crate::error::AppError::System(e.to_string()))??;

    let _ = storage.append_audit_log(
        "clean",
        &format!(
            "{}（{} 项），共清理 {} 个文件/目录",
            if res.cancelled { "智能清理已取消" } else { "执行智能清理" },
            candidate_ids.len(),
            res.cleaned_items
        ),
        res.freed_bytes as i64,
    );
    Ok(res)
}

#[tauri::command]
pub fn cancel_smart_clean(state: State<'_, AppState>) -> AppResult<()> {
    state.cleaner_cancel.store(true, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub async fn trash_paths(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> AppResult<CleanExecutionResult> {
    let wl = state.storage.list_whitelist()?;
    let storage = state.storage.clone();
    let count_req = paths.len();

    let res = tauri::async_runtime::spawn_blocking(move || move_paths_to_trash(&paths, &wl))
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))??;

    let _ = storage.append_audit_log(
        "clean",
        &format!(
            "手动移入回收站（请求 {} 项，成功 {} 项）",
            count_req, res.cleaned_items
        ),
        res.freed_bytes as i64,
    );
    Ok(res)
}

#[tauri::command]
pub async fn fetch_deep_clean_status() -> AppResult<DeepCleanStatus> {
    tauri::async_runtime::spawn_blocking(get_deep_clean_status)
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))
}

#[tauri::command]
pub async fn run_deep_clean_action(
    state: State<'_, AppState>,
    action: String,
) -> AppResult<DeepCleanActionResult> {
    let storage = state.storage.clone();
    let act = action.clone();

    let res = tauri::async_runtime::spawn_blocking(move || match act.as_str() {
        "disable_hibernation" => set_hibernation(false),
        "enable_hibernation" => set_hibernation(true),
        "clean_windows_update" => clean_windows_update_cache(),
        "winsxs_cleanup" => run_winsxs_cleanup(),
        _ => Err(crate::error::AppError::InvalidArgument(format!(
            "未知深度清理动作: {}",
            act
        ))),
    })
    .await
    .map_err(|e| crate::error::AppError::System(e.to_string()))??;

    let _ = storage.append_audit_log("deep_clean", &res.message, res.freed_bytes as i64);
    Ok(res)
}

#[tauri::command]
pub async fn scan_duplicate_files(
    state: State<'_, AppState>,
    root_path: String,
    min_size_mb: Option<u64>,
) -> AppResult<DedupResult> {
    let wl = state.storage.list_whitelist()?;
    let min_bytes = min_size_mb.unwrap_or(1).max(1) * 1024 * 1024;
    let path = PathBuf::from(root_path);

    tauri::async_runtime::spawn_blocking(move || find_duplicates(&path, min_bytes, &wl))
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))?
}
