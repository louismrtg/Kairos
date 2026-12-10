export type DevicePlatform = 'windows' | 'android' | 'web';

export type CategoryKind = 'productive' | 'neutral' | 'distraction';

export interface DeviceInfo {
  id: string;
  name: string;
  platform: DevicePlatform;
  appVersion: string | null;
  lastSyncAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

/**
 * Plaintext session payload — NEVER leaves the user's devices unencrypted.
 * Serialized to JSON and encrypted with AES-256-GCM before upload.
 */
export interface DecryptedSessionPayload {
  /** Process name on Windows (e.g. "chrome.exe") or package name on Android (e.g. "com.samsung.android.app.notes") */
  appId: string;
  /** Human-readable application name (e.g. "Google Chrome", "Samsung Notes") */
  appName: string;
  /** Active window title on Windows (optional, null on Android or when masked by privacy filter) */
  windowTitle: string | null;
  /** True if the user was idle/AFK during this interval */
  isAfk?: boolean;
}

/**
 * Encrypted session as transmitted over HTTPS and stored in Neon Postgres.
 * Only timestamps, duration and opaque ciphertext exist on the server.
 */
export interface EncryptedSessionRecord {
  id?: string;
  deviceId: string;
  clientEventId: string;
  startedAt: string; // ISO-8601 UTC
  endedAt: string;   // ISO-8601 UTC
  durationSec: number;
  encryptedPayload: string; // Base64(0x01 || iv[12] || ciphertext || tag[16])
}

/**
 * Client-side decrypted session ready for timeline rendering & analytics.
 */
export interface UsageSession {
  id: string;
  deviceId: string;
  deviceName?: string;
  platform?: DevicePlatform;
  clientEventId: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  appId: string;
  appName: string;
  windowTitle: string | null;
  isAfk: boolean;
  categoryId: string;
}

export interface Category {
  id: string;
  name: string;
  color: string; // Hex color e.g. "#4f46e5"
  kind: CategoryKind;
  icon?: string;
}

export interface CategorizationRule {
  id: string;
  categoryId: string;
  platform: 'all' | 'windows' | 'android';
  /** Case-insensitive substring or /regex/ matched against appId or appName */
  appPattern?: string;
  /** Case-insensitive substring or /regex/ matched against windowTitle (Windows) */
  titlePattern?: string;
  /** Higher priority wins */
  priority: number;
}

export type GoalDeviceScope = 'all' | 'windows' | 'phone' | 'tablet';

export interface DailyGoal {
  id: string;
  label: string;
  /** Target category kind or specific categoryId */
  targetType: 'kind' | 'category';
  targetValue: string; // CategoryKind or Category.id
  /** Optional device scope: all devices combined, PC, Phone, or Tablet */
  deviceScope?: GoalDeviceScope;
  /** 'min' = at least X minutes (e.g. Prépa >= 240 min), 'max' = at most X minutes (e.g. Distraction <= 45 min) */
  mode: 'min' | 'max';
  targetMinutes: number;
  enabled: boolean;
}

export interface ScheduleRule {
  id: string;
  label: string;
  /** 'too_early' triggers for activity BEFORE cutoffTime; 'too_late' triggers AFTER cutoffTime */
  type: 'too_early' | 'too_late';
  /** Local time in HH:MM format, e.g. "07:30" or "22:30" */
  cutoffTime: string;
  /** Which activity kind to watch */
  kindFilter: 'all' | 'productive' | 'distraction';
  /** Which device scope to watch */
  deviceScope: GoalDeviceScope;
  /** Minimum total minutes in forbidden window to trigger alert (default 5) */
  thresholdMinutes: number;
  enabled: boolean;
}

export interface ScheduleViolation {
  rule: ScheduleRule;
  totalMinutes: number;
  violated: boolean;
  examples: string[]; // e.g. "23:12 Instagram (Galaxy S21+)"
}

export interface PrivacySettings {
  /** Mask window titles containing these case-insensitive keywords before encryption/upload */
  maskTitleKeywords: string[];
  /** Completely ignore these appIds locally */
  ignoredAppIds: string[];
  /** AFK threshold in seconds on Windows */
  afkThresholdSec: number;
}

export interface DailyRecapNotificationSettings {
  enabled: boolean;
  /** Local time in HH:MM format, e.g. "21:30" */
  time: string;
}

/**
 * Full user settings blob — encrypted end-to-end before storing in `vault_config.encrypted_settings`.
 */
export interface VaultSettings {
  version: number;
  timeZone: string; // e.g. "Europe/Paris"
  categories: Category[];
  rules: CategorizationRule[];
  goals: DailyGoal[];
  scheduleRules?: ScheduleRule[];
  privacy: PrivacySettings;
  dailyRecap: DailyRecapNotificationSettings;
}

/**
 * Payload embedded in a pairing QR code / setup code to onboard S21+ & Tab S7+ cleanly.
 */
export interface DevicePairingPayload {
  v: 1;
  apiUrl: string;
  deviceId: string;
  deviceName?: string;
  deviceToken: string;
  masterKeyBase64: string;
}

export interface SyncBatchRequest {
  appVersion?: string;
  sessions: Array<{
    clientEventId: string;
    startedAt: string;
    endedAt: string;
    durationSec: number;
    encryptedPayload: string;
  }>;
}

export interface SyncBatchResponse {
  accepted: number;
  updated: number;
  duplicates: number;
  serverTime: string;
}

export interface TimeInterval {
  startMs: number;
  endMs: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  color: string;
  kind: CategoryKind;
  totalSec: number;
  deduplicatedSec: number;
  percentage: number;
}

export interface AppUsageSummary {
  appId: string;
  appName: string;
  categoryId: string;
  totalSec: number;
  devices: string[];
}

export interface GoalProgress {
  goal: DailyGoal;
  actualMinutes: number;
  progressPercent: number;
  achieved: boolean;
}

export interface TimelineBlock {
  startedAt: string;
  endedAt: string;
  durationSec: number;
  categoryId: string;
  categoryName: string;
  kind: CategoryKind;
  devices: string[];
  topApps: string[];
}

export interface DailySummary {
  date: string; // YYYY-MM-DD
  timeZone: string;
  rawTotalSec: number;
  deduplicatedTotalSec: number;
  productiveSec: number;
  neutralSec: number;
  distractionSec: number;
  /** Productive / (Productive + Distraction) in 0..100, or null if both are 0 */
  focusScore: number | null;
  longestDeepWorkSec: number;
  contextSwitches: number;
  perDeviceSec: Record<string, number>;
  byCategory: CategoryBreakdownItem[];
  topApps: AppUsageSummary[];
  hourlyProductiveMin: number[]; // length 24
  hourlyDistractionMin: number[]; // length 24
  goalProgress: GoalProgress[];
  scheduleViolations: ScheduleViolation[];
  timelineBlocks: TimelineBlock[];
}

export interface ReportExportOptions {
  includeSummary: boolean;
  includeComparison: boolean;
  includeCharts: boolean;
  includeGoalsAndSchedule: boolean;
  includeTopApps: boolean;
  includeTimeline: boolean;
}
