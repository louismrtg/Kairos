import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailySummary,
  createDefaultVaultSettings,
  decodePairingUri,
  DEFAULT_SCHEDULE_RULES,
  formatDurationFr,
  type CategorizationRule,
  type DeviceInfo,
  type UsageSession,
  type VaultSettings,
} from '@kairos/shared';
import {
  Activity,
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  Laptop,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { CalendarTab } from '@/components/CalendarTab';
import { DevicesAndUpdatesTab } from '@/components/DevicesAndUpdatesTab';
import { FocusSessionCard } from '@/components/FocusSessionCard';
import { GoalsAndRulesTab } from '@/components/GoalsAndRulesTab';
import { HourlyChart } from '@/components/HourlyChart';
import { OnboardingView } from '@/components/OnboardingView';
import { ReportsTab } from '@/components/ReportsTab';
import { TimelineGantt } from '@/components/TimelineGantt';
import {
  fetchDecryptedSessions,
  fetchDecryptedSettings,
  fetchSecurityEvents,
  listDevices,
  saveEncryptedSettings,
  uploadManualFocusSession,
  type SecurityEventItem,
} from '@/lib/apiClient';
import { buildDemoSessionsForDate, DEMO_DEVICES } from '@/lib/demoData';
import {
  clearCredentials,
  consumePendingAndroidPairingUri,
  getNativeStatus,
  loadCredentials,
  saveCredentials,
  sendTestNotification,
  triggerNativeSync,
  type NativeStatus,
  type StoredCredentials,
} from '@/lib/nativeBridge';

type TabKey = 'dashboard' | 'calendar' | 'reports' | 'goals' | 'devices';

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d! + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatDateBadge(ymd: string): string {
  if (ymd === todayYmd()) return 'Aujourd’hui';
  if (ymd === shiftDate(todayYmd(), -1)) return 'Hier';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function dayRangeIso(ymd: string): { fromIso: string; toIso: string } {
  const [y, m, d] = ymd.split('-').map(Number);
  const start = new Date(y!, m! - 1, d!, 0, 0, 0, 0);
  const end = new Date(y!, m! - 1, d! + 1, 0, 0, 0, 0);
  return { fromIso: start.toISOString(), toIso: end.toISOString() };
}

function formatDeltaShort(deltaSec: number): string {
  if (Math.abs(deltaSec) < 60) return 'idem vs veille';
  return `${deltaSec > 0 ? '+' : '-'}${formatDurationFr(Math.abs(deltaSec))} vs veille`;
}

export function App() {
  const [creds, setCreds] = useState<StoredCredentials | null>(() => loadCredentials());
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [dateStr, setDateStr] = useState<string>(() => todayYmd());
  const [deviceFilter, setDeviceFilter] = useState<string>('all');

  const [settings, setSettings] = useState<VaultSettings>(() => createDefaultVaultSettings());
  const [settingsVersion, setSettingsVersion] = useState<number>(1);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [sessions, setSessions] = useState<UsageSession[]>([]);
  const [prevSessions, setPrevSessions] = useState<UsageSession[]>([]);
  const [nativeStatus, setNativeStatus] = useState<NativeStatus>({
    host: 'web',
    appVersion: '0.4.0',
    trackingPaused: false,
    pendingLocalSessions: 0,
    lastNativeSyncAt: null,
  });

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [securityAlert, setSecurityAlert] = useState<string | null>(null);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [recentSecurityAlerts, setRecentSecurityAlerts] = useState<number>(0);

  const handleAuthenticated = useCallback(
    async (newCreds: StoredCredentials) => {
      await saveCredentials(newCreds, settings.privacy);
      setCreds(newCreds);
      setBanner(null);
    },
    [settings.privacy]
  );

  // Android QR deep-link listener
  useEffect(() => {
    const applyUri = (uri: string) => {
      try {
        const p = decodePairingUri(uri);
        void handleAuthenticated({
          apiUrl: p.apiUrl,
          deviceId: p.deviceId,
          deviceName: p.deviceName?.trim() || 'Samsung Android',
          deviceToken: p.deviceToken,
          masterKeyBase64: p.masterKeyBase64,
        });
        setBanner(`Appareil « ${p.deviceName ?? 'Android'} » appairé.`);
      } catch {
        // ignore invalid URI
      }
    };

    const pending = consumePendingAndroidPairingUri();
    if (pending) applyUri(pending);

    const onDeepLink = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.includes('kairos://pair')) {
        applyUri(detail);
      }
    };
    window.addEventListener('kairos-pair-uri', onDeepLink);
    return () => window.removeEventListener('kairos-pair-uri', onDeepLink);
  }, [handleAuthenticated]);

  const loadData = useCallback(
    async (activeCreds: StoredCredentials, activeDate: string, currentSettings: VaultSettings) => {
      setLoading(true);
      try {
        const status = await getNativeStatus();
        setNativeStatus(status);
        const prevDate = shiftDate(activeDate, -1);

        if (activeCreds.demoMode) {
          setDevices(DEMO_DEVICES);
          setSessions(buildDemoSessionsForDate(activeDate, currentSettings.rules));
          setPrevSessions(buildDemoSessionsForDate(prevDate, currentSettings.rules));
          return;
        }

        const { fromIso, toIso } = dayRangeIso(activeDate);
        const { fromIso: prevFrom, toIso: prevTo } = dayRangeIso(prevDate);
        const [res, prevRes, sec] = await Promise.all([
          fetchDecryptedSessions(activeCreds, fromIso, toIso, currentSettings),
          fetchDecryptedSessions(activeCreds, prevFrom, prevTo, currentSettings).catch(() => null),
          fetchSecurityEvents(activeCreds).catch(() => null),
        ]);
        setDevices(res.devices);
        setSessions(res.sessions);
        setPrevSessions(prevRes?.sessions ?? []);
        if (sec) {
          setSecurityEvents(sec.events);
          setRecentSecurityAlerts(sec.recentAlerts);
        }
        if (res.decryptErrors > 0) {
          const alertMsg = `Alerte intégrité E2EE : ${res.decryptErrors} session(s) rejetée(s) au déchiffrement.`;
          setSecurityAlert(alertMsg);
          void sendTestNotification('Alerte Sécurité Kairos', alertMsg);
        } else {
          setSecurityAlert(null);
        }
      } catch (err) {
        setBanner(err instanceof Error ? err.message : 'Erreur de chargement');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Android native Pull-to-Refresh listener
  useEffect(() => {
    const onPullRefresh = (ev: Event) => {
      const msg = (ev as CustomEvent<string>).detail;
      if (creds) {
        void loadData(creds, dateStr, settings);
      }
      if (typeof msg === 'string' && msg) {
        setBanner(msg);
        setTimeout(() => setBanner(null), 3000);
      }
    };
    window.addEventListener('kairos-pull-refresh', onPullRefresh);
    return () => window.removeEventListener('kairos-pull-refresh', onPullRefresh);
  }, [creds, dateStr, settings, loadData]);

  useEffect(() => {
    if (!creds) return;
    let cancelled = false;

    const boot = async () => {
      let loadedSettings = createDefaultVaultSettings();
      if (!creds.demoMode) {
        try {
          const s = await fetchDecryptedSettings(creds);
          if (!cancelled) {
            loadedSettings = {
              ...createDefaultVaultSettings(),
              ...s.settings,
              scheduleRules: s.settings.scheduleRules ?? DEFAULT_SCHEDULE_RULES,
            };
            setSettings(loadedSettings);
            setSettingsVersion(s.version);
            await saveCredentials(creds, loadedSettings.privacy);
          }
        } catch (err) {
          console.warn('[App] Could not fetch encrypted settings, using defaults:', err);
        }
      }
      if (!cancelled) {
        await loadData(creds, dateStr, loadedSettings);
      }
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [creds]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!creds) return;
    void loadData(creds, dateStr, settings);
  }, [dateStr, settings, creds, loadData]);

  const handleSyncNow = async () => {
    if (!creds) return;
    setSyncing(true);
    setBanner(null);
    try {
      const result = await triggerNativeSync();
      await loadData(creds, dateStr, settings);
      setBanner(result.message);
      setTimeout(() => setBanner(null), 3500);
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveSettings = async (next: VaultSettings) => {
    setSettings(next);
    if (!creds || creds.demoMode) return;
    setSavingSettings(true);
    try {
      const res = await saveEncryptedSettings(creds, next, settingsVersion);
      setSettingsVersion(res.version);
      await saveCredentials(creds, next.privacy);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Impossible de sauvegarder les réglages.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleFinishFocusSession = async (params: {
    label: string;
    startedAt: string;
    endedAt: string;
  }) => {
    if (!creds) return;
    if (!creds.demoMode) {
      await uploadManualFocusSession(creds, params);
    }
    await loadData(creds, dateStr, settings);
    setBanner(`Session « ${params.label} » enregistrée dans ton historique Prépa !`);
    setTimeout(() => setBanner(null), 3500);
  };

  const handleQuickRecategorize = async (
    target: {
      appId: string;
      appName: string;
      windowTitle?: string | null;
      platform?: 'windows' | 'android' | 'web';
    },
    categoryId: string
  ) => {
    const isBrowser = /chrome|edge|firefox|brave/i.test(target.appId);
    const titleToken =
      isBrowser && target.windowTitle
        ? target.windowTitle.split(/[—–|-]/)[0]?.trim().slice(0, 32)
        : undefined;

    const newRule: CategorizationRule = {
      id: `quick-${Date.now()}`,
      categoryId,
      platform:
        target.platform === 'windows' || target.platform === 'android' ? target.platform : 'all',
      appPattern: titleToken ? undefined : target.appId,
      titlePattern: titleToken || undefined,
      priority: 150,
    };
    await handleSaveSettings({
      ...settings,
      rules: [newRule, ...settings.rules],
    });
    const catName = settings.categories.find((c) => c.id === categoryId)?.name ?? categoryId;
    setBanner(`« ${titleToken ?? target.appName} » → ${catName}`);
    setTimeout(() => setBanner(null), 2500);
  };

  const handleRefreshDevices = async () => {
    if (!creds || creds.demoMode) return;
    const res = await listDevices(creds);
    setDevices(res.devices);
  };

  const handleLogout = async () => {
    await clearCredentials();
    setCreds(null);
    setSessions([]);
    setDevices([]);
  };

  const activeDevices = useMemo(() => devices.filter((d) => !d.revokedAt), [devices]);

  const filteredSessions = useMemo(() => {
    if (deviceFilter === 'all') return sessions;
    return sessions.filter((s) => s.deviceId === deviceFilter);
  }, [sessions, deviceFilter]);

  const filteredPrevSessions = useMemo(() => {
    if (deviceFilter === 'all') return prevSessions;
    return prevSessions.filter((s) => s.deviceId === deviceFilter);
  }, [prevSessions, deviceFilter]);

  const filteredDevices = useMemo(() => {
    if (deviceFilter === 'all') return activeDevices;
    return activeDevices.filter((d) => d.id === deviceFilter);
  }, [activeDevices, deviceFilter]);

  const scheduleRules = settings.scheduleRules ?? DEFAULT_SCHEDULE_RULES;

  const allDevicesSummary = useMemo(
    () =>
      buildDailySummary(
        sessions,
        settings.categories,
        settings.goals,
        dateStr,
        settings.timeZone,
        scheduleRules
      ),
    [sessions, settings, dateStr, scheduleRules]
  );

  const summary = useMemo(
    () =>
      buildDailySummary(
        filteredSessions,
        settings.categories,
        settings.goals,
        dateStr,
        settings.timeZone,
        scheduleRules
      ),
    [filteredSessions, settings, dateStr, scheduleRules]
  );

  const previousSummary = useMemo(() => {
    if (filteredPrevSessions.length === 0) return null;
    return buildDailySummary(
      filteredPrevSessions,
      settings.categories,
      settings.goals,
      shiftDate(dateStr, -1),
      settings.timeZone,
      scheduleRules
    );
  }, [filteredPrevSessions, settings, dateStr, scheduleRules]);

  if (!creds) {
    return <OnboardingView onAuthenticated={handleAuthenticated} />;
  }

  const navItems: Array<{ key: TabKey; label: string; shortLabel: string; icon: React.ReactNode }> =
    [
      {
        key: 'dashboard',
        label: 'Activité',
        shortLabel: 'Activité',
        icon: <Activity className="w-4 h-4" />,
      },
      {
        key: 'calendar',
        label: 'Calendrier',
        shortLabel: 'Calendrier',
        icon: <Calendar className="w-4 h-4" />,
      },
      {
        key: 'reports',
        label: 'Rapports',
        shortLabel: 'Rapports',
        icon: <FileText className="w-4 h-4" />,
      },
      {
        key: 'goals',
        label: 'Objectifs & Règles',
        shortLabel: 'Objectifs',
        icon: <SlidersHorizontal className="w-4 h-4" />,
      },
      {
        key: 'devices',
        label: 'Appareils & Sécurité',
        shortLabel: 'Appareils',
        icon: <Laptop className="w-4 h-4" />,
      },
    ];

  const splitTotal = Math.max(
    1,
    summary.productiveSec + summary.neutralSec + summary.distractionSec
  );
  const prodPct = Math.round((summary.productiveSec / splitTotal) * 100);
  const neutralPct = Math.round((summary.neutralSec / splitTotal) * 100);
  const distPct = Math.max(0, 100 - prodPct - neutralPct);

  const activeViolations = summary.scheduleViolations.filter((v) => v.violated);

  const renderDeviceIcon = (d: DeviceInfo) => {
    if (d.platform === 'windows') return <Laptop className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    if (d.name.toLowerCase().includes('tab'))
      return <Tablet className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    return <Smartphone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  };

  return (
    <div className="min-h-screen kairos-bg text-zinc-100 flex flex-col md:flex-row">
      {/* DESKTOP / TABLET SIDEBAR */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 shrink-0 border-r border-zinc-900 bg-[#08080a] p-4 justify-between sticky top-0 h-screen no-print">
        <div className="space-y-6 overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between px-1.5 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-7 rounded-md bg-zinc-100 flex items-center justify-center text-zinc-950 font-black text-sm">
                K
              </div>
              <span className="font-semibold text-sm tracking-tight text-white">Kairos</span>
            </div>
            <span className="text-[10px] font-mono text-zinc-500">
              {creds.demoMode ? 'démo' : `v${nativeStatus.appVersion}`}
            </span>
          </div>

          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                    active
                      ? 'bg-zinc-900 text-white border border-zinc-800'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/50 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={active ? 'text-zinc-100' : 'text-zinc-500'}>{item.icon}</span>
                    <span>{item.label}</span>
                  </span>
                  {item.key === 'devices' && recentSecurityAlerts > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] font-mono">
                      {recentSecurityAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="space-y-1.5 pt-4 border-t border-zinc-900">
            <div className="px-2.5 text-[10px] font-medium uppercase tracking-wider text-zinc-600">
              Appareils
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition ${
                  deviceFilter === 'all'
                    ? 'bg-zinc-900 text-white font-medium'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-zinc-500" />
                  Tous
                </span>
                <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                  {formatDurationFr(allDevicesSummary.deduplicatedTotalSec)}
                </span>
              </button>

              {activeDevices.map((d) => {
                const devSec = allDevicesSummary.perDeviceSec[d.name] ?? 0;
                const active = deviceFilter === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDeviceFilter(d.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition ${
                      active
                        ? 'bg-zinc-900 text-white font-medium'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate pr-2">
                      {renderDeviceIcon(d)}
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                      {formatDurationFr(devSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-zinc-900 space-y-2">
          <div className="px-2 flex items-center justify-between text-[10px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              E2EE actif
            </span>
            <span>{nativeStatus.pendingLocalSessions} en file</span>
          </div>
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-2 text-xs font-medium text-zinc-200 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-zinc-400 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronisation...' : 'Synchroniser'}
          </button>
        </div>
      </aside>

      {/* MOBILE TOP BAR */}
      <header className="md:hidden sticky top-0 z-30 bg-[#050507]/95 backdrop-blur-md border-b border-zinc-900 px-4 py-2.5 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-zinc-100 flex items-center justify-center text-zinc-950 font-black text-xs">
            K
          </div>
          <span className="font-semibold text-sm text-white">Kairos</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 ml-0.5" />
        </div>

        <button
          type="button"
          onClick={handleSyncNow}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200"
        >
          <RefreshCw className={`w-3 h-3 text-zinc-400 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? '…' : 'Sync'}</span>
        </button>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 md:pb-8 max-w-5xl w-full mx-auto space-y-4">
        {securityAlert && (
          <div className="rounded-lg bg-red-950/60 border border-red-800/70 px-3.5 py-2.5 text-xs text-red-100 flex items-center justify-between gap-3 no-print">
            <span>{securityAlert}</span>
            <button
              type="button"
              onClick={() => setTab('devices')}
              className="rounded bg-red-500/20 hover:bg-red-500/30 px-2.5 py-1 text-[11px] font-medium text-white shrink-0"
            >
              Voir
            </button>
          </div>
        )}

        {banner && (
          <div className="rounded-lg bg-zinc-900 border border-zinc-800 px-3.5 py-2 text-xs text-zinc-200 flex items-center justify-between gap-3 no-print">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-zinc-500 hover:text-white px-1"
            >
              ×
            </button>
          </div>
        )}

        {/* Date Picker Header (Dashboard & Reports) */}
        {(tab === 'dashboard' || tab === 'reports') && (
          <div className="space-y-2.5 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                  {tab === 'dashboard' ? 'Activité' : 'Rapports'}
                </h1>
                <span className="text-xs text-zinc-500">
                  {deviceFilter === 'all'
                    ? `${activeDevices.length} appareils`
                    : activeDevices.find((d) => d.id === deviceFilter)?.name}
                </span>
              </div>

              <div className="flex items-center gap-0.5 bg-[#0e0e11] border border-zinc-800/90 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setDateStr((d) => shiftDate(d, -1))}
                  className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
                  title="Jour précédent"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <label className="relative px-2.5 py-1 text-xs font-medium text-zinc-100 cursor-pointer select-none">
                  {formatDateBadge(dateStr)}
                  <input
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setDateStr((d) => shiftDate(d, 1))}
                  className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
                  title="Jour suivant"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {dateStr !== todayYmd() && (
                  <button
                    type="button"
                    onClick={() => setDateStr(todayYmd())}
                    className="ml-0.5 px-2 py-1 rounded-md bg-zinc-800 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 transition"
                  >
                    Aujourd’hui
                  </button>
                )}
              </div>
            </div>

            {/* Mobile horizontal device selector */}
            <div className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap border transition ${
                  deviceFilter === 'all'
                    ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                    : 'bg-[#0e0e11] border-zinc-800 text-zinc-400'
                }`}
              >
                Tous
              </button>
              {activeDevices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDeviceFilter(d.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap border transition ${
                    deviceFilter === d.id
                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                      : 'bg-[#0e0e11] border-zinc-800 text-zinc-400'
                  }`}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TAB 1 : DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-4">
            {/* FOCUS WORK SESSION TIMER */}
            <FocusSessionCard onFinishSession={handleFinishFocusSession} />

            {/* 4-COLUMN HAIRLINE METRICS + COMPARISON VS YESTERDAY */}
            <section className="rounded-xl glass-card overflow-hidden">
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80">
                <div className="p-4 sm:p-5">
                  <div className="text-[11px] font-medium text-zinc-500">Temps réel</div>
                  <div className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-white mt-1">
                    {loading ? '…' : formatDurationFr(summary.deduplicatedTotalSec)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                    Brut : {formatDurationFr(summary.rawTotalSec)}
                  </div>
                </div>

                <div className="p-4 sm:p-5 border-l border-zinc-800/80 lg:border-l-0">
                  <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                    Travail / Prépa
                  </div>
                  <div className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-white mt-1">
                    {loading ? '…' : formatDurationFr(summary.productiveSec)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                    {previousSummary
                      ? formatDeltaShort(summary.productiveSec - previousSummary.productiveSec)
                      : `Deep Work : ${formatDurationFr(summary.longestDeepWorkSec)}`}
                  </div>
                </div>

                <div className="p-4 sm:p-5">
                  <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    Distractions
                  </div>
                  <div className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-white mt-1">
                    {loading ? '…' : formatDurationFr(summary.distractionSec)}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                    {previousSummary
                      ? formatDeltaShort(summary.distractionSec - previousSummary.distractionSec)
                      : `Neutre : ${formatDurationFr(summary.neutralSec)}`}
                  </div>
                </div>

                <div className="p-4 sm:p-5 border-l border-zinc-800/80 lg:border-l-0">
                  <div className="text-[11px] font-medium text-zinc-500">Focus</div>
                  <div className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-white mt-1">
                    {summary.focusScore !== null ? `${summary.focusScore}%` : '—'}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                    {previousSummary &&
                    summary.focusScore !== null &&
                    previousSummary.focusScore !== null
                      ? `${summary.focusScore - previousSummary.focusScore >= 0 ? '+' : ''}${summary.focusScore - previousSummary.focusScore} pts vs veille`
                      : `${summary.contextSwitches} switchs`}
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-[#08080a] border-t border-zinc-800/80 space-y-2.5">
                <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden flex gap-px">
                  {prodPct > 0 && (
                    <div style={{ width: `${prodPct}%` }} className="h-full bg-blue-500" />
                  )}
                  {neutralPct > 0 && (
                    <div style={{ width: `${neutralPct}%` }} className="h-full bg-zinc-600" />
                  )}
                  {distPct > 0 && (
                    <div style={{ width: `${distPct}%` }} className="h-full bg-red-500" />
                  )}
                </div>

                {summary.goalProgress.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px]">
                    {summary.goalProgress.map((gp) => (
                      <div key={gp.goal.id} className="flex items-center gap-2 text-zinc-400">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            gp.achieved ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                        />
                        <span>{gp.goal.label}</span>
                        <span className="font-mono tabular-nums text-zinc-200">
                          {formatDurationFr(gp.actualMinutes * 60)} /{' '}
                          {gp.goal.mode === 'min' ? '≥' : '≤'}{' '}
                          {formatDurationFr(gp.goal.targetMinutes * 60)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activeViolations.length > 0 && (
                  <div className="pt-1.5 border-t border-zinc-900 flex flex-wrap gap-2">
                    {activeViolations.map((v) => (
                      <div
                        key={v.rule.id}
                        className="inline-flex items-center gap-1.5 text-[11px] text-red-300 bg-red-950/50 border border-red-800/50 px-2.5 py-1 rounded-md"
                      >
                        <AlertTriangle className="w-3 h-3 text-red-400 shrink-0" />
                        <span>
                          {v.rule.label} : <strong>{v.totalMinutes} min</strong>
                          {v.examples[0] ? ` (${v.examples[0]})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* UNIFIED TIMELINE */}
            <TimelineGantt
              dateStr={dateStr}
              devices={filteredDevices}
              sessions={filteredSessions}
              categories={settings.categories}
              onQuickRecategorize={(session, catId) => void handleQuickRecategorize(session, catId)}
            />

            {/* HOURLY CHART + TOP APPS */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <HourlyChart
                hourlyProductiveMin={summary.hourlyProductiveMin}
                hourlyDistractionMin={summary.hourlyDistractionMin}
              />

              <div className="rounded-xl glass-card p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3.5">
                  <h3 className="text-sm font-medium text-zinc-100">Applications</h3>
                  <span className="text-[11px] text-zinc-500">Catégorie modifiable</span>
                </div>

                {summary.topApps.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    Aucune session enregistrée sur cette date.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-900">
                    {summary.topApps.slice(0, 8).map((app) => {
                      const cat = settings.categories.find((c) => c.id === app.categoryId);
                      const pct =
                        summary.rawTotalSec > 0
                          ? Math.min(100, Math.round((app.totalSec / summary.rawTotalSec) * 100))
                          : 0;
                      return (
                        <div
                          key={`${app.appId}-${app.appName}`}
                          className="py-2.5 first:pt-0 last:pb-0 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 rounded-xs shrink-0"
                                style={{ backgroundColor: cat?.color ?? '#52525b' }}
                              />
                              <span className="font-medium text-zinc-100 truncate">
                                {app.appName}
                              </span>
                              <span className="text-[10px] text-zinc-600 truncate hidden sm:inline">
                                {app.devices.join(', ')}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <select
                                aria-label={`Catégorie de ${app.appName}`}
                                value={app.categoryId}
                                onChange={(e) =>
                                  void handleQuickRecategorize(
                                    { appId: app.appId, appName: app.appName },
                                    e.target.value
                                  )
                                }
                                className="rounded bg-[#050507] border border-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-200 focus:outline-none focus:border-zinc-600"
                              >
                                {settings.categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                              <span className="font-mono tabular-nums text-zinc-300 w-14 text-right">
                                {formatDurationFr(app.totalSec)}
                              </span>
                            </div>
                          </div>

                          <div className="h-1 rounded-full bg-zinc-900 overflow-hidden">
                            <div
                              style={{
                                width: `${Math.max(2, pct)}%`,
                                backgroundColor: cat?.color ?? '#52525b',
                              }}
                              className="h-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2 : MONTHLY CALENDAR */}
        {tab === 'calendar' && (
          <CalendarTab
            creds={creds}
            settings={settings}
            onSelectDate={(ymd) => {
              setDateStr(ymd);
              setTab('dashboard');
            }}
          />
        )}

        {/* TAB 3 : REPORTS */}
        {tab === 'reports' && (
          <ReportsTab
            summary={summary}
            previousSummary={previousSummary}
            sessions={filteredSessions}
          />
        )}

        {/* TAB 4 : GOALS & SCHEDULE RULES */}
        {tab === 'goals' && (
          <GoalsAndRulesTab
            settings={settings}
            summary={summary}
            onSaveSettings={handleSaveSettings}
            saving={savingSettings}
          />
        )}

        {/* TAB 5 : DEVICES & SECURITY */}
        {tab === 'devices' && (
          <DevicesAndUpdatesTab
            creds={creds}
            devices={devices}
            nativeStatus={nativeStatus}
            securityEvents={securityEvents}
            recentSecurityAlerts={recentSecurityAlerts}
            onRefreshDevices={handleRefreshDevices}
            onSyncNow={handleSyncNow}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* MOBILE BOTTOM NAV (5 tabs) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#08080a]/95 backdrop-blur-md border-t border-zinc-900 grid grid-cols-5 px-1 py-1.5 no-print">
        {navItems.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`py-1.5 rounded-lg flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                active ? 'text-white' : 'text-zinc-500 active:text-zinc-200'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
