use crate::error::AppResult;
use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Persistent SQLite storage with versioned schema migrations for future extensibility.
pub struct Storage {
    conn: Mutex<Connection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhitelistEntry {
    pub id: i64,
    pub entry_type: String, // "path" | "process"
    pub value: String,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogEntry {
    pub id: i64,
    pub category: String, // "clean" | "deep_clean" | "memory_trim" | "memory_rule" | "process_kill"
    pub detail: String,
    pub freed_bytes: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryRuleRecord {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub target_type: String, // "global" | "process"
    pub target_process: Option<String>,
    pub threshold_mb: Option<u64>,
    pub threshold_percent: Option<f32>,
    pub sustain_seconds: u32,
    pub action: String, // "notify" | "trim" | "notify_and_trim"
    pub cooldown_seconds: u32,
    pub last_triggered_at: Option<String>,
    pub last_result: Option<String>,
}

fn default_close_to_tray() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme_mode: String, // "system" | "dark" | "light"
    pub memory_sample_interval_ms: u64,
    #[serde(default = "default_close_to_tray")]
    pub close_to_tray: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme_mode: "system".to_string(),
            memory_sample_interval_ms: 1000,
            close_to_tray: true,
        }
    }
}

impl Storage {
    pub fn default_data_dir() -> PathBuf {
        let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
        base.join("PCManage")
    }

    pub fn open_default() -> AppResult<Self> {
        let dir = Self::default_data_dir();
        std::fs::create_dir_all(&dir)?;
        Self::open_at(&dir.join("pc_manage.db"))
    }

    pub fn open_at(path: &Path) -> AppResult<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        let storage = Self {
            conn: Mutex::new(conn),
        };
        storage.run_migrations()?;
        Ok(storage)
    }

    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        let storage = Self {
            conn: Mutex::new(conn),
        };
        storage.run_migrations()?;
        Ok(storage)
    }

    /// Versioned migrations make adding new feature tables clean and safe.
    fn run_migrations(&self) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            );",
        )?;

        let current_version: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);

        if current_version < 1 {
            conn.execute_batch(
                "
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS whitelist (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entry_type TEXT NOT NULL,
                    value TEXT NOT NULL UNIQUE,
                    note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    category TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    freed_bytes INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS memory_rules (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    target_type TEXT NOT NULL,
                    target_process TEXT,
                    threshold_mb INTEGER,
                    threshold_percent REAL,
                    sustain_seconds INTEGER NOT NULL DEFAULT 30,
                    action TEXT NOT NULL,
                    cooldown_seconds INTEGER NOT NULL DEFAULT 600,
                    last_triggered_at TEXT,
                    last_result TEXT
                );
                ",
            )?;

            // Seed default sensible rules (safe & non-intrusive)
            let now = Utc::now().to_rfc3339();
            conn.execute(
                "INSERT OR IGNORE INTO memory_rules
                 (id, name, enabled, target_type, target_process, threshold_mb, threshold_percent, sustain_seconds, action, cooldown_seconds)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    "default-global-warn",
                    "全局高内存预警",
                    1,
                    "global",
                    Option::<String>::None,
                    Option::<i64>::None,
                    Some(85.0f64),
                    15,
                    "notify",
                    600
                ],
            )?;
            conn.execute(
                "INSERT OR IGNORE INTO memory_rules
                 (id, name, enabled, target_type, target_process, threshold_mb, threshold_percent, sustain_seconds, action, cooldown_seconds)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    "default-chrome-trim",
                    "Chrome 高占用自动瘦身",
                    0,
                    "process",
                    Some("chrome.exe"),
                    Some(6144i64),
                    Option::<f64>::None,
                    30,
                    "notify_and_trim",
                    600
                ],
            )?;

            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
                params![now],
            )?;
        }

        Ok(())
    }

    // ---- Settings ----
    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let conn = self.conn.lock().unwrap();
        let mut settings = AppSettings::default();
        let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        for row in rows.flatten() {
            match row.0.as_str() {
                "theme_mode" => settings.theme_mode = row.1,
                "memory_sample_interval_ms" => {
                    if let Ok(v) = row.1.parse::<u64>() {
                        settings.memory_sample_interval_ms = v.clamp(1000, 10000);
                    }
                }
                "close_to_tray" => {
                    settings.close_to_tray = row.1 != "false" && row.1 != "0";
                }
                _ => {}
            }
        }
        Ok(settings)
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('theme_mode', ?1)",
            params![settings.theme_mode],
        )?;
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('memory_sample_interval_ms', ?1)",
            params![settings.memory_sample_interval_ms.clamp(1000, 10000).to_string()],
        )?;
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('close_to_tray', ?1)",
            params![if settings.close_to_tray { "true" } else { "false" }],
        )?;
        Ok(())
    }

    // ---- Whitelist ----
    pub fn list_whitelist(&self) -> AppResult<Vec<WhitelistEntry>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, entry_type, value, note, created_at FROM whitelist ORDER BY id DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(WhitelistEntry {
                id: row.get(0)?,
                entry_type: row.get(1)?,
                value: row.get(2)?,
                note: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn add_whitelist(&self, entry_type: &str, value: &str, note: &str) -> AppResult<WhitelistEntry> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let normalized = value.trim().to_string();
        conn.execute(
            "INSERT OR IGNORE INTO whitelist (entry_type, value, note, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![entry_type, normalized, note, now],
        )?;
        let entry = conn.query_row(
            "SELECT id, entry_type, value, note, created_at FROM whitelist WHERE value = ?1",
            params![normalized],
            |row| {
                Ok(WhitelistEntry {
                    id: row.get(0)?,
                    entry_type: row.get(1)?,
                    value: row.get(2)?,
                    note: row.get(3)?,
                    created_at: row.get(4)?,
                })
            },
        )?;
        Ok(entry)
    }

    pub fn remove_whitelist(&self, id: i64) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM whitelist WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---- Audit Logs ----
    pub fn append_audit_log(&self, category: &str, detail: &str, freed_bytes: i64) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO audit_logs (category, detail, freed_bytes, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![category, detail, freed_bytes, now],
        )?;
        Ok(())
    }

    pub fn list_audit_logs(&self, limit: usize) -> AppResult<Vec<AuditLogEntry>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, category, detail, freed_bytes, created_at FROM audit_logs ORDER BY id DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |row| {
            Ok(AuditLogEntry {
                id: row.get(0)?,
                category: row.get(1)?,
                detail: row.get(2)?,
                freed_bytes: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    // ---- Memory Rules ----
    pub fn list_memory_rules(&self) -> AppResult<Vec<MemoryRuleRecord>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, enabled, target_type, target_process, threshold_mb, threshold_percent,
                    sustain_seconds, action, cooldown_seconds, last_triggered_at, last_result
             FROM memory_rules ORDER BY rowid DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            let enabled_i: i64 = row.get(2)?;
            let th_mb: Option<i64> = row.get(5)?;
            let th_pct: Option<f64> = row.get(6)?;
            Ok(MemoryRuleRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                enabled: enabled_i != 0,
                target_type: row.get(3)?,
                target_process: row.get(4)?,
                threshold_mb: th_mb.map(|v| v.max(0) as u64),
                threshold_percent: th_pct.map(|v| v as f32),
                sustain_seconds: row.get::<_, i64>(7)?.max(5) as u32,
                action: row.get(8)?,
                cooldown_seconds: row.get::<_, i64>(9)?.max(300) as u32,
                last_triggered_at: row.get(10)?,
                last_result: row.get(11)?,
            })
        })?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_memory_rule(&self, rule: &MemoryRuleRecord) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        // Enforce minimum 5-minute cooldown to prevent thrashing
        let safe_cooldown = rule.cooldown_seconds.max(300);
        let safe_sustain = rule.sustain_seconds.max(5);
        conn.execute(
            "INSERT INTO memory_rules
             (id, name, enabled, target_type, target_process, threshold_mb, threshold_percent,
              sustain_seconds, action, cooldown_seconds, last_triggered_at, last_result)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
              name = excluded.name,
              enabled = excluded.enabled,
              target_type = excluded.target_type,
              target_process = excluded.target_process,
              threshold_mb = excluded.threshold_mb,
              threshold_percent = excluded.threshold_percent,
              sustain_seconds = excluded.sustain_seconds,
              action = excluded.action,
              cooldown_seconds = excluded.cooldown_seconds,
              last_triggered_at = excluded.last_triggered_at,
              last_result = excluded.last_result",
            params![
                rule.id,
                rule.name,
                if rule.enabled { 1 } else { 0 },
                rule.target_type,
                rule.target_process,
                rule.threshold_mb.map(|v| v as i64),
                rule.threshold_percent.map(|v| v as f64),
                safe_sustain as i64,
                rule.action,
                safe_cooldown as i64,
                rule.last_triggered_at,
                rule.last_result
            ],
        )?;
        Ok(())
    }

    pub fn delete_memory_rule(&self, id: &str) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM memory_rules WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn record_rule_trigger(&self, id: &str, result_msg: &str) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE memory_rules SET last_triggered_at = ?1, last_result = ?2 WHERE id = ?3",
            params![now, result_msg, id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upsert_memory_rule_preserves_order_when_toggling() {
        let storage = Storage::open_in_memory().unwrap();
        let initial = storage.list_memory_rules().unwrap();
        assert!(initial.len() >= 2);
        let original_ids: Vec<String> = initial.iter().map(|r| r.id.clone()).collect();

        // Toggle the last rule and verify its position does NOT jump to the front
        let mut last_rule = initial.last().unwrap().clone();
        last_rule.enabled = !last_rule.enabled;
        storage.upsert_memory_rule(&last_rule).unwrap();

        let after = storage.list_memory_rules().unwrap();
        let after_ids: Vec<String> = after.iter().map(|r| r.id.clone()).collect();
        assert_eq!(original_ids, after_ids);
        assert_eq!(after.last().unwrap().enabled, last_rule.enabled);
    }

    #[test]
    fn settings_roundtrip_persists_close_to_tray_and_interval() {
        let storage = Storage::open_in_memory().unwrap();
        let def = storage.get_settings().unwrap();
        assert!(def.close_to_tray);
        assert_eq!(def.memory_sample_interval_ms, 1000);

        let updated = AppSettings {
            theme_mode: "dark".to_string(),
            memory_sample_interval_ms: 2000,
            close_to_tray: false,
        };
        storage.save_settings(&updated).unwrap();

        let loaded = storage.get_settings().unwrap();
        assert_eq!(loaded.theme_mode, "dark");
        assert_eq!(loaded.memory_sample_interval_ms, 2000);
        assert!(!loaded.close_to_tray);
    }
}
