pub mod commands;
pub mod core;
pub mod error;
pub mod state;
pub mod storage;

use crate::core::process::{trim_pids, trim_self_working_set};
use crate::error::AppResult;
use crate::state::AppState;
use crate::storage::{AppSettings, AuditLogEntry, Storage, WhitelistEntry};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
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
    pub data_dir: String,
    pub exe_path: String,
    pub autostart_enabled: bool,
}

#[tauri::command]
fn get_runtime_info(state: tauri::State<'_, AppState>) -> AppRuntimeInfo {
    let window_material = state.window_material.lock().unwrap().clone();
    let default_dedup_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .map(|p| p.to_string_lossy().to_string());
    let data_dir = Storage::default_data_dir().to_string_lossy().to_string();
    let exe_path = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    AppRuntimeInfo {
        is_elevated: core::elevation::is_elevated(),
        app_version: env!("CARGO_PKG_VERSION"),
        self_pid: std::process::id(),
        window_material,
        default_dedup_dir,
        data_dir,
        exe_path,
        autostart_enabled: core::autostart::is_autostart_enabled(),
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
fn open_data_dir() -> AppResult<()> {
    let dir = Storage::default_data_dir();
    let _ = std::fs::create_dir_all(&dir);
    core::elevation::reveal_in_explorer(&dir.to_string_lossy())
}

#[tauri::command]
async fn pick_folder(
    title: Option<String>,
    initial_dir: Option<String>,
) -> AppResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        core::dialog::pick_folder(title.as_deref(), initial_dir.as_deref())
    })
    .await
    .map_err(|e| error::AppError::System(format!("目录选择器任务异常: {}", e)))?
}

#[tauri::command]
fn get_autostart_enabled() -> bool {
    core::autostart::is_autostart_enabled()
}

#[tauri::command]
fn open_startup_folder() -> AppResult<()> {
    core::autostart::open_startup_folder()
}

#[tauri::command]
fn get_settings(state: tauri::State<'_, AppState>) -> AppResult<AppSettings> {
    state.storage.get_settings()
}

#[tauri::command]
fn save_settings(state: tauri::State<'_, AppState>, settings: AppSettings) -> AppResult<()> {
    state.storage.save_settings(&settings)?;
    state
        .close_to_tray
        .store(settings.close_to_tray, Ordering::Relaxed);
    state.sample_interval_ms.store(
        settings.memory_sample_interval_ms.clamp(1000, 10000),
        Ordering::Relaxed,
    );
    Ok(())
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

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn setup_system_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let show_item = MenuItemBuilder::with_id("tray_show", "打开 PC Manage").build(app)?;
    let trim_item = MenuItemBuilder::with_id("tray_trim", "一键整理内存").build(app)?;
    let quit_item = MenuItemBuilder::with_id("tray_quit", "退出 PC Manage").build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&show_item)
        .item(&trim_item)
        .separator()
        .item(&quit_item)
        .build()?;

    let mut builder = TrayIconBuilder::with_id("pc-manage-tray")
        .tooltip("PC Manage · 系统与存储管家")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray_show" => show_main_window(app),
            "tray_trim" => {
                let app_handle = app.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let state = app_handle.state::<AppState>();
                    let wl = state.storage.list_whitelist().unwrap_or_default();
                    let snap = {
                        let mut guard = state.memory_tracker.lock().unwrap();
                        guard.sample_now()
                    };
                    let targets: Vec<(u32, String)> = snap
                        .apps
                        .iter()
                        .filter(|a| !a.is_protected)
                        .flat_map(|a| a.processes.iter().map(|p| (p.pid, p.name.clone())))
                        .collect();
                    if let Ok(res) = trim_pids("托盘一键整理", &targets, &wl) {
                        let mb = res.freed_bytes as f64 / (1024.0 * 1024.0);
                        let msg = format!(
                            "已整理 {} 个进程，释放 {:.1} MB 物理内存",
                            res.trimmed_count, mb
                        );
                        let _ = state.storage.append_audit_log(
                            "memory_trim",
                            &format!("托盘一键整理：{}", msg),
                            res.freed_bytes as i64,
                        );
                        let _ = app_handle
                            .notification()
                            .builder()
                            .title("PC Manage · 内存整理完成")
                            .body(&msg)
                            .show();
                    }
                    trim_self_working_set();
                });
            }
            "tray_quit" => {
                app.exit(0);
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let _ = builder.build(app)?;
    Ok(())
}

fn spawn_memory_monitor_service(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let interval_ms = {
                let state = app.state::<AppState>();
                state
                    .sample_interval_ms
                    .load(Ordering::Relaxed)
                    .clamp(1000, 10000)
            };
            tokio::time::sleep(Duration::from_millis(interval_ms)).await;
            let state = app.state::<AppState>();

            // Always sample lightweight network speed & proxy status for Dashboard
            let net_tracker = state.network_tracker.clone();
            if let Ok(net_snap) = tauri::async_runtime::spawn_blocking(move || {
                let mut guard = net_tracker.lock().unwrap();
                guard.sample_now()
            })
            .await
            {
                *state.latest_network.lock().unwrap() = Some(net_snap.clone());
                let _ = app.emit("telemetry:network", &net_snap);
            }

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

            // Evaluate automation rules on the live stream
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
    let start_minimized = std::env::args().any(|a| a == "--minimized");

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(app_state)
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.close_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                    trim_self_working_set();
                }
            }
        })
        .setup(move |app| {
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
                if start_minimized {
                    let _ = window.hide();
                }
            }

            let _ = setup_system_tray(app.handle());
            spawn_memory_monitor_service(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Core & Settings
            get_runtime_info,
            sync_window_material_theme,
            request_admin_relaunch,
            reveal_in_explorer,
            open_data_dir,
            pick_folder,
            get_autostart_enabled,
            open_startup_folder,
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
            commands::toolbox_cmds::flush_dns_cache,
            commands::toolbox_cmds::get_hosts_quick_info,
            commands::toolbox_cmds::open_hosts_file,
            commands::toolbox_cmds::get_env_inspect_summary,
            commands::toolbox_cmds::open_system_env_dialog,
            commands::toolbox_cmds::get_system_summary,
            commands::toolbox_cmds::open_windows_settings,
            commands::toolbox_cmds::get_network_telemetry,
            commands::toolbox_cmds::get_network_telemetry_history,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PC Manage");
}
