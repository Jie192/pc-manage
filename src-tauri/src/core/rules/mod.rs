use crate::core::memory::MemorySnapshotPayload;
use crate::storage::MemoryRuleRecord;
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct TriggeredRule {
    pub rule: MemoryRuleRecord,
    pub observed_summary: String,
    pub target_pids: Vec<(u32, String)>,
}

/// Evaluates user-defined memory threshold rules with sustain-duration & cooldown protection.
#[derive(Default)]
pub struct RuleEvaluator {
    breach_since: HashMap<String, i64>,
    last_fired_at: HashMap<String, i64>,
}

impl RuleEvaluator {
    pub fn evaluate(
        &mut self,
        rules: &[MemoryRuleRecord],
        snapshot: &MemorySnapshotPayload,
        now_sec: i64,
    ) -> Vec<TriggeredRule> {
        let mut fired = Vec::new();

        for rule in rules {
            if !rule.enabled {
                self.breach_since.remove(&rule.id);
                continue;
            }

            let cooldown = rule.cooldown_seconds.max(300) as i64;
            if let Some(&last) = self.last_fired_at.get(&rule.id) {
                if now_sec - last < cooldown {
                    continue;
                }
            }

            let (breached, summary, pids) = match rule.target_type.as_str() {
                "global" => {
                    let th = rule.threshold_percent.unwrap_or(85.0);
                    let pct = snapshot.system.usage_percent;
                    if pct >= th {
                        let all_pids: Vec<(u32, String)> = snapshot
                            .apps
                            .iter()
                            .filter(|a| !a.is_protected)
                            .flat_map(|a| a.processes.iter().map(|p| (p.pid, p.name.clone())))
                            .collect();
                        (
                            true,
                            format!("物理内存占用达到 {:.1}%（阈值 {:.0}%）", pct, th),
                            all_pids,
                        )
                    } else {
                        (false, String::new(), Vec::new())
                    }
                }
                "process" => {
                    let target_exe = rule
                        .target_process
                        .as_deref()
                        .unwrap_or("")
                        .trim()
                        .to_lowercase();
                    let th_mb = rule.threshold_mb.unwrap_or(4096);
                    if target_exe.is_empty() {
                        (false, String::new(), Vec::new())
                    } else if let Some(app) = snapshot
                        .apps
                        .iter()
                        .find(|a| !a.is_protected && a.exe_name.to_lowercase() == target_exe)
                    {
                        let used_mb = app.private_working_set / (1024 * 1024);
                        if used_mb >= th_mb {
                            let pids: Vec<(u32, String)> = app
                                .processes
                                .iter()
                                .map(|p| (p.pid, p.name.clone()))
                                .collect();
                            (
                                true,
                                format!(
                                    "{} 私有工作集达到 {} MB（阈值 {} MB）",
                                    app.display_name, used_mb, th_mb
                                ),
                                pids,
                            )
                        } else {
                            (false, String::new(), Vec::new())
                        }
                    } else {
                        (false, String::new(), Vec::new())
                    }
                }
                _ => (false, String::new(), Vec::new()),
            };

            if !breached {
                self.breach_since.remove(&rule.id);
                continue;
            }

            let start = *self.breach_since.entry(rule.id.clone()).or_insert(now_sec);
            let sustain = rule.sustain_seconds.max(5) as i64;
            if now_sec - start >= sustain {
                self.breach_since.remove(&rule.id);
                self.last_fired_at.insert(rule.id.clone(), now_sec);
                fired.push(TriggeredRule {
                    rule: rule.clone(),
                    observed_summary: summary,
                    target_pids: pids,
                });
            }
        }

        fired
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::memory::{
        AppMemoryGroup, ProcessMemoryItem, SystemCpuSnapshot, SystemMemorySnapshot,
    };

    fn dummy_snapshot(pct: f32, chrome_mb: u64) -> MemorySnapshotPayload {
        let bytes = chrome_mb * 1024 * 1024;
        MemorySnapshotPayload {
            system: SystemMemorySnapshot {
                timestamp_ms: 0,
                total_physical: 32 * 1024 * 1024 * 1024,
                used_physical: 0,
                available_physical: 0,
                commit_total: 0,
                commit_limit: 0,
                kernel_paged: 0,
                kernel_nonpaged: 0,
                usage_percent: pct,
            },
            cpu: SystemCpuSnapshot {
                timestamp_ms: 0,
                usage_percent: 12.0,
                cpu_name: "Test CPU".into(),
                physical_cores: 8,
                logical_processors: 16,
            },
            apps: vec![AppMemoryGroup {
                group_key: "chrome.exe".into(),
                display_name: "Google Chrome".into(),
                exe_name: "chrome.exe".into(),
                exe_path: None,
                process_count: 1,
                private_working_set: bytes,
                working_set: bytes,
                commit_bytes: bytes,
                cpu_percent: 4.0,
                trend_delta_5m: 0,
                priority: "正常".into(),
                is_eco_mode: false,
                is_protected: false,
                processes: vec![ProcessMemoryItem {
                    pid: 5000,
                    parent_pid: 1,
                    name: "chrome.exe".into(),
                    exe_path: None,
                    private_working_set: bytes,
                    working_set: bytes,
                    commit_bytes: bytes,
                    cpu_percent: 4.0,
                    priority: "正常".into(),
                    is_eco_mode: false,
                    is_protected: false,
                    creation_time: 1,
                    cpu_time_100ns: 0,
                }],
            }],
            self_memory_bytes: 0,
        }
    }

    #[test]
    fn enforces_sustain_and_cooldown() {
        let mut eval = RuleEvaluator::default();
        let rules = vec![MemoryRuleRecord {
            id: "r1".into(),
            name: "Chrome Trim".into(),
            enabled: true,
            target_type: "process".into(),
            target_process: Some("chrome.exe".into()),
            threshold_mb: Some(4096),
            threshold_percent: None,
            sustain_seconds: 20,
            action: "notify_and_trim".into(),
            cooldown_seconds: 300,
            last_triggered_at: None,
            last_result: None,
        }];

        let high = dummy_snapshot(70.0, 5000);
        // t=100: starts breaching, not sustained yet
        assert!(eval.evaluate(&rules, &high, 100).is_empty());
        // t=115: 15s < 20s, still not fired
        assert!(eval.evaluate(&rules, &high, 115).is_empty());
        // t=120: 20s >= 20s -> FIRES!
        let f1 = eval.evaluate(&rules, &high, 120);
        assert_eq!(f1.len(), 1);
        // t=200: inside 300s cooldown -> blocked
        assert!(eval.evaluate(&rules, &high, 200).is_empty());
        // t=425: cooldown elapsed, starts new sustain window
        assert!(eval.evaluate(&rules, &high, 425).is_empty());
        assert_eq!(eval.evaluate(&rules, &high, 445).len(), 1);
    }
}
