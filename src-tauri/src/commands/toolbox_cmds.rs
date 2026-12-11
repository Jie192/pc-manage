use crate::core::toolbox::{env_vars, hosts, network, sysinfo};
use crate::error::{AppError, AppResult};
use crate::state::AppState;

#[tauri::command]
pub async fn get_network_overview() -> AppResult<network::NetworkOverview> {
    tauri::async_runtime::spawn_blocking(network::get_network_overview)
        .await
        .map_err(|e| AppError::System(e.to_string()))?
}

#[tauri::command]
pub async fn fetch_public_ip() -> AppResult<network::PublicIpInfo> {
    tauri::async_runtime::spawn_blocking(network::fetch_public_ip)
        .await
        .map_err(|e| AppError::System(e.to_string()))?
}

#[tauri::command]
pub async fn flush_dns_cache(
    state: tauri::State<'_, AppState>,
) -> AppResult<network::FlushDnsResult> {
    let res = tauri::async_runtime::spawn_blocking(network::flush_dns_cache)
        .await
        .map_err(|e| AppError::System(e.to_string()))??;

    let _ = state
        .storage
        .append_audit_log("toolbox", "刷新 Windows DNS 解析缓存", 0);
    Ok(res)
}

#[tauri::command]
pub async fn get_hosts_quick_info() -> AppResult<hosts::HostsQuickInfo> {
    tauri::async_runtime::spawn_blocking(hosts::get_hosts_quick_info)
        .await
        .map_err(|e| AppError::System(e.to_string()))
}

#[tauri::command]
pub fn open_hosts_file(state: tauri::State<'_, AppState>, as_admin: bool) -> AppResult<()> {
    hosts::open_hosts_file(as_admin)?;
    if as_admin {
        let _ = state
            .storage
            .append_audit_log("toolbox", "以管理员权限在记事本中打开系统 hosts 文件", 0);
    }
    Ok(())
}

#[tauri::command]
pub async fn get_env_inspect_summary() -> AppResult<env_vars::EnvInspectSummary> {
    tauri::async_runtime::spawn_blocking(env_vars::get_env_inspect_summary)
        .await
        .map_err(|e| AppError::System(e.to_string()))?
}

#[tauri::command]
pub fn open_system_env_dialog() -> AppResult<()> {
    env_vars::open_system_env_dialog()
}

#[tauri::command]
pub async fn get_system_summary() -> AppResult<sysinfo::SystemSummary> {
    tauri::async_runtime::spawn_blocking(sysinfo::get_system_summary)
        .await
        .map_err(|e| AppError::System(e.to_string()))?
}

#[tauri::command]
pub fn open_windows_settings(uri: String) -> AppResult<()> {
    sysinfo::open_windows_settings(&uri)
}
