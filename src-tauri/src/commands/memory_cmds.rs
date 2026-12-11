use crate::core::memory::{MemorySnapshotPayload, SystemMemorySnapshot};
use crate::core::process::{
    set_eco_mode, set_priority, terminate_pids, trim_pids, EcoModeResult, TrimResult,
};
use crate::error::AppResult;
use crate::state::AppState;
use crate::storage::MemoryRuleRecord;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[tauri::command]
pub fn get_memory_snapshot(state: State<'_, AppState>) -> AppResult<MemorySnapshotPayload> {
    if let Some(latest) = state.latest_memory.lock().unwrap().clone() {
        return Ok(latest);
    }
    let mut tracker = state.memory_tracker.lock().unwrap();
    let snap = tracker.sample_now();
    *state.latest_memory.lock().unwrap() = Some(snap.clone());
    Ok(snap)
}

#[tauri::command]
pub fn get_memory_history(state: State<'_, AppState>) -> AppResult<Vec<SystemMemorySnapshot>> {
    let tracker = state.memory_tracker.lock().unwrap();
    Ok(tracker.get_system_history())
}

#[tauri::command]
pub fn set_memory_sampling_paused(state: State<'_, AppState>, paused: bool) -> AppResult<()> {
    state.memory_paused.store(paused, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub async fn trim_process_group(
    state: State<'_, AppState>,
    target_label: String,
    processes: Vec<(u32, String)>,
) -> AppResult<TrimResult> {
    let wl = state.storage.list_whitelist()?;
    let storage = state.storage.clone();
    let label = target_label.clone();

    let res = tauri::async_runtime::spawn_blocking(move || trim_pids(&label, &processes, &wl))
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))??;

    let _ = storage.append_audit_log(
        "memory_trim",
        &format!(
            "手动修剪 [{}] 工作集（{} 个进程）",
            target_label, res.trimmed_count
        ),
        res.freed_bytes as i64,
    );
    Ok(res)
}

#[tauri::command]
pub async fn trim_all_memory(state: State<'_, AppState>) -> AppResult<TrimResult> {
    let wl = state.storage.list_whitelist()?;
    let storage = state.storage.clone();
    let all_items: Vec<(u32, String)> = {
        let latest = state.latest_memory.lock().unwrap();
        if let Some(snap) = latest.as_ref() {
            snap.apps
                .iter()
                .filter(|a| !a.is_protected)
                .flat_map(|a| a.processes.iter().map(|p| (p.pid, p.name.clone())))
                .collect()
        } else {
            Vec::new()
        }
    };

    let res = tauri::async_runtime::spawn_blocking(move || trim_pids("全系统可整理应用", &all_items, &wl))
        .await
        .map_err(|e| crate::error::AppError::System(e.to_string()))??;

    let _ = storage.append_audit_log(
        "memory_trim",
        &format!("一键整理全局工作集（{} 个进程）", res.trimmed_count),
        res.freed_bytes as i64,
    );
    Ok(res)
}

#[tauri::command]
pub fn kill_process_group(
    state: State<'_, AppState>,
    target_label: String,
    processes: Vec<(u32, String)>,
) -> AppResult<usize> {
    let wl = state.storage.list_whitelist()?;
    let count = terminate_pids(&processes, &wl)?;
    let _ = state.storage.append_audit_log(
        "process_kill",
        &format!("结束应用 [{}] 共 {} 个进程", target_label, count),
        0,
    );
    Ok(count)
}

fn emit_fresh_snapshot(app: &AppHandle, state: &State<'_, AppState>) {
    let mut tracker = state.memory_tracker.lock().unwrap();
    let snap = tracker.sample_now();
    *state.latest_memory.lock().unwrap() = Some(snap.clone());
    let _ = app.emit("memory:snapshot", &snap);
}

#[tauri::command]
pub fn change_process_priority(
    app: AppHandle,
    state: State<'_, AppState>,
    processes: Vec<(u32, String)>,
    level: String,
) -> AppResult<usize> {
    let wl = state.storage.list_whitelist()?;
    let count = set_priority(&processes, &level, &wl)?;
    emit_fresh_snapshot(&app, &state);
    Ok(count)
}

#[tauri::command]
pub fn toggle_process_eco_mode(
    app: AppHandle,
    state: State<'_, AppState>,
    processes: Vec<(u32, String)>,
    enabled: bool,
) -> AppResult<EcoModeResult> {
    let wl = state.storage.list_whitelist()?;
    let res = set_eco_mode(&processes, enabled, &wl)?;
    emit_fresh_snapshot(&app, &state);
    Ok(res)
}

// ---- Memory Automation Rules ----

#[tauri::command]
pub fn list_memory_rules(state: State<'_, AppState>) -> AppResult<Vec<MemoryRuleRecord>> {
    state.storage.list_memory_rules()
}

#[tauri::command]
pub fn save_memory_rule(
    state: State<'_, AppState>,
    mut rule: MemoryRuleRecord,
) -> AppResult<MemoryRuleRecord> {
    if rule.id.trim().is_empty() {
        rule.id = Uuid::new_v4().to_string();
    }
    rule.cooldown_seconds = rule.cooldown_seconds.max(300);
    rule.sustain_seconds = rule.sustain_seconds.max(5);
    state.storage.upsert_memory_rule(&rule)?;
    Ok(rule)
}

#[tauri::command]
pub fn delete_memory_rule(state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.storage.delete_memory_rule(&id)
}
