use crate::core::disk::tree_store::{DirNode, DiskTreeStore};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceInsight {
    pub id: String,
    pub title: String,
    pub category: String,
    pub paths: Vec<String>,
    pub total_bytes: u64,
    pub share_percent: f32,
    pub explanation: String,
    pub suggestion: String,
    pub risk_level: String, // "safe" | "caution" | "manual" | "protected"
    pub requires_admin: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryBreakdown {
    pub category: String,
    pub label: String,
    pub size_bytes: u64,
    pub share_percent: f32,
    pub file_count: u64,
}

/// Lightweight streaming record for special file-level insights (hiberfil/pagefile/.vhdx/.iso)
/// so we never retain millions of ordinary files in memory.
#[derive(Debug, Clone)]
pub struct SpecialFileHit {
    pub rule_id: &'static str,
    pub path: String,
    pub size_bytes: u64,
}

/// Check if a file matches a file-level space-hog insight rule during streaming scan.
pub fn match_special_file_rule(name: &str) -> Option<&'static str> {
    if name.eq_ignore_ascii_case("hiberfil.sys")
        || name.eq_ignore_ascii_case("pagefile.sys")
        || name.eq_ignore_ascii_case("swapfile.sys")
    {
        return Some("hibernation-pagefile");
    }
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    if ext.eq_ignore_ascii_case("vhdx")
        || ext.eq_ignore_ascii_case("vhd")
        || ext.eq_ignore_ascii_case("vmdk")
        || ext.eq_ignore_ascii_case("iso")
    {
        return Some("vm-docker");
    }
    None
}

/// Classify a file by extension and path into human-friendly categories.
pub fn classify_file(path: &str, name: &str) -> (&'static str, &'static str) {
    if name.eq_ignore_ascii_case("hiberfil.sys")
        || name.eq_ignore_ascii_case("pagefile.sys")
        || name.eq_ignore_ascii_case("swapfile.sys")
    {
        return ("system", "系统休眠/虚拟内存文件");
    }

    let lower_path = path.to_lowercase();
    if lower_path.contains("\\windows\\winsxs") {
        return ("system", "Windows 组件存储");
    }
    if lower_path.contains("\\windows\\softwaredistribution") {
        return ("system", "Windows 更新缓存");
    }
    if lower_path.contains("\\node_modules\\")
        || lower_path.contains("\\target\\")
        || lower_path.contains("\\.cargo\\")
        || lower_path.contains("\\.gradle\\")
        || lower_path.contains("\\__pycache__\\")
    {
        return ("dev", "开发依赖/构建缓存");
    }

    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    match ext.as_str() {
        "mp4" | "mkv" | "avi" | "mov" | "wmv" | "flv" | "webm" | "mp3" | "flac" | "wav" | "aac"
        | "jpg" | "jpeg" | "png" | "gif" | "webp" | "bmp" | "raw" | "cr2" | "nef" | "psd" => {
            ("media", "音视频与图像")
        }
        "zip" | "7z" | "rar" | "tar" | "gz" | "xz" | "iso" | "img" | "vhd" | "vhdx" | "vmdk" => {
            ("archive", "镜像与压缩包")
        }
        "exe" | "msi" | "msix" | "dll" | "sys" | "apk" | "dmg" | "deb" => ("app", "程序与安装包"),
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv" | "json" => {
            ("document", "文档与数据")
        }
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "java" | "go" | "cpp" | "c" | "h" | "pdb"
        | "rlib" | "obj" | "class" | "jar" => ("dev", "源码与编译文件"),
        "log" | "tmp" | "bak" | "dmp" | "cache" => ("cache", "日志与临时文件"),
        _ => ("other", "其他文件"),
    }
}

/// Annotate well-known directories with a short readable tag for the UI explorer.
pub fn tag_directory(path: &str, name: &str) -> &'static str {
    let lower_name = name.to_lowercase();

    match lower_name.as_str() {
        "node_modules" => "前端依赖目录 (可重建)",
        "target" => "Rust/Java 构建缓存",
        ".git" => "Git 仓库元数据",
        "winsxs" => "系统组件存储 (DISM 清理)",
        "system32" | "syswow64" => "系统核心文件 (受保护)",
        "softwaredistribution" => "Windows 更新缓存",
        "windows.old" => "旧版系统备份",
        "wechat files" => "微信本地聊天与文件",
        "tencent files" => "QQ 本地聊天与文件",
        "steamlibrary" | "steamapps" => "Steam 游戏库",
        "appdata" => "应用配置与本地缓存",
        "downloads" => "浏览器下载目录",
        "program files" | "program files (x86)" => "已安装应用程序",
        "programdata" => "共享程序数据",
        "temp" => "临时文件目录",
        _ => {
            let lower_path = path.to_lowercase();
            if lower_path.ends_with("\\windows") {
                "Windows 系统目录 (受保护)"
            } else if lower_path.ends_with("\\users") {
                "用户与个人数据"
            } else {
                ""
            }
        }
    }
}

struct DirInsightRule {
    id: &'static str,
    title: &'static str,
    category: &'static str,
    explanation: &'static str,
    suggestion: &'static str,
    risk_level: &'static str,
    requires_admin: bool,
    matcher: fn(&DirNode) -> bool,
}

const DIR_INSIGHT_RULES: &[DirInsightRule] = &[
    DirInsightRule {
        id: "node-modules",
        title: "前端依赖目录 (node_modules)",
        category: "dev",
        explanation: "各前端项目下载的第三方依赖包集合，通常包含大量零散小文件。",
        suggestion: "对长期未维护的项目可安全删除，需要时重新 npm/pnpm install 即可恢复。",
        risk_level: "safe",
        requires_admin: false,
        matcher: |n| n.name.eq_ignore_ascii_case("node_modules"),
    },
    DirInsightRule {
        id: "build-target",
        title: "编译构建产物 (target / dist / build)",
        category: "dev",
        explanation: "Rust (target)、Gradle、Maven 等产生的编译中间产物与增量缓存。",
        suggestion: "清理后可释放大量空间，下次构建会自动重新生成。",
        risk_level: "safe",
        requires_admin: false,
        matcher: |n| {
            n.name.eq_ignore_ascii_case("target")
                || n.name.eq_ignore_ascii_case(".gradle")
                || n.name.eq_ignore_ascii_case("__pycache__")
        },
    },
    DirInsightRule {
        id: "wechat-qq",
        title: "社交软件本地缓存 (微信 / QQ)",
        category: "app",
        explanation: "聊天记录中的图片、视频、收发文件长期沉淀在本地磁盘。",
        suggestion: "建议在微信/QQ 设置的「存储空间管理」中按会话清理缓存，避免误删重要文件。",
        risk_level: "manual",
        requires_admin: false,
        matcher: |n| {
            n.name.eq_ignore_ascii_case("WeChat Files")
                || n.name.eq_ignore_ascii_case("Tencent Files")
                || n.name.eq_ignore_ascii_case("xwechat_files")
        },
    },
    DirInsightRule {
        id: "winsxs-update",
        title: "Windows 更新与组件存储 (WinSxS)",
        category: "system",
        explanation: "Windows 更新累积保留的旧版系统组件与更新安装包残留。",
        suggestion: "切勿手动删除目录，请使用「深度系统清理」调用官方 DISM 命令安全压缩。",
        risk_level: "caution",
        requires_admin: true,
        matcher: |n| {
            n.name.eq_ignore_ascii_case("WinSxS")
                || n.name.eq_ignore_ascii_case("SoftwareDistribution")
                || n.name.eq_ignore_ascii_case("Windows.old")
        },
    },
    DirInsightRule {
        id: "games-steam",
        title: "游戏库与大型应用 (Steam / Epic)",
        category: "app",
        explanation: "现代单机/网游安装目录体积庞大，常占娱乐盘主要空间。",
        suggestion: "建议在对应游戏平台客户端中卸载久未游玩的游戏。",
        risk_level: "manual",
        requires_admin: false,
        matcher: |n| {
            n.name.eq_ignore_ascii_case("SteamLibrary")
                || n.name.eq_ignore_ascii_case("steamapps")
                || n.name.eq_ignore_ascii_case("Epic Games")
        },
    },
    DirInsightRule {
        id: "temp-downloads",
        title: "系统临时文件与下载目录",
        category: "cache",
        explanation: "软件安装解压残留及浏览器下载目录中积累的历史安装包与压缩包。",
        suggestion: "可前往「智能清理」快速勾选清理临时缓存，或检查下载目录中的旧安装包。",
        risk_level: "safe",
        requires_admin: false,
        matcher: |n| n.name.eq_ignore_ascii_case("Temp") || n.name.eq_ignore_ascii_case("Downloads"),
    },
];

struct FileInsightMeta {
    id: &'static str,
    title: &'static str,
    category: &'static str,
    explanation: &'static str,
    suggestion: &'static str,
    risk_level: &'static str,
    requires_admin: bool,
}

const FILE_INSIGHT_META: &[FileInsightMeta] = &[
    FileInsightMeta {
        id: "hibernation-pagefile",
        title: "系统休眠与虚拟内存 (hiberfil / pagefile)",
        category: "system",
        explanation: "Windows 用于休眠状态保存与内存页面交换的系统级大文件。",
        suggestion: "台式机若不需要休眠功能，可在「深度系统清理」中通过官方 powercfg 安全关闭休眠。",
        risk_level: "caution",
        requires_admin: true,
    },
    FileInsightMeta {
        id: "vm-docker",
        title: "虚拟机 / Docker 虚拟磁盘 (.vhdx / .iso)",
        category: "archive",
        explanation: "WSL2、Docker Desktop 或虚拟机产生的磁盘镜像与系统 ISO 文件。",
        suggestion: "排查不再使用的旧镜像，或通过 `docker system prune` / WSL 磁盘压缩回收空间。",
        risk_level: "caution",
        requires_admin: false,
    },
];

pub fn build_attribution(
    store: &DiskTreeStore,
    cat_map: HashMap<&'static str, (u64, u64)>,
    special_files: &[SpecialFileHit],
    total_bytes: u64,
) -> (Vec<SpaceInsight>, Vec<CategoryBreakdown>) {
    let total_f = total_bytes.max(1) as f64;

    let label_for = |c: &str| -> &'static str {
        match c {
            "media" => "视频/音频/图片",
            "archive" => "镜像与压缩包",
            "app" => "程序与安装包",
            "dev" => "开发代码与缓存",
            "system" => "系统核心文件",
            "document" => "文档与表格",
            "cache" => "日志与临时文件",
            _ => "其他文件",
        }
    };

    let mut categories: Vec<CategoryBreakdown> = cat_map
        .into_iter()
        .map(|(cat, (size, count))| CategoryBreakdown {
            category: cat.to_string(),
            label: label_for(cat).to_string(),
            size_bytes: size,
            share_percent: (size as f64 / total_f * 100.0) as f32,
            file_count: count,
        })
        .collect();
    categories.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    let mut insights = Vec::new();

    // 1. Directory-level insights (deduping nested matches like node_modules inside node_modules)
    for rule in DIR_INSIGHT_RULES {
        let mut matched: Vec<(String, u64)> = store
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| n.size_bytes > 0 && (rule.matcher)(n))
            .map(|(id, n)| (store.full_path(id), n.size_bytes))
            .collect();
        if matched.is_empty() {
            continue;
        }
        matched.sort_by_key(|(p, _)| p.len());
        let mut deduped: Vec<(String, u64)> = Vec::new();
        for (path, size) in matched {
            let lower_cand = path.to_lowercase();
            let is_nested = deduped.iter().any(|(parent_path, _)| {
                let lp = parent_path.to_lowercase();
                lower_cand.starts_with(&lp)
                    && lower_cand.as_bytes().get(lp.len()).copied() == Some(b'\\')
            });
            if !is_nested {
                deduped.push((path, size));
            }
        }

        deduped.sort_by(|a, b| b.1.cmp(&a.1));
        let sum: u64 = deduped.iter().map(|(_, s)| *s).sum();
        if sum < 5 * 1024 * 1024 {
            continue;
        }
        let top_paths: Vec<String> = deduped.into_iter().take(5).map(|(p, _)| p).collect();
        insights.push(SpaceInsight {
            id: rule.id.to_string(),
            title: rule.title.to_string(),
            category: rule.category.to_string(),
            paths: top_paths,
            total_bytes: sum,
            share_percent: (sum as f64 / total_f * 100.0) as f32,
            explanation: rule.explanation.to_string(),
            suggestion: rule.suggestion.to_string(),
            risk_level: rule.risk_level.to_string(),
            requires_admin: rule.requires_admin,
        });
    }

    // 2. Streaming special-file insights (hiberfil/pagefile/.vhdx/.iso)
    for meta in FILE_INSIGHT_META {
        let mut hits: Vec<&SpecialFileHit> = special_files
            .iter()
            .filter(|h| h.rule_id == meta.id && h.size_bytes > 0)
            .collect();
        if hits.is_empty() {
            continue;
        }
        hits.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        let sum: u64 = hits.iter().map(|h| h.size_bytes).sum();
        if sum < 5 * 1024 * 1024 {
            continue;
        }
        let top_paths: Vec<String> = hits.into_iter().take(5).map(|h| h.path.clone()).collect();
        insights.push(SpaceInsight {
            id: meta.id.to_string(),
            title: meta.title.to_string(),
            category: meta.category.to_string(),
            paths: top_paths,
            total_bytes: sum,
            share_percent: (sum as f64 / total_f * 100.0) as f32,
            explanation: meta.explanation.to_string(),
            suggestion: meta.suggestion.to_string(),
            risk_level: meta.risk_level.to_string(),
            requires_admin: meta.requires_admin,
        });
    }

    insights.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes));
    insights.truncate(6);

    (insights, categories)
}
