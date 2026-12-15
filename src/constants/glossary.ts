/**
 * Centralized plain-Chinese glossary for technical Windows terms.
 * Used across InfoTooltip components so everyday users always understand what a term or button does.
 */
export const GLOSSARY = {
  privateWorkingSet:
    '私有工作集：软件独占的物理内存大小，与任务管理器「内存」列一致。',
  commitMemory:
    '已提交内存（Commit）：系统分配给进程的虚拟内存总量，含物理内存与页面文件。',
  kernelPool:
    '内核缓冲池：Windows 内核与驱动程序使用的内存，含分页池和非分页池。',
  standbyCache:
    'Standby 缓存：系统缓存在空闲内存中的文件数据，内存紧张时会自动释放。',
  trimMemory:
    '修剪内存：将不活跃的内存页移出物理内存，降低占用且不会关闭软件。',
  ecoMode:
    '能效模式（EcoQoS）：降低该进程 CPU 调度优先级与功耗，减少后台抢占。',
  processPriority:
    '进程优先级：决定进程获取 CPU 资源的顺序，调低后台进程可提升前台响应。',
  hibernation:
    '休眠文件（hiberfil.sys）：用于保存休眠状态，约占物理内存的 40%–75%，关闭后随时可重新开启。',
  winsxs:
    'WinSxS 组件存储：存放系统更新与回滚组件，请勿手动删除，需通过 DISM 清理。',
  blake3Dedup:
    'BLAKE3 查重：按文件大小、头尾抽样与全量哈希逐级比对，确保内容完全一致。',
  reparseAndCloud:
    '跳过目录联接点可防止重复统计与循环，跳过云端占位文件可避免触发自动下载。',
  ruleCooldown:
    '冷却间隔：两次自动触发间的最短间隔（≥ 5 分钟），避免频繁修剪。',
  ruleSustain:
    '持续时长：内存需连续超过阈值达到设定秒数才触发，防止瞬时波动误触发。',
  whitelist:
    '白名单中的路径不会被清理或查重删除，进程不会被自动修剪内存。',
  hostsFile:
    '本地域名解析文件（System32\\drivers\\etc\\hosts），保存需管理员权限，修改后建议刷新 DNS。',
  dnsFlush:
    '执行 ipconfig /flushdns 清空本机 DNS 缓存，使 Hosts 或网络更改立即生效。',
  systemProxy:
    'Windows 全局代理设置。若代理工具异常退出导致无法上网，可在此排查。',
  pathHealth:
    '拆分用户与系统 PATH，检测已不存在的失效目录和重复项。',
} as const;
