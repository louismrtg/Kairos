import {
  categorizeSession,
  type CategorizationRule,
  type DeviceInfo,
  type UsageSession,
} from '@kairos/shared';

export const DEMO_DEVICES: DeviceInfo[] = [
  {
    id: 'demo-legion',
    name: 'Lenovo Legion (Win11)',
    platform: 'windows',
    appVersion: '0.1.0',
    lastSyncAt: new Date(Date.now() - 3 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    revokedAt: null,
  },
  {
    id: 'demo-tabs7',
    name: 'Galaxy Tab S7+',
    platform: 'android',
    appVersion: '0.1.0',
    lastSyncAt: new Date(Date.now() - 8 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    revokedAt: null,
  },
  {
    id: 'demo-s21',
    name: 'Galaxy S21+',
    platform: 'android',
    appVersion: '0.1.0',
    lastSyncAt: new Date(Date.now() - 6 * 60_000).toISOString(),
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    revokedAt: null,
  },
];

function mkIso(dateStr: string, h: number, m: number): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return new Date(y!, mo! - 1, d!, h, m, 0, 0).toISOString();
}

export function buildDemoSessionsForDate(
  dateStr: string,
  rules: CategorizationRule[]
): UsageSession[] {
  const raw: Array<{
    id: string;
    deviceId: string;
    deviceName: string;
    platform: 'windows' | 'android';
    sh: number;
    sm: number;
    eh: number;
    em: number;
    appId: string;
    appName: string;
    windowTitle: string | null;
  }> = [
    // Matin : réveil S21+ puis cours/révisions PC + Tab S7+
    {
      id: 'd1',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 7,
      sm: 20,
      eh: 7,
      em: 32,
      appId: 'com.whatsapp',
      appName: 'WhatsApp',
      windowTitle: null,
    },
    {
      id: 'd2',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 7,
      sm: 32,
      eh: 7,
      em: 46,
      appId: 'com.ichi2.anki',
      appName: 'AnkiDroid',
      windowTitle: null,
    },
    {
      id: 'd3',
      deviceId: 'demo-tabs7',
      deviceName: 'Galaxy Tab S7+',
      platform: 'android',
      sh: 8,
      sm: 15,
      eh: 10,
      em: 5,
      appId: 'com.samsung.android.app.notes',
      appName: 'Samsung Notes',
      windowTitle: null,
    },
    {
      id: 'd4',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 10,
      sm: 6,
      eh: 10,
      em: 18,
      appId: 'com.instagram.android',
      appName: 'Instagram',
      windowTitle: null,
    },
    {
      id: 'd5',
      deviceId: 'demo-tabs7',
      deviceName: 'Galaxy Tab S7+',
      platform: 'android',
      sh: 10,
      sm: 20,
      eh: 12,
      em: 10,
      appId: 'com.samsung.android.app.notes',
      appName: 'Samsung Notes',
      windowTitle: null,
    },
    // Midi : pause
    {
      id: 'd6',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 12,
      sm: 25,
      eh: 12,
      em: 42,
      appId: 'com.google.android.youtube',
      appName: 'YouTube',
      windowTitle: null,
    },
    // Après-midi : TIPE & DM Maths en parallèle sur Lenovo Legion + Tab S7+ !
    {
      id: 'd7',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      platform: 'windows',
      sh: 14,
      sm: 0,
      eh: 15,
      em: 25,
      appId: 'chrome.exe',
      appName: 'Google Chrome',
      windowTitle: 'DM06 Algèbre — Overleaf, Online LaTeX Editor',
    },
    {
      id: 'd8',
      deviceId: 'demo-tabs7',
      deviceName: 'Galaxy Tab S7+',
      platform: 'android',
      sh: 14,
      sm: 20,
      eh: 15,
      em: 40,
      appId: 'com.samsung.android.app.notes',
      appName: 'Samsung Notes',
      windowTitle: null,
    },
    {
      id: 'd9',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      platform: 'windows',
      sh: 15,
      sm: 30,
      eh: 16,
      em: 45,
      appId: 'Code.exe',
      appName: 'VS Code',
      windowTitle: 'simulation_tipe.py — TIPE — Visual Studio Code',
    },
    {
      id: 'd10',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      platform: 'windows',
      sh: 16,
      sm: 45,
      eh: 17,
      em: 5,
      appId: 'chrome.exe',
      appName: 'Google Chrome',
      windowTitle: 'Résumé physique quantique - YouTube - Google Chrome',
    },
    // Soir : Anki + Fiches + un peu de téléphone
    {
      id: 'd11',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      platform: 'windows',
      sh: 18,
      sm: 15,
      eh: 19,
      em: 10,
      appId: 'anki.exe',
      appName: 'Anki',
      windowTitle: 'Anki — Deck Physique MP*',
    },
    {
      id: 'd12',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      platform: 'windows',
      sh: 19,
      sm: 10,
      eh: 19,
      em: 30,
      appId: 'Notion.exe',
      appName: 'Notion',
      windowTitle: 'Planning Khôlles Semaine 14 — Notion',
    },
    {
      id: 'd13',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 21,
      sm: 0,
      eh: 21,
      em: 16,
      appId: 'com.discord',
      appName: 'Discord',
      windowTitle: null,
    },
    {
      id: 'd14',
      deviceId: 'demo-s21',
      deviceName: 'Galaxy S21+',
      platform: 'android',
      sh: 21,
      sm: 16,
      eh: 21,
      em: 28,
      appId: 'com.instagram.android',
      appName: 'Instagram',
      windowTitle: null,
    },
  ];

  return raw.map((item) => {
    const startedAt = mkIso(dateStr, item.sh, item.sm);
    const endedAt = mkIso(dateStr, item.eh, item.em);
    const durationSec = Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
    return {
      id: item.id,
      deviceId: item.deviceId,
      deviceName: item.deviceName,
      platform: item.platform,
      clientEventId: item.id,
      startedAt,
      endedAt,
      durationSec,
      appId: item.appId,
      appName: item.appName,
      windowTitle: item.windowTitle,
      isAfk: false,
      categoryId: categorizeSession(
        {
          platform: item.platform,
          appId: item.appId,
          appName: item.appName,
          windowTitle: item.windowTitle,
        },
        rules
      ),
    };
  });
}
