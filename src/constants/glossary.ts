/**
 * Centralized plain-Chinese glossary for technical Windows terms.
 * Used across InfoTooltip components so everyday users always understand what a term or button does.
 */
export const GLOSSARY = {
  privateWorkingSet:
    '私有工作集：当前软件独占并实际占用的物理内存大小，与 Windows 任务管理器「内存」列统计口径一致。',
  commitMemory:
    '已提交内存（Commit）：系统向所有运行中软件承诺分配的虚拟内存总量（包含物理内存 + 硬盘页面文件）。',
  kernelPool:
    '内核缓冲池：Windows 系统内核与硬件驱动程序使用的内存（含分页池与常驻物理内存的非分页池）。',
  standbyCache:
    'Standby 备用缓存：Windows 预缓存在空闲内存中的常用文件数据，可加快再次打开速度；当其他软件需要内存时系统会自动瞬间释放。',
  trimMemory:
    '修剪内存（整理工作集）：通知 Windows 将该软件当前暂时不活跃的内存页移出物理内存（转入备用列表或页面文件），可立刻降低内存占用，不会关闭软件或丢失数据。',
  ecoMode:
    '能效模式（EcoQoS）：Windows 原生节能调度模式。开启后会降低该软件的 CPU 调度优先级与功耗，减少后台常驻软件抢占前台流畅度。',
  processPriority:
    '进程优先级：决定该软件获取 CPU 算力的先后顺序。调低后台大户的优先级可让当前正在使用的软件更流畅。',
  hibernation:
    '休眠文件（hiberfil.sys）：Windows 休眠功能在 C 盘预留的系统文件，体积通常为物理内存的 40%–75%。台式机若不用休眠可安全关闭以回收大量空间，随时可重新开启。',
  winsxs:
    'WinSxS 组件存储：Windows 存放系统更新与版本回滚组件的核心目录。切勿手动删除，需使用官方 DISM 命令安全清理已过期的旧版本。',
  blake3Dedup:
    'BLAKE3 三阶段查重：先按文件大小分组，再比对文件头尾 4KB 指纹，最后全量高速加密校验，保证结果 100% 内容一致、零误判。',
  reparseAndCloud:
    '目录联接点是 Windows 内部快捷跳转目录（跳过可防死循环与重复统计）；云端占位文件指 OneDrive 仅存云端的文件（跳过可避免扫描时触发自动下载）。',
  ruleCooldown:
    '冷却保护时间：两次自动整理之间的最小间隔（强制 ≥ 5 分钟），防止短时间内反复修剪导致硬盘频繁读写卡顿。',
  ruleSustain:
    '持续超标时长：内存必须连续超过阈值达到设定秒数才会触发规则，避免软件瞬间内存波动导致误报。',
  whitelist:
    '安全白名单：加入白名单的目录/文件不会被任何清理或查重删除；加入白名单的进程不会被自动或一键修剪内存。',
  hostsFile:
    'Hosts 文件：Windows 本地静态域名解析表（位于 System32\\drivers\\etc\\hosts），优先级高于外部 DNS；修改后需要管理员权限保存，并建议刷新 DNS 缓存。',
  dnsFlush:
    '刷新 DNS 缓存（ipconfig /flushdns）：清空本机已缓存的域名 IP 解析记录，修改 Hosts 或切换网络后执行可立即生效。',
  systemProxy:
    '系统代理：Windows 全局代理设置（Internet Settings）。部分代理工具异常退出后可能残留开启状态导致网页打不开，可在此快速排查。',
  pathHealth:
    'PATH 体检：将 Windows 用户与系统 PATH 按分号拆分为目录列表，自动检测「已卸载软件残留的失效目录」和「跨作用域/同作用域重复目录」。',
} as const;
