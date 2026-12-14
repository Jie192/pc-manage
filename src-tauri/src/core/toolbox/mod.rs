pub mod env_vars;
pub mod hosts;
pub mod network;
pub mod sysinfo;

use std::path::PathBuf;

/// Resolve `%SystemRoot%\System32\<exe_name>` safely without trusting PATH.
pub fn system32_exe(exe_name: &str) -> PathBuf {
    let win = std::env::var("SystemRoot")
        .or_else(|_| std::env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\Windows".to_string());
    PathBuf::from(win).join("System32").join(exe_name)
}

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Safe Windows Registry helpers used across network proxy, env vars, and sysinfo.
#[cfg(windows)]
pub mod reg {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Foundation::{ERROR_MORE_DATA, ERROR_NO_MORE_ITEMS, ERROR_SUCCESS};
    use windows::Win32::System::Registry::{
        RegCloseKey, RegEnumValueW, RegOpenKeyExW, RegQueryValueExW, HKEY, KEY_READ, REG_DWORD,
        REG_EXPAND_SZ, REG_SZ, REG_VALUE_TYPE,
    };

    pub struct RegKeyGuard(pub HKEY);

    impl Drop for RegKeyGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = RegCloseKey(self.0);
                }
            }
        }
    }

    pub fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn open_key_read(root: HKEY, subkey: &str) -> Option<RegKeyGuard> {
        let wide = to_wide_null(subkey);
        let mut out = HKEY::default();
        let err = unsafe { RegOpenKeyExW(root, PCWSTR(wide.as_ptr()), 0, KEY_READ, &mut out) };
        if err == ERROR_SUCCESS {
            Some(RegKeyGuard(out))
        } else {
            None
        }
    }

    fn decode_utf16_bytes(bytes: &[u8]) -> String {
        let mut u16s = Vec::with_capacity(bytes.len() / 2);
        for chunk in bytes.chunks_exact(2) {
            u16s.push(u16::from_le_bytes([chunk[0], chunk[1]]));
        }
        let end = u16s.iter().position(|&c| c == 0).unwrap_or(u16s.len());
        OsString::from_wide(&u16s[..end])
            .to_string_lossy()
            .to_string()
    }

    pub fn read_string(root: HKEY, subkey: &str, value_name: &str) -> Option<String> {
        let key = open_key_read(root, subkey)?;
        read_string_from_key(key.0, value_name)
    }

    pub fn read_string_from_key(hkey: HKEY, value_name: &str) -> Option<String> {
        let wide_name = to_wide_null(value_name);
        let mut val_type = REG_VALUE_TYPE::default();
        let mut size = 0u32;
        let err = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wide_name.as_ptr()),
                None,
                Some(&mut val_type),
                None,
                Some(&mut size),
            )
        };
        if err != ERROR_SUCCESS || size == 0 {
            return None;
        }
        if val_type != REG_SZ && val_type != REG_EXPAND_SZ {
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        let err2 = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wide_name.as_ptr()),
                None,
                Some(&mut val_type),
                Some(buf.as_mut_ptr()),
                Some(&mut size),
            )
        };
        if err2 != ERROR_SUCCESS {
            return None;
        }
        Some(decode_utf16_bytes(&buf[..size as usize]))
    }

    pub fn read_dword(root: HKEY, subkey: &str, value_name: &str) -> Option<u32> {
        let key = open_key_read(root, subkey)?;
        let wide_name = to_wide_null(value_name);
        let mut val_type = REG_VALUE_TYPE::default();
        let mut data = 0u32;
        let mut size = std::mem::size_of::<u32>() as u32;
        let err = unsafe {
            RegQueryValueExW(
                key.0,
                PCWSTR(wide_name.as_ptr()),
                None,
                Some(&mut val_type),
                Some(&mut data as *mut u32 as *mut u8),
                Some(&mut size),
            )
        };
        if err == ERROR_SUCCESS && val_type == REG_DWORD {
            Some(data)
        } else {
            None
        }
    }

    /// Enumerate all `REG_SZ` and `REG_EXPAND_SZ` values under a key: `(name, raw_value, is_expandable)`.
    pub fn enum_string_values(root: HKEY, subkey: &str) -> Vec<(String, String, bool)> {
        let Some(key) = open_key_read(root, subkey) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        let mut index = 0u32;
        loop {
            let mut name_buf = vec![0u16; 256];
            let mut name_len = name_buf.len() as u32;
            let mut val_type_raw = 0u32;
            let mut data_len = 0u32;

            // First probe size
            let err = unsafe {
                RegEnumValueW(
                    key.0,
                    index,
                    PWSTR(name_buf.as_mut_ptr()),
                    &mut name_len,
                    None,
                    Some(&mut val_type_raw),
                    None,
                    Some(&mut data_len),
                )
            };

            if err == ERROR_NO_MORE_ITEMS {
                break;
            }
            if err != ERROR_SUCCESS && err != ERROR_MORE_DATA {
                index += 1;
                continue;
            }

            let val_type = REG_VALUE_TYPE(val_type_raw);
            if val_type != REG_SZ && val_type != REG_EXPAND_SZ {
                index += 1;
                continue;
            }

            // Re-read with exact buffer sizes
            let mut name_buf2 = vec![0u16; (name_len as usize + 2).max(256)];
            let mut name_len2 = name_buf2.len() as u32;
            let mut data_buf = vec![0u8; (data_len as usize).max(2)];
            let mut data_len2 = data_buf.len() as u32;

            let err2 = unsafe {
                RegEnumValueW(
                    key.0,
                    index,
                    PWSTR(name_buf2.as_mut_ptr()),
                    &mut name_len2,
                    None,
                    Some(&mut val_type_raw),
                    Some(data_buf.as_mut_ptr()),
                    Some(&mut data_len2),
                )
            };
            let val_type = REG_VALUE_TYPE(val_type_raw);
            index += 1;

            if err2 == ERROR_SUCCESS {
                let name = OsString::from_wide(&name_buf2[..name_len2 as usize])
                    .to_string_lossy()
                    .to_string();
                let value = decode_utf16_bytes(&data_buf[..data_len2 as usize]);
                if !name.is_empty() {
                    out.push((name, value, val_type == REG_EXPAND_SZ));
                }
            }
        }
        out
    }

    pub fn expand_env_strings(raw: &str) -> String {
        use windows::Win32::System::Environment::ExpandEnvironmentStringsW;
        let wide = to_wide_null(raw);
        let needed = unsafe { ExpandEnvironmentStringsW(PCWSTR(wide.as_ptr()), None) };
        if needed == 0 {
            return raw.to_string();
        }
        let mut buf = vec![0u16; needed as usize + 2];
        let written = unsafe { ExpandEnvironmentStringsW(PCWSTR(wide.as_ptr()), Some(&mut buf)) };
        if written == 0 {
            return raw.to_string();
        }
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        OsString::from_wide(&buf[..end])
            .to_string_lossy()
            .to_string()
    }
}

#[cfg(all(test, windows))]
mod live_smoke_tests {
    use super::*;

    #[test]
    fn smoke_read_only_win32_toolbox_apis() {
        let net = network::get_network_overview().expect("get_network_overview failed");
        assert!(!net.adapters.is_empty(), "expected at least one network adapter");

        let hosts_info = hosts::get_hosts_quick_info();
        assert!(hosts_info.path.to_ascii_lowercase().ends_with("hosts"));

        let env_info = env_vars::get_env_inspect_summary().expect("get_env_inspect_summary failed");
        assert!(!env_info.variables.is_empty(), "expected registry env vars");
        assert!(env_info.total_path_count > 0, "expected PATH entries");

        let sys = sysinfo::get_system_summary().expect("get_system_summary failed");
        assert!(!sys.os_name.is_empty());
        assert!(!sys.cpu_name.is_empty());
        assert!(sys.total_memory_bytes > 0);
        assert!(sys.physical_cores >= 1);
        assert!(sys.logical_processors >= sys.physical_cores);
        assert!(!sys.gpus.is_empty(), "expected at least one GPU (discrete or integrated)");
    }
}
