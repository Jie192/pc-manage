use crate::core::toolbox::system32_exe;
use crate::error::AppResult;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvVarItem {
    pub name: String,
    pub raw_value: String,
    pub expanded_value: String,
    pub scope: String, // "user" | "system"
    pub is_expandable: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathEntryItem {
    pub index: usize,
    pub scope: String, // "system" | "user"
    pub raw_value: String,
    pub expanded_value: String,
    pub exists: bool,
    pub is_duplicate: bool,
    pub duplicate_of_scope: Option<String>,
    pub status: String, // "ok" | "missing" | "duplicate"
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvInspectSummary {
    pub variables: Vec<EnvVarItem>,
    pub path_entries: Vec<PathEntryItem>,
    pub total_path_count: usize,
    pub missing_path_count: usize,
    pub duplicate_path_count: usize,
}

/// Normalize a Windows PATH entry for case-insensitive duplicate detection.
fn normalize_path_key(expanded: &str) -> String {
    let trimmed = expanded.trim().trim_matches('"').trim();
    let replaced = trimmed.replace('/', "\\");
    // Strip trailing backslashes except drive root like "C:\"
    let without_trailing = if replaced.len() > 3 {
        replaced.trim_end_matches('\\')
    } else {
        replaced.as_str()
    };
    without_trailing.to_ascii_lowercase()
}

/// Pure, testable PATH analyzer taking `(scope, raw_path_string)` slices plus pluggable expander & existence checker.
pub fn analyze_path_entries_with<FExp, FExists>(
    system_path_raw: Option<&str>,
    user_path_raw: Option<&str>,
    expand_fn: FExp,
    exists_fn: FExists,
) -> Vec<PathEntryItem>
where
    FExp: Fn(&str) -> String,
    FExists: Fn(&str) -> bool,
{
    let mut entries = Vec::new();
    let mut seen: HashMap<String, String> = HashMap::new();
    let mut idx = 0usize;

    let sources = [("system", system_path_raw), ("user", user_path_raw)];
    for (scope, maybe_raw) in sources {
        let Some(raw_str) = maybe_raw else { continue };
        for segment in raw_str.split(';') {
            let trimmed = segment.trim();
            if trimmed.is_empty() {
                continue;
            }
            let unquoted_raw = trimmed.trim_matches('"').trim();
            if unquoted_raw.is_empty() {
                continue;
            }

            let expanded = expand_fn(unquoted_raw).trim().trim_matches('"').to_string();
            let norm_key = normalize_path_key(&expanded);
            let exists = !expanded.is_empty() && exists_fn(&expanded);

            let duplicate_of_scope = seen.get(&norm_key).cloned();
            let is_duplicate = duplicate_of_scope.is_some();
            if !is_duplicate && !norm_key.is_empty() {
                seen.insert(norm_key, scope.to_string());
            }

            let status = if !exists {
                "missing"
            } else if is_duplicate {
                "duplicate"
            } else {
                "ok"
            };

            idx += 1;
            entries.push(PathEntryItem {
                index: idx,
                scope: scope.to_string(),
                raw_value: unquoted_raw.to_string(),
                expanded_value: expanded,
                exists,
                is_duplicate,
                duplicate_of_scope,
                status: status.to_string(),
            });
        }
    }

    entries
}

#[cfg(windows)]
pub fn get_env_inspect_summary() -> AppResult<EnvInspectSummary> {
    use crate::core::toolbox::reg;
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

    const USER_ENV_KEY: &str = "Environment";
    const SYSTEM_ENV_KEY: &str = r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment";

    let user_raw = reg::enum_string_values(HKEY_CURRENT_USER, USER_ENV_KEY);
    let system_raw = reg::enum_string_values(HKEY_LOCAL_MACHINE, SYSTEM_ENV_KEY);

    let mut variables = Vec::with_capacity(user_raw.len() + system_raw.len());
    let mut user_path_str: Option<String> = None;
    let mut system_path_str: Option<String> = None;

    for (name, raw_value, is_expandable) in user_raw {
        if name.eq_ignore_ascii_case("PATH") {
            user_path_str = Some(raw_value.clone());
        }
        let expanded_value = if is_expandable || raw_value.contains('%') {
            reg::expand_env_strings(&raw_value)
        } else {
            raw_value.clone()
        };
        variables.push(EnvVarItem {
            name,
            raw_value,
            expanded_value,
            scope: "user".to_string(),
            is_expandable,
        });
    }

    for (name, raw_value, is_expandable) in system_raw {
        if name.eq_ignore_ascii_case("PATH") {
            system_path_str = Some(raw_value.clone());
        }
        let expanded_value = if is_expandable || raw_value.contains('%') {
            reg::expand_env_strings(&raw_value)
        } else {
            raw_value.clone()
        };
        variables.push(EnvVarItem {
            name,
            raw_value,
            expanded_value,
            scope: "system".to_string(),
            is_expandable,
        });
    }

    variables.sort_by(|a, b| {
        a.name
            .to_ascii_lowercase()
            .cmp(&b.name.to_ascii_lowercase())
            .then_with(|| a.scope.cmp(&b.scope))
    });

    let path_entries = analyze_path_entries_with(
        system_path_str.as_deref(),
        user_path_str.as_deref(),
        reg::expand_env_strings,
        |p| Path::new(p).exists(),
    );

    let total_path_count = path_entries.len();
    let missing_path_count = path_entries.iter().filter(|e| !e.exists).count();
    let duplicate_path_count = path_entries.iter().filter(|e| e.is_duplicate).count();

    Ok(EnvInspectSummary {
        variables,
        path_entries,
        total_path_count,
        missing_path_count,
        duplicate_path_count,
    })
}

#[cfg(not(windows))]
pub fn get_env_inspect_summary() -> AppResult<EnvInspectSummary> {
    Ok(EnvInspectSummary {
        variables: Vec::new(),
        path_entries: Vec::new(),
        total_path_count: 0,
        missing_path_count: 0,
        duplicate_path_count: 0,
    })
}

/// Open the native Windows Environment Variables dialog (`rundll32 sysdm.cpl,EditEnvironmentVariables`).
pub fn open_system_env_dialog() -> AppResult<()> {
    #[cfg(windows)]
    {
        Command::new(system32_exe("rundll32.exe"))
            .arg("sysdm.cpl,EditEnvironmentVariables")
            .spawn()?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err(AppError::System("仅 Windows 支持打开环境变量设置窗口".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_analyze_path_entries_detects_missing_and_duplicates() {
        let sys = r"C:\Windows\System32;C:\MissingTool\bin;;C:\windows\system32\";
        let usr = r"%USERPROFILE%\.cargo\bin;C:\Windows\System32";

        let result = analyze_path_entries_with(
            Some(sys),
            Some(usr),
            |raw| raw.replace("%USERPROFILE%", r"C:\Users\demo"),
            |p| p.eq_ignore_ascii_case(r"C:\Windows\System32")
                || p.eq_ignore_ascii_case(r"C:\Windows\System32\")
                || p.eq_ignore_ascii_case(r"C:\Users\demo\.cargo\bin"),
        );

        assert_eq!(result.len(), 5);
        assert_eq!(result[0].status, "ok");
        assert_eq!(result[1].status, "missing");
        assert!(!result[1].exists);

        // Trailing slash + case insensitive duplicate in same scope
        assert_eq!(result[2].status, "duplicate");
        assert!(result[2].is_duplicate);
        assert_eq!(result[2].duplicate_of_scope.as_deref(), Some("system"));

        // Expanded user path exists
        assert_eq!(result[3].status, "ok");
        assert_eq!(result[3].expanded_value, r"C:\Users\demo\.cargo\bin");

        // Cross-scope duplicate
        assert_eq!(result[4].status, "duplicate");
        assert_eq!(result[4].scope, "user");
        assert_eq!(result[4].duplicate_of_scope.as_deref(), Some("system"));
    }
}
