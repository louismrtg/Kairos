import {
  categorizeSession,
  computeKeyFingerprint,
  createDefaultVaultSettings,
  decryptJson,
  encryptJson,
  importMasterKey,
  type DecryptedSessionPayload,
  type DeviceInfo,
  type DevicePlatform,
  type EncryptedSessionRecord,
  type UsageSession,
  type VaultSettings,
} from '@kairos/shared';
import type { StoredCredentials } from './nativeBridge';

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function apiFetch<T>(
  apiUrl: string,
  path: string,
  init: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${cleanBaseUrl(apiUrl)}${path}`, {
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => null)) as
    | { error?: { message?: string; code?: string } }
    | null;

  if (!res.ok) {
    throw new Error(data?.error?.message ?? `Erreur HTTP ${res.status}`);
  }

  return data as T;
}

export async function checkApiHealth(apiUrl: string): Promise<{
  status: string;
  initialized: boolean;
  serverTime: string;
}> {
  return apiFetch(apiUrl, '/api/health');
}

export async function initializeVault(params: {
  apiUrl: string;
  setupSecret: string;
  password: string;
  masterKeyBase64: string;
  deviceName: string;
  platform: DevicePlatform;
}): Promise<{
  device: { id: string; name: string; platform: DevicePlatform };
  deviceToken: string;
  keyFingerprint: string;
}> {
  const key = await importMasterKey(params.masterKeyBase64);
  const keyFingerprint = await computeKeyFingerprint(params.masterKeyBase64);
  const encryptedSettings = await encryptJson(createDefaultVaultSettings(), key);

  return apiFetch(params.apiUrl, '/api/setup', {
    method: 'POST',
    headers: params.setupSecret
      ? { 'X-Kairos-Setup-Secret': params.setupSecret.trim() }
      : undefined,
    body: JSON.stringify({
      password: params.password,
      keyFingerprint,
      deviceName: params.deviceName,
      platform: params.platform,
      appVersion: '0.4.1',
      encryptedSettings,
    }),
  });
}

export async function loginToVault(params: {
  apiUrl: string;
  password: string;
  masterKeyBase64: string;
  deviceName: string;
  platform: DevicePlatform;
}): Promise<{
  device: { id: string; name: string; platform: DevicePlatform };
  deviceToken: string;
  keyFingerprint: string;
}> {
  const localFingerprint = await computeKeyFingerprint(params.masterKeyBase64);
  const res = await apiFetch<{
    device: { id: string; name: string; platform: DevicePlatform };
    deviceToken: string;
    keyFingerprint: string;
  }>(params.apiUrl, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      password: params.password,
      deviceName: params.deviceName,
      platform: params.platform,
      appVersion: '0.4.1',
    }),
  });

  if (res.keyFingerprint !== localFingerprint) {
    throw new Error(
      'Clé maître E2EE incorrecte : elle ne correspond pas à l’empreinte du coffre.'
    );
  }

  return res;
}

export async function fetchDecryptedSettings(
  creds: StoredCredentials
): Promise<{ settings: VaultSettings; version: number }> {
  const res = await apiFetch<{
    keyFingerprint: string;
    encryptedSettings: string | null;
    version: number;
  }>(creds.apiUrl, '/api/vault/settings', {}, creds.deviceToken);

  if (!res.encryptedSettings) {
    return { settings: createDefaultVaultSettings(), version: res.version };
  }

  const key = await importMasterKey(creds.masterKeyBase64);
  const settings = await decryptJson<VaultSettings>(res.encryptedSettings, key);
  return { settings, version: res.version };
}

export async function saveEncryptedSettings(
  creds: StoredCredentials,
  settings: VaultSettings,
  expectedVersion?: number
): Promise<{ version: number }> {
  const key = await importMasterKey(creds.masterKeyBase64);
  const encryptedSettings = await encryptJson(settings, key);

  return apiFetch(
    creds.apiUrl,
    '/api/vault/settings',
    {
      method: 'PUT',
      body: JSON.stringify({ encryptedSettings, expectedVersion }),
    },
    creds.deviceToken
  );
}

export async function fetchDecryptedSessions(
  creds: StoredCredentials,
  fromIso: string,
  toIso: string,
  settings: VaultSettings
): Promise<{ devices: DeviceInfo[]; sessions: UsageSession[]; decryptErrors: number }> {
  const qs = new URLSearchParams({ from: fromIso, to: toIso });
  const res = await apiFetch<{
    devices: DeviceInfo[];
    sessions: Array<EncryptedSessionRecord & { id: string }>;
  }>(creds.apiUrl, `/api/sessions?${qs.toString()}`, {}, creds.deviceToken);

  const key = await importMasterKey(creds.masterKeyBase64);
  const deviceMap = new Map(res.devices.map((d) => [d.id, d]));

  const decrypted: UsageSession[] = [];
  let decryptErrors = 0;

  for (const row of res.sessions) {
    try {
      const payload = await decryptJson<DecryptedSessionPayload>(row.encryptedPayload, key);
      const dev = deviceMap.get(row.deviceId);
      const categoryId = categorizeSession(
        {
          platform: dev?.platform,
          appId: payload.appId,
          appName: payload.appName,
          windowTitle: payload.windowTitle,
        },
        settings.rules
      );

      decrypted.push({
        id: row.id,
        deviceId: row.deviceId,
        deviceName: dev?.name ?? 'Appareil',
        platform: dev?.platform,
        clientEventId: row.clientEventId,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationSec: row.durationSec,
        appId: payload.appId,
        appName: payload.appName,
        windowTitle: payload.windowTitle,
        isAfk: Boolean(payload.isAfk),
        categoryId,
      });
    } catch {
      decryptErrors += 1;
    }
  }

  return { devices: res.devices, sessions: decrypted, decryptErrors };
}

export async function listDevices(
  creds: StoredCredentials
): Promise<{ currentDeviceId: string; devices: DeviceInfo[] }> {
  return apiFetch(creds.apiUrl, '/api/devices', {}, creds.deviceToken);
}

export async function createPairedDevice(
  creds: StoredCredentials,
  name: string,
  platform: DevicePlatform
): Promise<{ device: DeviceInfo; deviceToken: string }> {
  return apiFetch(
    creds.apiUrl,
    '/api/devices',
    {
      method: 'POST',
      body: JSON.stringify({ name, platform }),
    },
    creds.deviceToken
  );
}

export async function revokeDevice(creds: StoredCredentials, deviceId: string): Promise<void> {
  await apiFetch(
    creds.apiUrl,
    `/api/devices/${encodeURIComponent(deviceId)}`,
    { method: 'DELETE' },
    creds.deviceToken
  );
}

export async function purgeDevice(creds: StoredCredentials, deviceId: string): Promise<void> {
  await apiFetch(
    creds.apiUrl,
    `/api/devices/${encodeURIComponent(deviceId)}?purge=true`,
    { method: 'DELETE' },
    creds.deviceToken
  );
}

export async function renameDevice(
  creds: StoredCredentials,
  deviceId: string,
  name: string
): Promise<void> {
  await apiFetch(
    creds.apiUrl,
    `/api/devices/${encodeURIComponent(deviceId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    },
    creds.deviceToken
  );
}

export interface SecurityEventItem {
  id: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  deviceId: string | null;
  ipAddress: string | null;
  details: string | null;
  createdAt: string;
}

export async function fetchSecurityEvents(
  creds: StoredCredentials
): Promise<{ recentAlerts: number; events: SecurityEventItem[] }> {
  return apiFetch(creds.apiUrl, '/api/security/events', {}, creds.deviceToken);
}

export async function uploadManualFocusSession(
  creds: StoredCredentials,
  params: {
    label: string;
    startedAt: string;
    endedAt: string;
  }
): Promise<void> {
  const durationSec = Math.max(
    1,
    Math.round((Date.parse(params.endedAt) - Date.parse(params.startedAt)) / 1000)
  );
  const key = await importMasterKey(creds.masterKeyBase64);
  const encryptedPayload = await encryptJson<DecryptedSessionPayload>(
    {
      appId: 'kairos.focus.session',
      appName: params.label.trim() ? `Session — ${params.label.trim()}` : 'Session de travail',
      windowTitle: null,
      isAfk: false,
    },
    key
  );
  const clientEventId = `focus-${Date.parse(params.startedAt)}-${Math.random().toString(36).slice(2, 8)}`;

  await apiFetch(
    creds.apiUrl,
    '/api/sync',
    {
      method: 'POST',
      body: JSON.stringify({
        appVersion: '0.4.1',
        sessions: [
          {
            clientEventId,
            startedAt: params.startedAt,
            endedAt: params.endedAt,
            durationSec,
            encryptedPayload,
          },
        ],
      }),
    },
    creds.deviceToken
  );
}
