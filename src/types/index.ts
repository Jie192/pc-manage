// Shared domain contracts mirroring Rust serde (camelCase) structs.
// Keeping all DTOs centralized makes future modules easy to type-check and maintain.

export type ThemeMode = 'system' | 'dark' | 'light';

export type RiskLevel = 'safe' | 'caution' | 'manual' | 'protected';

export interface AppRuntimeInfo {
  isElevated: boolean;
  appVersion: string;
  selfPid: number;
  windowMaterial: 'mica' | 'none' | string;
  defaultDedupDir?: string | null;
  dataDir?: string | null;
  exePath?: string | null;
  autostartEnabled?: boolean;
}

export interface AppSettings {
  themeMode: ThemeMode;
  memorySampleIntervalMs: number;
  closeToTray: boolean;
}

export interface WhitelistEntry {
  id: number;
  entryType: 'path' | 'process' | string;
  value: string;
  note: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: number;
  category: string;
  detail: string;
  freedBytes: number;
  createdAt: string;
}

// ---- Disk & Attribution ----
export interface DriveInfo {
  mountPoint: string;
  label: string;
  fsType: string;
  driveKind: string;
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  usagePercent: number;
}

export interface DiskNodeItem {
  id: number;
  name: string;
  path: string;
  sizeBytes: number;
  isDir: boolean;
  fileCount: number;
  sharePercent: number;
  category: string;
  tag: string;
  isProtected: boolean;
  isCloudOnly: boolean;
  modifiedTs: number;
}

export interface SpaceInsight {
  id: string;
  title: string;
  category: string;
  paths: string[];
  totalBytes: number;
  sharePercent: number;
  explanation: string;
  suggestion: string;
  riskLevel: RiskLevel;
  requiresAdmin: boolean;
}

export interface CategoryBreakdown {
  category: string;
  label: string;
  sizeBytes: number;
  sharePercent: number;
  fileCount: number;
}

export interface DiskScanProgress {
  scanId: string;
  rootPath: string;
  scannedFiles: number;
  scannedDirs: number;
  scannedBytes: number;
  skippedReparse: number;
  skippedCloud: number;
  currentPath: string;
}

export interface DiskScanSummary {
  scanId: string;
  rootPath: string;
  rootNodeId: number;
  totalBytes: number;
  totalFiles: number;
  totalDirs: number;
  skippedReparse: number;
  skippedCloud: number;
  durationMs: number;
  insights: SpaceInsight[];
  categories: CategoryBreakdown[];
  largeFiles: DiskNodeItem[];
}

// ---- Cleaner & Dedup ----
export interface CleanCandidate {
  id: string;
  name: string;
  category: string;
  description: string;
  paths: string[];
  sizeBytes: number;
  fileCount: number;
  riskLevel: RiskLevel;
  defaultChecked: boolean;
  requiresAdmin: boolean;
}

export interface CleanExecutionResult {
  cleanedItems: number;
  freedBytes: number;
  skippedLocked: number;
  skippedProtected: number;
  cancelled: boolean;
  errors: string[];
}

export interface CleanerProgress {
  currentCategory: string;
  currentPath: string;
  processedItems: number;
  totalItems: number;
  freedBytes: number;
  percent: number;
}

export interface DeepCleanStatus {
  isElevated: boolean;
  hibernationEnabled: boolean;
  hiberfilBytes: number;
  windowsUpdateCacheBytes: number;
  winsxsReclaimableNote: string;
}

export interface DeepCleanActionResult {
  action: string;
  success: boolean;
  freedBytes: number;
  message: string;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  reclaimableBytes: number;
  files: {
    path: string;
    modifiedTs: number;
    recommendedKeep: boolean;
  }[];
}

export interface DedupResult {
  scannedFiles: number;
  totalGroups: number;
  totalReclaimableBytes: number;
  groups: DuplicateGroup[];
}

// ---- Memory & Processes ----
export interface SystemMemorySnapshot {
  timestampMs: number;
  totalPhysical: number;
  usedPhysical: number;
  availablePhysical: number;
  commitTotal: number;
  commitLimit: number;
  kernelPaged: number;
  kernelNonpaged: number;
  usagePercent: number;
}

export interface SystemCpuSnapshot {
  timestampMs: number;
  usagePercent: number;
  cpuName: string;
  physicalCores: number;
  logicalProcessors: number;
}

export interface ProcessMemoryItem {
  pid: number;
  parentPid: number;
  name: string;
  exePath: string | null;
  privateWorkingSet: number;
  workingSet: number;
  commitBytes: number;
  cpuPercent: number;
  priority: string;
  isEcoMode: boolean;
  isProtected: boolean;
}

export interface AppMemoryGroup {
  groupKey: string;
  displayName: string;
  exeName: string;
  exePath: string | null;
  processCount: number;
  privateWorkingSet: number;
  workingSet: number;
  commitBytes: number;
  cpuPercent: number;
  trendDelta5m: number;
  priority: string;
  isEcoMode: boolean;
  isProtected: boolean;
  processes: ProcessMemoryItem[];
}

export interface MemorySnapshotPayload {
  system: SystemMemorySnapshot;
  cpu: SystemCpuSnapshot;
  apps: AppMemoryGroup[];
  selfMemoryBytes: number;
}

export interface NetworkTelemetrySnapshot {
  timestampMs: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  connected: boolean;
  primaryAdapterName: string | null;
  primaryAdapterType: 'wifi' | 'ethernet' | 'tunnel' | 'virtual' | 'other' | 'none' | string;
  linkSpeedMbps: number | null;
  proxy: SystemProxyInfo;
}

export interface TrimResult {
  target: string;
  trimmedCount: number;
  beforeBytes: number;
  afterBytes: number;
  freedBytes: number;
  skippedProtected: number;
}

export interface EcoModeResult {
  updatedCount: number;
  totalCount: number;
  enabled: boolean;
}

// ---- Memory Automation Rules ----
export interface MemoryRuleRecord {
  id: string;
  name: string;
  enabled: boolean;
  targetType: 'global' | 'process' | string;
  targetProcess: string | null;
  thresholdMb: number | null;
  thresholdPercent: number | null;
  sustainSeconds: number;
  action: 'notify' | 'trim' | 'notify_and_trim' | string;
  cooldownSeconds: number;
  lastTriggeredAt: string | null;
  lastResult: string | null;
}

// ---- Toolbox ----
export interface Ipv4Entry {
  address: string;
  prefixLength: number;
  subnetMask: string;
}

export interface NetworkAdapterInfo {
  name: string;
  description: string;
  adapterType: 'wifi' | 'ethernet' | 'virtual' | 'tunnel' | 'other' | string;
  isUp: boolean;
  isVirtual: boolean;
  ipv4Addresses: Ipv4Entry[];
  ipv6Addresses: string[];
  gateways: string[];
  dnsServers: string[];
  macAddress: string;
  dhcpEnabled: boolean;
  linkSpeedMbps: number | null;
}

export interface SystemProxyInfo {
  enabled: boolean;
  server: string;
  overrideList: string;
  autoConfigUrl: string;
}

export interface NetworkOverview {
  primaryIpv4: string | null;
  primaryAdapterName: string | null;
  adapters: NetworkAdapterInfo[];
  proxy: SystemProxyInfo;
}

export interface PublicIpInfo {
  ip: string;
  location: string;
  isp: string;
  source: string;
  fetchedAt: string;
}

export interface FlushDnsResult {
  success: boolean;
  message: string;
}

export interface HostsQuickInfo {
  path: string;
  exists: boolean;
  sizeBytes: number;
  modifiedTs: number;
  activeEntryCount: number;
}

export interface EnvVarItem {
  name: string;
  rawValue: string;
  expandedValue: string;
  scope: 'user' | 'system' | string;
  isExpandable: boolean;
}

export interface PathEntryItem {
  index: number;
  scope: 'system' | 'user' | string;
  rawValue: string;
  expandedValue: string;
  exists: boolean;
  isDuplicate: boolean;
  duplicateOfScope: string | null;
  status: 'ok' | 'missing' | 'duplicate' | string;
}

export interface EnvInspectSummary {
  variables: EnvVarItem[];
  pathEntries: PathEntryItem[];
  totalPathCount: number;
  missingPathCount: number;
  duplicatePathCount: number;
}

export interface SystemSummary {
  osName: string;
  displayVersion: string;
  buildNumber: string;
  architecture: string;
  hostname: string;
  username: string;
  cpuName: string;
  cpuBaseMhz: number;
  physicalCores: number;
  logicalProcessors: number;
  gpus: string[];
  systemManufacturer: string;
  systemModel: string;
  motherboard: string;
  biosVersion: string;
  totalMemoryBytes: number;
  availableMemoryBytes: number;
  uptimeSeconds: number;
  bootTimeIso: string;
}
