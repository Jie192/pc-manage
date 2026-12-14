use crate::core::toolbox::network::{classify_adapter, read_system_proxy, SystemProxyInfo};
use chrono::Utc;
use serde::Serialize;
use std::collections::VecDeque;
use std::time::Instant;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTelemetrySnapshot {
    pub timestamp_ms: i64,
    pub rx_bytes_per_sec: u64,
    pub tx_bytes_per_sec: u64,
    pub connected: bool,
    pub primary_adapter_name: Option<String>,
    pub primary_adapter_type: String, // "wifi" | "ethernet" | "tunnel" | "virtual" | "other" | "none"
    pub link_speed_mbps: Option<u64>,
    pub proxy: SystemProxyInfo,
}

#[derive(Debug, Clone)]
struct RawInterfaceSample {
    name: String,
    adapter_type: &'static str,
    is_virtual: bool,
    link_speed_mbps: Option<u64>,
    in_octets: u64,
    out_octets: u64,
}

/// Pure helper: compute bytes/sec safely without overflow or divide-by-zero.
pub fn compute_rate_bps(prev_bytes: u64, curr_bytes: u64, elapsed_secs: f64) -> u64 {
    if curr_bytes <= prev_bytes || !elapsed_secs.is_finite() || elapsed_secs <= 0.05 {
        return 0;
    }
    let delta = curr_bytes - prev_bytes;
    (delta as f64 / elapsed_secs).round() as u64
}

fn aggregate_active_interfaces(
    interfaces: &[RawInterfaceSample],
) -> (u64, u64, bool, Option<String>, String, Option<u64>) {
    if interfaces.is_empty() {
        return (0, 0, false, None, "none".to_string(), None);
    }

    // Prefer physical non-virtual adapters to prevent double-counting with VPN/TUN/vEthernet overlays.
    let physical: Vec<&RawInterfaceSample> =
        interfaces.iter().filter(|i| !i.is_virtual).collect();
    let active_set: Vec<&RawInterfaceSample> = if !physical.is_empty() {
        physical
    } else {
        interfaces.iter().collect()
    };

    let total_in: u64 = active_set
        .iter()
        .fold(0u64, |acc, i| acc.saturating_add(i.in_octets));
    let total_out: u64 = active_set
        .iter()
        .fold(0u64, |acc, i| acc.saturating_add(i.out_octets));

    // Pick primary interface: prefer wifi/ethernet with highest total traffic, then highest link speed.
    let primary = active_set.iter().copied().max_by_key(|i| {
        let kind_rank = match i.adapter_type {
            "ethernet" | "wifi" => 2u8,
            _ => 1u8,
        };
        let traffic = i.in_octets.saturating_add(i.out_octets);
        (kind_rank, traffic, i.link_speed_mbps.unwrap_or(0))
    });

    if let Some(p) = primary {
        (
            total_in,
            total_out,
            true,
            Some(p.name.clone()),
            p.adapter_type.to_string(),
            p.link_speed_mbps,
        )
    } else {
        (total_in, total_out, false, None, "none".to_string(), None)
    }
}

#[cfg(windows)]
fn wide_buf_to_string(buf: &[u16]) -> String {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    OsString::from_wide(&buf[..end])
        .to_string_lossy()
        .trim()
        .to_string()
}

#[cfg(windows)]
fn collect_active_interfaces() -> Vec<RawInterfaceSample> {
    use windows::Win32::Foundation::NO_ERROR;
    use windows::Win32::NetworkManagement::IpHelper::{
        FreeMibTable, GetIfTable2, MIB_IF_TABLE2,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;

    const IF_TYPE_SOFTWARE_LOOPBACK: u32 = 24;

    let mut table_ptr: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    let err = unsafe { GetIfTable2(&mut table_ptr) };
    if err != NO_ERROR || table_ptr.is_null() {
        return Vec::new();
    }

    let mut out = Vec::new();
    unsafe {
        let count = (*table_ptr).NumEntries as usize;
        let rows_ptr = (*table_ptr).Table.as_ptr();
        let rows = std::slice::from_raw_parts(rows_ptr, count);

        for row in rows {
            if row.OperStatus != IfOperStatusUp {
                continue;
            }
            if row.Type == IF_TYPE_SOFTWARE_LOOPBACK {
                continue;
            }
            // Skip NDIS FilterInterface (bit 2, 0x04) to prevent double-counting underlying NIC traffic
            let flags = row.InterfaceAndOperStatusFlags._bitfield;
            let is_filter = (flags & 0x04) != 0;
            if is_filter {
                continue;
            }

            let alias = wide_buf_to_string(&row.Alias);
            let desc = wide_buf_to_string(&row.Description);
            let (adapter_type, is_virtual) = classify_adapter(row.Type, &alias, &desc);
            let speed_bps = row.ReceiveLinkSpeed.max(row.TransmitLinkSpeed);
            let link_speed_mbps = if speed_bps > 0 && speed_bps != u64::MAX {
                Some(speed_bps / 1_000_000)
            } else {
                None
            };

            out.push(RawInterfaceSample {
                name: if alias.is_empty() { desc } else { alias },
                adapter_type,
                is_virtual,
                link_speed_mbps,
                in_octets: row.InOctets,
                out_octets: row.OutOctets,
            });
        }

        FreeMibTable(table_ptr as *const _);
    }

    out
}

#[cfg(not(windows))]
fn collect_active_interfaces() -> Vec<RawInterfaceSample> {
    Vec::new()
}

pub struct NetworkSpeedTracker {
    prev_totals: Option<(u64, u64, Instant)>,
    history: VecDeque<NetworkTelemetrySnapshot>,
}

impl Default for NetworkSpeedTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl NetworkSpeedTracker {
    pub fn new() -> Self {
        Self {
            prev_totals: None,
            history: VecDeque::with_capacity(60),
        }
    }

    pub fn get_history(&self) -> Vec<NetworkTelemetrySnapshot> {
        self.history.iter().cloned().collect()
    }

    pub fn sample_now(&mut self) -> NetworkTelemetrySnapshot {
        let now_ms = Utc::now().timestamp_millis();
        let now_inst = Instant::now();
        let interfaces = collect_active_interfaces();
        let (total_in, total_out, connected, primary_name, primary_type, link_speed_mbps) =
            aggregate_active_interfaces(&interfaces);

        let (rx_bps, tx_bps) = if let Some((prev_in, prev_out, prev_inst)) = self.prev_totals {
            let elapsed = now_inst.duration_since(prev_inst).as_secs_f64();
            (
                compute_rate_bps(prev_in, total_in, elapsed),
                compute_rate_bps(prev_out, total_out, elapsed),
            )
        } else {
            (0, 0)
        };
        self.prev_totals = Some((total_in, total_out, now_inst));

        let snap = NetworkTelemetrySnapshot {
            timestamp_ms: now_ms,
            rx_bytes_per_sec: rx_bps,
            tx_bytes_per_sec: tx_bps,
            connected,
            primary_adapter_name: primary_name,
            primary_adapter_type: primary_type,
            link_speed_mbps,
            proxy: read_system_proxy(),
        };

        if self.history.len() >= 60 {
            self.history.pop_front();
        }
        self.history.push_back(snap.clone());
        snap
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_network_rate_safely() {
        assert_eq!(compute_rate_bps(1000, 3000, 1.0), 2000);
        assert_eq!(compute_rate_bps(1000, 2500, 0.5), 3000);
        // Counter reset / wrap returns 0
        assert_eq!(compute_rate_bps(5000, 1000, 1.0), 0);
        // Tiny interval guard
        assert_eq!(compute_rate_bps(0, 1000, 0.01), 0);
    }

    #[test]
    fn excludes_virtual_overlay_when_physical_adapter_is_active() {
        let samples = vec![
            RawInterfaceSample {
                name: "WLAN".into(),
                adapter_type: "wifi",
                is_virtual: false,
                link_speed_mbps: Some(1200),
                in_octets: 10_000,
                out_octets: 2_000,
            },
            RawInterfaceSample {
                name: "Clash".into(),
                adapter_type: "tunnel",
                is_virtual: true,
                link_speed_mbps: Some(10_000),
                in_octets: 9_800,
                out_octets: 1_900,
            },
        ];

        let (rx, tx, connected, primary_name, primary_type, speed) =
            aggregate_active_interfaces(&samples);
        assert!(connected);
        assert_eq!(rx, 10_000);
        assert_eq!(tx, 2_000);
        assert_eq!(primary_name.as_deref(), Some("WLAN"));
        assert_eq!(primary_type, "wifi");
        assert_eq!(speed, Some(1200));
    }
}
