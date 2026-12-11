pub mod commands;
pub mod core;
pub mod error;
pub mod state;
pub mod storage;

use crate::core::process::trim_pids;
use crate::error::AppResult;
use crate::state::AppState;
use crate::storage::{AppSettings, AuditLogEntry, Storage, WhitelistEntry};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppRuntimeInfo {
    pub is_elevated: bool,
    pub app_version: &'static str,
    pub self_pid: u32,
    pub window_material: String,
    pub default_dedup_dir: Option<String>,
}

#[tauri::command]
fn get_runtime_info(state: tauri::State<'_, AppState>) -> AppRuntimeInfo {
    let window_material = state.window_material.lock().unwrap().clone();
    let default_dedup_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .map(|p| p.to_string_lossy().to_string());
    AppRuntimeInfo {
        is_elevated: core::elevation::is_elevated(),
        app_version: env!("CARGO_PKG_VERSION"),
        self_pid: std::process::id(),
        window_material,
        default_dedup_dir,
    }
}

#[tauri::command]
fn sync_window_material_theme(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    dark: Option<bool>,
) {
    let mat = state.window_material.lock().unwrap().clone();
    if mat != "mica" {
        return;
    }
    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        let _ = window_vibrancy::apply_mica(&window, dark);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, dark);
}

#[tauri::command]
fn request_admin_relaunch(app: tauri::AppHandle) -> AppResult<()> {
    core::elevation::relaunch_as_admin()?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> AppResult<()> {
    core::elevation::reveal_in_explorer(&path)
}

#[tauri::command]
fn get_settings(state: tauri::State<'_, AppState>) -> AppResult<AppSettings> {
    state.storage.get_settings()
}

#[tauri::command]
fn save_settings(state: tauri::State<'_, AppState>, settings: AppSettings) -> AppResult<()> {
    state.storage.save_settings(&settings)
}

#[tauri::command]
fn list_whitelist(state: tauri::State<'_, AppState>) -> AppResult<Vec<WhitelistEntry>> {
    state.storage.list_whitelist()
}

#[tauri::command]
fn add_whitelist(
    state: tauri::State<'_, AppState>,
    entry_type: String,
    value: String,
    note: String,
) -> AppResult<WhitelistEntry> {
    state.storage.add_whitelist(&entry_type, &value, &note)
}

#[tauri::command]
fn remove_whitelist(state: tauri::State<'_, AppState>, id: i64) -> AppResult<()> {
    state.storage.remove_whitelist(id)
}

#[tauri::command]
fn list_audit_logs(
    state: tauri::State<'_, AppState>,
    limit: Option<usize>,
) -> AppResult<Vec<AuditLogEntry>> {
    state.storage.list_audit_logs(limit.unwrap_or(50))
}

fn spawn_memory_monitor_service(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(1));
        loop {
            ticker.tick().await;
            let state = app.state::<AppState>();
            if state.memory_paused.load(Ordering::Relaxed) {
                continue;
            }

            let tracker = state.memory_tracker.clone();
            let snap_res = tauri::async_runtime::spawn_blocking(move || {
                let mut guard = tracker.lock().unwrap();
                guard.sample_now()
            })
            .await;

            let Ok(snapshot) = snap_res else { continue };
            {
                *state.latest_memory.lock().unwrap() = Some(snapshot.clone());
            }

            let _ = app.emit("memory:snapshot", &snapshot);

            // Evaluate automation rules on the live 1Hz stream
            if let Ok(rules) = state.storage.list_memory_rules() {
                let now_sec = snapshot.system.timestamp_ms / 1000;
                let triggered = {
                    let mut eval = state.rule_evaluator.lock().unwrap();
                    eval.evaluate(&rules, &snapshot, now_sec)
                };

                if !triggered.is_empty() {
                    let wl = state.storage.list_whitelist().unwrap_or_default();
                    for item in triggered {
                        let mut freed_bytes: u64 = 0;
                        let mut action_desc = item.observed_summary.clone();

                        if item.rule.action == "trim" || item.rule.action == "notify_and_trim" {
                            if let Ok(trim_res) =
                                trim_pids(&item.rule.name, &item.target_pids, &wl)
                            {
                                freed_bytes = trim_res.freed_bytes;
                                let mb = freed_bytes as f64 / (1024.0 * 1024.0);
                                action_desc = format!(
                                    "{}；已自动修剪 {} 个进程，释放 {:.1} MB",
                                    item.observed_summary, trim_res.trimmed_count, mb
                                );
                            }
                        }

                        let _ = state.storage.record_rule_trigger(&item.rule.id, &action_desc);
                        let _ = state.storage.append_audit_log(
                            "memory_rule",
                            &format!("[{}] {}", item.rule.name, action_desc),
                            freed_bytes as i64,
                        );

                        if item.rule.action == "notify" || item.rule.action == "notify_and_trim" {
                            let _ = app
                                .notification()
                                .builder()
                                .title(format!("PC Manage · {}", item.rule.name))
                                .body(&action_desc)
                                .show();
                        }

                        let _ = app.emit(
                            "memory:rule_triggered",
                            serde_json::json!({
                                "ruleId": item.rule.id,
                                "ruleName": item.rule.name,
                                "summary": action_desc,
                                "freedBytes": freed_bytes,
                            }),
                        );
                    }
                }
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let storage = Storage::open_default().expect("Failed to initialize SQLite storage");
    let app_state = AppState::new(storage);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(app_state)
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                if window_vibrancy::apply_mica(&window, None).is_ok() {
                    // Win11 supports native Mica + rounded corners + shadow cleanly
                    let _ = window.set_shadow(true);
                    let state = app.state::<AppState>();
                    *state.window_material.lock().unwrap() = "mica".to_string();
                    let _ = window.emit("window:material", "mica");
                } else {
                    // Win10 fallback: keep shadow=false to prevent tao 7px black frame
                    let state = app.state::<AppState>();
                    *state.window_material.lock().unwrap() = "none".to_string();
                    let _ = window.emit("window:material", "none");
                }
            }
            spawn_memory_monitor_service(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Core & Settings
            get_runtime_info,
            sync_window_material_theme,
            request_admin_relaunch,
            reveal_in_explorer,
            get_settings,
            save_settings,
            list_whitelist,
            add_whitelist,
            remove_whitelist,
            list_audit_logs,
            // Disk Analyzer
            commands::disk_cmds::get_drives,
            commands::disk_cmds::start_disk_scan,
            commands::disk_cmds::cancel_disk_scan,
            commands::disk_cmds::clear_disk_scan_session,
            commands::disk_cmds::get_scan_summary,
            commands::disk_cmds::get_directory_children,
            commands::disk_cmds::get_directory_breadcrumbs,
            // Cleaner & Dedup
            commands::cleaner_cmds::scan_cleaner_targets,
            commands::cleaner_cmds::run_smart_clean,
            commands::cleaner_cmds::cancel_smart_clean,
            commands::cleaner_cmds::trash_paths,
            commands::cleaner_cmds::fetch_deep_clean_status,
            commands::cleaner_cmds::run_deep_clean_action,
            commands::cleaner_cmds::scan_duplicate_files,
            // Memory & Rules
            commands::memory_cmds::get_memory_snapshot,
            commands::memory_cmds::get_memory_history,
            commands::memory_cmds::set_memory_sampling_paused,
            commands::memory_cmds::trim_process_group,
            commands::memory_cmds::trim_all_memory,
            commands::memory_cmds::kill_process_group,
            commands::memory_cmds::change_process_priority,
            commands::memory_cmds::toggle_process_eco_mode,
            commands::memory_cmds::list_memory_rules,
            commands::memory_cmds::save_memory_rule,
            commands::memory_cmds::delete_memory_rule,
            // Toolbox
            commands::toolbox_cmds::get_network_overview,
            commands::toolbox_cmds::fetch_public_ip,
            commands::toolbox_cmds::flush_dns_cache,
            commands::toolbox_cmds::get_hosts_quick_info,
            commands::toolbox_cmds::open_hosts_file,
            commands::toolbox_cmds::get_env_inspect_summary,
            commands::toolbox_cmds::open_system_env_dialog,
            commands::toolbox_cmds::get_system_summary,
            commands::toolbox_cmds::open_windows_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PC Manage");
}
