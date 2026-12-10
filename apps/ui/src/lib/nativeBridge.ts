import type { PrivacySettings } from '@kairos/shared';

export type HostEnvironment = 'tauri-windows' | 'android-app' | 'web';

export interface StoredCredentials {
  apiUrl: string;
  deviceId: string;
  deviceName: string;
  deviceToken: string;
  masterKeyBase64: string;
  demoMode?: boolean;
}

export interface NativeStatus {
  host: HostEnvironment;
  appVersion: string;
  trackingPaused: boolean;
  pendingLocalSessions: number;
  lastNativeSyncAt: string | null;
  androidUsageAccessGranted?: boolean;
  androidBatteryUnrestricted?: boolean;
}

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  downloadUrl?: string;
}

interface TauriCore {
  invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
}

interface AndroidBridge {
  getAppVersion(): string;
  consumePendingPairingUri?(): string;
  getStatusJson(): string;
  getSavedConfigJson?(): string;
  saveConfigJson(json: string): void;
  clearConfig(): void;
  syncNow(): string;
  printPdf?(jobName: string): void;
  exportFile?(filename: string, content: string, mimeType: string): string;
  openUsageAccessSettings(): void;
  openBatteryOptimizationSettings(): void;
  checkUpdateJson(): string;
  installUpdate(downloadUrl: string): void;
  scheduleDailyRecap(enabled: boolean, timeHm: string): void;
  showTestNotification(title: string, body: string): void;
}

declare global {
  interface Window {
    __TAURI__?: {
      core?: TauriCore;
    };
    __TAURI_INTERNALS__?: unknown;
    KairosAndroid?: AndroidBridge;
  }
}

const STORAGE_KEY = 'kairos_credentials_v1';
const APP_FALLBACK_VERSION = '0.4.1';

export function consumePendingAndroidPairingUri(): string | null {
  try {
    const uri = window.KairosAndroid?.consumePendingPairingUri?.();
    return uri && uri.trim().length > 0 ? uri.trim() : null;
  } catch {
    return null;
  }
}

export function getHostEnvironment(): HostEnvironment {
  if (typeof window === 'undefined') return 'web';
  if (window.KairosAndroid) return 'android-app';
  if (window.__TAURI__ || window.__TAURI_INTERNALS__) return 'tauri-windows';
  return 'web';
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (window.__TAURI__?.core?.invoke) {
    return window.__TAURI__.core.invoke<T>(cmd, args);
  }
  throw new Error('Tauri invoke bridge unavailable');
}

export function loadCredentials(): StoredCredentials | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as StoredCredentials;
    }
    // Automatic recovery from Android native LocalStore if WebView storage was cleared
    if (typeof window !== 'undefined' && window.KairosAndroid?.getSavedConfigJson) {
      const nativeRaw = window.KairosAndroid.getSavedConfigJson();
      if (nativeRaw && nativeRaw.trim().length > 2) {
        const parsed = JSON.parse(nativeRaw) as Partial<StoredCredentials>;
        if (parsed.apiUrl && parsed.deviceId && parsed.deviceToken && parsed.masterKeyBase64) {
          const recovered: StoredCredentials = {
            apiUrl: parsed.apiUrl,
            deviceId: parsed.deviceId,
            deviceName: parsed.deviceName ?? 'Android',
            deviceToken: parsed.deviceToken,
            masterKeyBase64: parsed.masterKeyBase64,
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(recovered));
          return recovered;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveCredentials(
  creds: StoredCredentials,
  privacy?: PrivacySettings
): Promise<void> {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
  const host = getHostEnvironment();

  if (creds.demoMode) return;

  const nativePayload = {
    apiUrl: creds.apiUrl,
    deviceId: creds.deviceId,
    deviceName: creds.deviceName,
    deviceToken: creds.deviceToken,
    masterKeyBase64: creds.masterKeyBase64,
    afkThresholdSec: privacy?.afkThresholdSec ?? 180,
    maskTitleKeywords: privacy?.maskTitleKeywords ?? [],
    ignoredAppIds: privacy?.ignoredAppIds ?? [],
  };

  try {
    if (host === 'tauri-windows') {
      await tauriInvoke('save_native_config', { config: nativePayload });
    } else if (host === 'android-app') {
      window.KairosAndroid?.saveConfigJson(JSON.stringify(nativePayload));
    }
  } catch (err) {
    console.warn('[nativeBridge] Could not push config to native daemon:', err);
  }
}

export async function clearCredentials(): Promise<void> {
  localStorage.removeItem(STORAGE_KEY);
  const host = getHostEnvironment();
  try {
    if (host === 'tauri-windows') {
      await tauriInvoke('clear_native_config');
    } else if (host === 'android-app') {
      window.KairosAndroid?.clearConfig();
    }
  } catch (err) {
    console.warn('[nativeBridge] Failed to clear native config:', err);
  }
}

export async function getNativeStatus(): Promise<NativeStatus> {
  const host = getHostEnvironment();
  try {
    if (host === 'tauri-windows') {
      const res = await tauriInvoke<{
        appVersion: string;
        trackingPaused: boolean;
        pendingLocalSessions: number;
        lastNativeSyncAt: string | null;
      }>('get_tracker_status');
      return { host, ...res };
    }
    if (host === 'android-app' && window.KairosAndroid) {
      const parsed = JSON.parse(window.KairosAndroid.getStatusJson()) as Omit<NativeStatus, 'host'>;
      return { host, ...parsed };
    }
  } catch (err) {
    console.warn('[nativeBridge] Status fetch fallback:', err);
  }

  return {
    host,
    appVersion: APP_FALLBACK_VERSION,
    trackingPaused: false,
    pendingLocalSessions: 0,
    lastNativeSyncAt: null,
  };
}

export async function triggerNativeSync(): Promise<{ ok: boolean; message: string }> {
  const host = getHostEnvironment();
  try {
    if (host === 'tauri-windows') {
      const msg = await tauriInvoke<string>('sync_now');
      return { ok: true, message: msg || 'Synchronisation PC terminée.' };
    }
    if (host === 'android-app' && window.KairosAndroid) {
      const msg = window.KairosAndroid.syncNow();
      return { ok: true, message: msg || 'Synchronisation Android lancée.' };
    }
    return { ok: true, message: 'Données rafraîchies depuis le serveur.' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Erreur de synchronisation' };
  }
}

export async function setNativeTrackingPaused(paused: boolean): Promise<void> {
  if (getHostEnvironment() === 'tauri-windows') {
    await tauriInvoke('set_tracking_paused', { paused });
  }
}

export function openAndroidUsageSettings(): void {
  window.KairosAndroid?.openUsageAccessSettings();
}

export function openAndroidBatterySettings(): void {
  window.KairosAndroid?.openBatteryOptimizationSettings();
}

export async function configureDailyRecap(enabled: boolean, timeHm: string): Promise<void> {
  const host = getHostEnvironment();
  try {
    if (host === 'tauri-windows') {
      await tauriInvoke('configure_daily_recap', { enabled, timeHm });
    } else if (host === 'android-app') {
      window.KairosAndroid?.scheduleDailyRecap(enabled, timeHm);
    }
  } catch (err) {
    console.warn('[nativeBridge] Failed to configure daily recap:', err);
  }
}

export async function sendTestNotification(title: string, body: string): Promise<void> {
  const host = getHostEnvironment();
  if (host === 'tauri-windows') {
    await tauriInvoke('send_test_notification', { title, body });
    return;
  }
  if (host === 'android-app') {
    window.KairosAndroid?.showTestNotification(title, body);
    return;
  }
  if ('Notification' in window) {
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification(title, { body });
    }
  }
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const host = getHostEnvironment();
  try {
    if (host === 'tauri-windows') {
      return await tauriInvoke<UpdateCheckResult>('check_for_update');
    }
    if (host === 'android-app' && window.KairosAndroid) {
      return JSON.parse(window.KairosAndroid.checkUpdateJson()) as UpdateCheckResult;
    }
  } catch (err) {
    console.warn('[nativeBridge] Update check failed:', err);
  }
  return { available: false, currentVersion: APP_FALLBACK_VERSION };
}

export async function installAppUpdate(downloadUrl?: string): Promise<void> {
  const host = getHostEnvironment();
  if (host === 'tauri-windows') {
    await tauriInvoke('install_update', { downloadUrl: downloadUrl ?? '' });
  } else if (host === 'android-app' && downloadUrl) {
    window.KairosAndroid?.installUpdate(downloadUrl);
  }
}

export async function exportTextFileNative(
  filename: string,
  content: string,
  mimeType: string
): Promise<string> {
  const host = getHostEnvironment();
  if (host === 'android-app' && window.KairosAndroid?.exportFile) {
    return window.KairosAndroid.exportFile(filename, content, mimeType);
  }
  if (host === 'tauri-windows') {
    return await tauriInvoke<string>('save_export_file', { filename, content });
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return `Téléchargement lancé : ${filename}`;
}

export function printReportPdf(jobName: string): void {
  const host = getHostEnvironment();
  if (host === 'android-app' && window.KairosAndroid?.printPdf) {
    window.KairosAndroid.printPdf(jobName);
    return;
  }
  window.print();
}
