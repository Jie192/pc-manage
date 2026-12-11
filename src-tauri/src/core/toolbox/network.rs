use crate::core::toolbox::system32_exe;
use crate::error::{AppError, AppResult};
use chrono::Utc;
use serde::Serialize;
use std::net::{Ipv4Addr, Ipv6Addr};
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ipv4Entry {
    pub address: String,
    pub prefix_length: u8,
    pub subnet_mask: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAdapterInfo {
    pub name: String,
    pub description: String,
    pub adapter_type: String, // "wifi" | "ethernet" | "virtual" | "tunnel" | "other"
    pub is_up: bool,
    pub is_virtual: bool,
    pub ipv4_addresses: Vec<Ipv4Entry>,
    pub ipv6_addresses: Vec<String>,
    pub gateways: Vec<String>,
    pub dns_servers: Vec<String>,
    pub mac_address: String,
    pub dhcp_enabled: bool,
    pub link_speed_mbps: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemProxyInfo {
    pub enabled: bool,
    pub server: String,
    pub override_list: String,
    pub auto_config_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkOverview {
    pub primary_ipv4: Option<String>,
    pub primary_adapter_name: Option<String>,
    pub adapters: Vec<NetworkAdapterInfo>,
    pub proxy: SystemProxyInfo,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicIpInfo {
    pub ip: String,
    pub location: String,
    pub isp: String,
    pub source: String,
    pub fetched_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlushDnsResult {
    pub success: bool,
    pub message: String,
}

/// Convert an IPv4 CIDR prefix length (0..=32) to dotted-decimal subnet mask.
pub fn prefix_to_subnet_mask(prefix: u8) -> String {
    let clamped = prefix.min(32);
    let mask: u32 = if clamped == 0 {
        0
    } else {
        !0u32 << (32 - clamped)
    };
    Ipv4Addr::from(mask).to_string()
}

/// Classify adapter kind and whether it is a virtual/VPN/container interface.
pub fn classify_adapter(if_type: u32, name: &str, description: &str) -> (&'static str, bool) {
    const IF_TYPE_ETHERNET_CSMACD: u32 = 6;
    const IF_TYPE_PPP: u32 = 23;
    const IF_TYPE_IEEE80211: u32 = 71;
    const IF_TYPE_TUNNEL: u32 = 131;

    let combined = format!("{} {}", name, description).to_ascii_lowercase();
    let virtual_keywords = [
        "virtual",
        "hyper-v",
        "vethernet",
        "wsl",
        "docker",
        "vmware",
        "vbox",
        "virtualbox",
        "tap-windows",
        "wintun",
        "wireguard",
        "tailscale",
        "zerotier",
        "clash",
        "mihomo",
        "sing-box",
        "v2ray",
        "openvpn",
        "npcap",
        "loopback",
        "teredo",
        "isatap",
        "6to4",
        "bluetooth",
        "wan miniport",
        "kernel debug",
    ];
    let looks_virtual = virtual_keywords.iter().any(|kw| combined.contains(kw));

    if if_type == IF_TYPE_TUNNEL || if_type == IF_TYPE_PPP {
        return ("tunnel", true);
    }
    if looks_virtual {
        return ("virtual", true);
    }
    if if_type == IF_TYPE_IEEE80211 {
        return ("wifi", false);
    }
    if if_type == IF_TYPE_ETHERNET_CSMACD {
        return ("ethernet", false);
    }
    ("other", false)
}

#[cfg(windows)]
fn read_system_proxy() -> SystemProxyInfo {
    use crate::core::toolbox::reg;
    use windows::Win32::System::Registry::HKEY_CURRENT_USER;

    const SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    let enabled = reg::read_dword(HKEY_CURRENT_USER, SUBKEY, "ProxyEnable").unwrap_or(0) != 0;
    let server = reg::read_string(HKEY_CURRENT_USER, SUBKEY, "ProxyServer")
        .unwrap_or_default()
        .trim()
        .to_string();
    let override_list = reg::read_string(HKEY_CURRENT_USER, SUBKEY, "ProxyOverride")
        .unwrap_or_default()
        .trim()
        .to_string();
    let auto_config_url = reg::read_string(HKEY_CURRENT_USER, SUBKEY, "AutoConfigURL")
        .unwrap_or_default()
        .trim()
        .to_string();

    SystemProxyInfo {
        enabled,
        server,
        override_list,
        auto_config_url,
    }
}

#[cfg(not(windows))]
fn read_system_proxy() -> SystemProxyInfo {
    SystemProxyInfo {
        enabled: false,
        server: String::new(),
        override_list: String::new(),
        auto_config_url: String::new(),
    }
}

#[cfg(windows)]
fn extract_sockaddr(sa: *const windows::Win32::Networking::WinSock::SOCKADDR) -> Option<(bool, String)> {
    use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6, SOCKADDR_IN, SOCKADDR_IN6};

    if sa.is_null() {
        return None;
    }
    unsafe {
        let family = (*sa).sa_family;
        if family == AF_INET {
            let sin = sa as *const SOCKADDR_IN;
            let bytes = (*sin).sin_addr.S_un.S_addr.to_ne_bytes();
            let ip = Ipv4Addr::from(bytes);
            if ip.is_unspecified() {
                return None;
            }
            return Some((true, ip.to_string()));
        }
        if family == AF_INET6 {
            let sin6 = sa as *const SOCKADDR_IN6;
            let bytes = (*sin6).sin6_addr.u.Byte;
            let ip = Ipv6Addr::from(bytes);
            if ip.is_unspecified() {
                return None;
            }
            return Some((false, ip.to_string()));
        }
    }
    None
}

#[cfg(windows)]
unsafe fn pwstr_to_string(ptr: windows::core::PWSTR) -> String {
    if ptr.is_null() {
        return String::new();
    }
    ptr.to_string().unwrap_or_default()
}

#[cfg(windows)]
pub fn get_network_overview() -> AppResult<NetworkOverview> {
    use windows::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, ERROR_SUCCESS};
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_INCLUDE_PREFIX,
        IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Networking::WinSock::AF_UNSPEC;

    const IF_TYPE_SOFTWARE_LOOPBACK: u32 = 24;
    const IP_ADAPTER_DHCP_ENABLED: u32 = 0x0004;

    let flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_INCLUDE_PREFIX;
    let mut buf_size = 32 * 1024u32;
    let mut buf = vec![0u8; buf_size as usize];

    for _ in 0..3 {
        let ret = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC.0 as u32,
                flags,
                None,
                Some(buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut buf_size,
            )
        };
        if ret == ERROR_BUFFER_OVERFLOW.0 {
            buf.resize(buf_size as usize + 4096, 0);
            continue;
        }
        if ret != ERROR_SUCCESS.0 {
            return Err(AppError::System(format!(
                "GetAdaptersAddresses 调用失败，错误码: {}",
                ret
            )));
        }
        break;
    }

    let mut adapters = Vec::new();
    let mut ptr = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;

    while !ptr.is_null() {
        let a = unsafe { &*ptr };
        ptr = a.Next;

        if a.IfType == IF_TYPE_SOFTWARE_LOOPBACK {
            continue;
        }

        let name = unsafe { pwstr_to_string(a.FriendlyName) };
        let description = unsafe { pwstr_to_string(a.Description) };
        let is_up = a.OperStatus == IfOperStatusUp;
        let (adapter_type, is_virtual) = classify_adapter(a.IfType, &name, &description);

        // MAC address
        let mac_len = (a.PhysicalAddressLength as usize).min(a.PhysicalAddress.len());
        let mac_address = if mac_len > 0 {
            a.PhysicalAddress[..mac_len]
                .iter()
                .map(|b| format!("{:02X}", b))
                .collect::<Vec<_>>()
                .join("-")
        } else {
            String::new()
        };

        // Unicast IPv4 / IPv6
        let mut ipv4_addresses = Vec::new();
        let mut ipv6_addresses = Vec::new();
        let mut u_ptr = a.FirstUnicastAddress;
        while !u_ptr.is_null() {
            let u = unsafe { &*u_ptr };
            u_ptr = u.Next;
            if let Some((is_v4, ip_str)) = extract_sockaddr(u.Address.lpSockaddr) {
                if is_v4 {
                    ipv4_addresses.push(Ipv4Entry {
                        address: ip_str,
                        prefix_length: u.OnLinkPrefixLength,
                        subnet_mask: prefix_to_subnet_mask(u.OnLinkPrefixLength),
                    });
                } else if !ipv6_addresses.contains(&ip_str) {
                    ipv6_addresses.push(ip_str);
                }
            }
        }
        // Put non-link-local IPv6 before fe80::
        ipv6_addresses.sort_by_key(|ip| if ip.starts_with("fe80:") { 1 } else { 0 });

        // Gateways
        let mut gateways = Vec::new();
        let mut g_ptr = a.FirstGatewayAddress;
        while !g_ptr.is_null() {
            let g = unsafe { &*g_ptr };
            g_ptr = g.Next;
            if let Some((_is_v4, ip_str)) = extract_sockaddr(g.Address.lpSockaddr) {
                if !gateways.contains(&ip_str) {
                    gateways.push(ip_str);
                }
            }
        }

        // DNS servers (filter out Windows IPv6 site-local fec0:0:0:ffff::* dummy entries)
        let mut dns_servers = Vec::new();
        let mut d_ptr = a.FirstDnsServerAddress;
        while !d_ptr.is_null() {
            let d = unsafe { &*d_ptr };
            d_ptr = d.Next;
            if let Some((_is_v4, ip_str)) = extract_sockaddr(d.Address.lpSockaddr) {
                if ip_str.starts_with("fec0:0:0:ffff:") {
                    continue;
                }
                if !dns_servers.contains(&ip_str) {
                    dns_servers.push(ip_str);
                }
            }
        }

        let dhcp_enabled = unsafe { (a.Anonymous2.Flags & IP_ADAPTER_DHCP_ENABLED) != 0 };
        let link_speed_mbps = if is_up && a.TransmitLinkSpeed > 0 && a.TransmitLinkSpeed != u64::MAX
        {
            Some(a.TransmitLinkSpeed / 1_000_000)
        } else {
            None
        };

        adapters.push(NetworkAdapterInfo {
            name,
            description,
            adapter_type: adapter_type.to_string(),
            is_up,
            is_virtual,
            ipv4_addresses,
            ipv6_addresses,
            gateways,
            dns_servers,
            mac_address,
            dhcp_enabled,
            link_speed_mbps,
        });
    }

    // Sort: active physical with gateway > active physical > active virtual > disconnected
    adapters.sort_by_key(|a| {
        let has_gw = !a.gateways.is_empty();
        let has_v4 = !a.ipv4_addresses.is_empty();
        match (a.is_up, a.is_virtual, has_gw, has_v4) {
            (true, false, true, true) => 0,
            (true, false, _, true) => 1,
            (true, false, _, false) => 2,
            (true, true, true, true) => 3,
            (true, true, _, true) => 4,
            (true, true, _, false) => 5,
            (false, false, _, _) => 6,
            (false, true, _, _) => 7,
        }
    });

    // Pick primary IPv4 (prefer active physical adapter with gateway, then any active IPv4)
    let primary_adapter = adapters
        .iter()
        .find(|a| a.is_up && !a.is_virtual && !a.gateways.is_empty() && !a.ipv4_addresses.is_empty())
        .or_else(|| adapters.iter().find(|a| a.is_up && !a.ipv4_addresses.is_empty()));

    let primary_ipv4 = primary_adapter
        .and_then(|a| a.ipv4_addresses.first())
        .map(|e| e.address.clone());
    let primary_adapter_name = primary_adapter.map(|a| a.name.clone());

    Ok(NetworkOverview {
        primary_ipv4,
        primary_adapter_name,
        adapters,
        proxy: read_system_proxy(),
    })
}

#[cfg(not(windows))]
pub fn get_network_overview() -> AppResult<NetworkOverview> {
    Ok(NetworkOverview {
        primary_ipv4: None,
        primary_adapter_name: None,
        adapters: Vec::new(),
        proxy: read_system_proxy(),
    })
}

/// Flush Windows DNS resolver cache silently (no flashing console window).
pub fn flush_dns_cache() -> AppResult<FlushDnsResult> {
    #[cfg(windows)]
    {
        use crate::core::toolbox::CREATE_NO_WINDOW;
        use std::os::windows::process::CommandExt;

        let output = Command::new(system32_exe("ipconfig.exe"))
            .arg("/flushdns")
            .creation_flags(CREATE_NO_WINDOW)
            .output()?;

        if output.status.success() {
            Ok(FlushDnsResult {
                success: true,
                message: "已成功刷新 Windows DNS 解析缓存".to_string(),
            })
        } else {
            Err(AppError::System(format!(
                "刷新 DNS 缓存失败（退出码 {:?}）",
                output.status.code()
            )))
        }
    }
    #[cfg(not(windows))]
    {
        Err(AppError::System("仅 Windows 支持刷新 DNS 缓存".into()))
    }
}

/// Parse JSON payload returned by supported public-IP providers.
pub fn parse_public_ip_json(source: &str, body: &str) -> Option<PublicIpInfo> {
    let val: serde_json::Value = serde_json::from_str(body).ok()?;
    let fetched_at = Utc::now().to_rfc3339();

    if source == "ipinfo.io" {
        let ip = val.get("ip")?.as_str()?.trim().to_string();
        if ip.is_empty() {
            return None;
        }
        let parts: Vec<&str> = ["country", "region", "city"]
            .iter()
            .filter_map(|k| val.get(*k).and_then(|v| v.as_str()).map(str::trim))
            .filter(|s| !s.is_empty())
            .collect();
        let location = parts.join(" · ");
        let isp = val
            .get("org")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        return Some(PublicIpInfo {
            ip,
            location,
            isp,
            source: source.to_string(),
            fetched_at,
        });
    }

    if source == "myip.ipip.net" {
        let data = val.get("data")?;
        let ip = data.get("ip")?.as_str()?.trim().to_string();
        if ip.is_empty() {
            return None;
        }
        let loc_arr = data
            .get("location")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let loc_strs: Vec<String> = loc_arr
            .iter()
            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
            .filter(|s| !s.is_empty())
            .collect();
        let (location, isp) = if loc_strs.len() >= 4 {
            (
                loc_strs[..loc_strs.len() - 1].join(" · "),
                loc_strs.last().cloned().unwrap_or_default(),
            )
        } else {
            (loc_strs.join(" · "), String::new())
        };
        return Some(PublicIpInfo {
            ip,
            location,
            isp,
            source: source.to_string(),
            fetched_at,
        });
    }

    if source == "api.ipify.org" {
        let ip = val.get("ip")?.as_str()?.trim().to_string();
        if ip.is_empty() {
            return None;
        }
        return Some(PublicIpInfo {
            ip,
            location: String::new(),
            isp: String::new(),
            source: source.to_string(),
            fetched_at,
        });
    }

    None
}

#[cfg(windows)]
fn winhttp_get_https(host: &str, path: &str, timeout_ms: i32) -> AppResult<String> {
    use crate::core::toolbox::reg::to_wide_null;
    use std::ffi::c_void;
    use windows::core::PCWSTR;
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryDataAvailable, WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest,
        WinHttpSetTimeouts, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_FLAG_SECURE,
    };

    struct WinHttpGuard(*mut c_void);
    impl Drop for WinHttpGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    let ua = to_wide_null("PC-Manage/0.1");
    let h_session = unsafe {
        WinHttpOpen(
            PCWSTR(ua.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        )
    };
    if h_session.is_null() {
        return Err(AppError::System("WinHTTP 初始化失败".into()));
    }
    let _g_session = WinHttpGuard(h_session);

    unsafe {
        let _ = WinHttpSetTimeouts(h_session, timeout_ms, timeout_ms, timeout_ms, timeout_ms);
    }

    let w_host = to_wide_null(host);
    let h_connect = unsafe { WinHttpConnect(h_session, PCWSTR(w_host.as_ptr()), 443, 0) };
    if h_connect.is_null() {
        return Err(AppError::System(format!("无法连接 {}", host)));
    }
    let _g_connect = WinHttpGuard(h_connect);

    let w_verb = to_wide_null("GET");
    let w_path = to_wide_null(path);
    let h_request = unsafe {
        WinHttpOpenRequest(
            h_connect,
            PCWSTR(w_verb.as_ptr()),
            PCWSTR(w_path.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        )
    };
    if h_request.is_null() {
        return Err(AppError::System(format!("创建请求失败 {}", host)));
    }
    let _g_request = WinHttpGuard(h_request);

    unsafe {
        WinHttpSendRequest(h_request, None, None, 0, 0, 0)
            .map_err(|e| AppError::System(format!("请求 {} 失败: {}", host, e)))?;
        WinHttpReceiveResponse(h_request, std::ptr::null_mut())
            .map_err(|e| AppError::System(format!("等待 {} 响应超时: {}", host, e)))?;
    }

    let mut body = Vec::with_capacity(1024);
    const MAX_BODY: usize = 64 * 1024;
    loop {
        let mut avail = 0u32;
        unsafe {
            WinHttpQueryDataAvailable(h_request, &mut avail)
                .map_err(|e| AppError::System(format!("读取响应失败: {}", e)))?;
        }
        if avail == 0 {
            break;
        }
        let to_read = (avail as usize).min(MAX_BODY.saturating_sub(body.len()));
        if to_read == 0 {
            break;
        }
        let mut chunk = vec![0u8; to_read];
        let mut read_len = 0u32;
        unsafe {
            WinHttpReadData(
                h_request,
                chunk.as_mut_ptr() as *mut c_void,
                to_read as u32,
                &mut read_len,
            )
            .map_err(|e| AppError::System(format!("读取响应内容失败: {}", e)))?;
        }
        if read_len == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..read_len as usize]);
    }

    Ok(String::from_utf8_lossy(&body).to_string())
}

/// On-demand public IP lookup via native Windows WinHTTP (never called automatically).
pub fn fetch_public_ip() -> AppResult<PublicIpInfo> {
    #[cfg(windows)]
    {
        let providers = [
            ("myip.ipip.net", "myip.ipip.net", "/json"),
            ("ipinfo.io", "ipinfo.io", "/json"),
            ("api.ipify.org", "api.ipify.org", "/?format=json"),
        ];

        let mut last_err = String::new();
        for (source, host, path) in providers {
            match winhttp_get_https(host, path, 4000) {
                Ok(body) => {
                    if let Some(info) = parse_public_ip_json(source, &body) {
                        return Ok(info);
                    }
                    last_err = format!("{} 返回格式异常", source);
                }
                Err(e) => {
                    last_err = e.to_string();
                }
            }
        }
        Err(AppError::System(format!(
            "公网 IP 查询失败，请检查网络连接或代理设置（{}）",
            last_err
        )))
    }
    #[cfg(not(windows))]
    {
        Err(AppError::System("仅 Windows 支持公网 IP 查询".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_prefix_to_subnet_mask() {
        assert_eq!(prefix_to_subnet_mask(0), "0.0.0.0");
        assert_eq!(prefix_to_subnet_mask(8), "255.0.0.0");
        assert_eq!(prefix_to_subnet_mask(16), "255.255.0.0");
        assert_eq!(prefix_to_subnet_mask(24), "255.255.255.0");
        assert_eq!(prefix_to_subnet_mask(32), "255.255.255.255");
    }

    #[test]
    fn test_classify_adapter() {
        assert_eq!(
            classify_adapter(71, "WLAN", "Intel(R) Wi-Fi 6E AX211"),
            ("wifi", false)
        );
        assert_eq!(
            classify_adapter(6, "以太网", "Realtek PCIe GbE Family Controller"),
            ("ethernet", false)
        );
        assert_eq!(
            classify_adapter(6, "vEthernet (WSL)", "Hyper-V Virtual Ethernet Adapter"),
            ("virtual", true)
        );
        assert_eq!(
            classify_adapter(131, "Clash", "Wintun Userspace Tunnel"),
            ("tunnel", true)
        );
    }

    #[test]
    fn test_parse_public_ip_json_providers() {
        let ipinfo = r#"{"ip":"203.0.113.42","city":"Shanghai","region":"Shanghai","country":"CN","org":"AS4134 ChinaNet"}"#;
        let p1 = parse_public_ip_json("ipinfo.io", ipinfo).unwrap();
        assert_eq!(p1.ip, "203.0.113.42");
        assert_eq!(p1.location, "CN · Shanghai · Shanghai");
        assert_eq!(p1.isp, "AS4134 ChinaNet");

        let ipip = r#"{"ret":"ok","data":{"ip":"198.51.100.8","location":["中国","广东","深圳","","电信"]}}"#;
        let p2 = parse_public_ip_json("myip.ipip.net", ipip).unwrap();
        assert_eq!(p2.ip, "198.51.100.8");
        assert_eq!(p2.location, "中国 · 广东 · 深圳");
        assert_eq!(p2.isp, "电信");

        let ipify = r#"{"ip":"192.0.2.9"}"#;
        let p3 = parse_public_ip_json("api.ipify.org", ipify).unwrap();
        assert_eq!(p3.ip, "192.0.2.9");
        assert_eq!(p3.source, "api.ipify.org");
    }
}
