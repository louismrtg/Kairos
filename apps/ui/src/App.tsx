import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailySummary,
  createDefaultVaultSettings,
  decodePairingUri,
  formatDurationFr,
  type CategorizationRule,
  type DeviceInfo,
  type UsageSession,
  type VaultSettings,
} from '@kairos/shared';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileBarChart2,
  Flame,
  Laptop,
  Layers,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  XCircle,
} from 'lucide-react';
import { DevicesAndUpdatesTab } from '@/components/DevicesAndUpdatesTab';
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

type TabKey = 'dashboard' | 'reports' | 'goals' | 'devices';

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

export function App() {
  const [creds, setCreds] = useState<StoredCredentials | null>(() => loadCredentials());
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [dateStr, setDateStr] = useState<string>(() => todayYmd());
  const [deviceFilter, setDeviceFilter] = useState<string>('all');

  const [settings, setSettings] = useState<VaultSettings>(() => createDefaultVaultSettings());
  const [settingsVersion, setSettingsVersion] = useState<number>(1);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [sessions, setSessions] = useState<UsageSession[]>([]);
  const [nativeStatus, setNativeStatus] = useState<NativeStatus>({
    host: 'web',
    appVersion: '0.2.0',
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

  // Listen for Android deep-link QR pairing even when the app is already open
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
        setBanner(`Appareil « ${p.deviceName ?? 'Android'} » appairé avec succès !`);
      } catch {
        // Ignore invalid URI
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

        if (activeCreds.demoMode) {
          setDevices(DEMO_DEVICES);
          setSessions(buildDemoSessionsForDate(activeDate, currentSettings.rules));
          return;
        }

        const { fromIso, toIso } = dayRangeIso(activeDate);
        const [res, sec] = await Promise.all([
          fetchDecryptedSessions(activeCreds, fromIso, toIso, currentSettings),
          fetchSecurityEvents(activeCreds).catch(() => null),
        ]);
        setDevices(res.devices);
        setSessions(res.sessions);
        if (sec) {
          setSecurityEvents(sec.events);
          setRecentSecurityAlerts(sec.recentAlerts);
        }
        if (res.decryptErrors > 0) {
          const alertMsg = `Alerte intégrité E2EE : ${res.decryptErrors} session(s) rejetée(s) au déchiffrement (altération de paquet ou clé non concordante).`;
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

  useEffect(() => {
    if (!creds) return;
    let cancelled = false;

    const boot = async () => {
      let loadedSettings = createDefaultVaultSettings();
      if (!creds.demoMode) {
        try {
          const s = await fetchDecryptedSettings(creds);
          if (!cancelled) {
            loadedSettings = s.settings;
            setSettings(s.settings);
            setSettingsVersion(s.version);
            await saveCredentials(creds, s.settings.privacy);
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

  const handleQuickRecategorize = async (
    target: { appId: string; appName: string; windowTitle?: string | null; platform?: 'windows' | 'android' | 'web' },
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
      platform: target.platform === 'windows' || target.platform === 'android' ? target.platform : 'all',
      appPattern: titleToken ? undefined : target.appId,
      titlePattern: titleToken || undefined,
      priority: 150,
    };
    await handleSaveSettings({
      ...settings,
      rules: [newRule, ...settings.rules],
    });
    const catName = settings.categories.find((c) => c.id === categoryId)?.name ?? categoryId;
    setBanner(`« ${titleToken ?? target.appName} » classé en ${catName} sur tous tes appareils.`);
    setTimeout(() => setBanner(null), 3000);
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

  const filteredDevices = useMemo(() => {
    if (deviceFilter === 'all') return activeDevices;
    return activeDevices.filter((d) => d.id === deviceFilter);
  }, [activeDevices, deviceFilter]);

  const allDevicesSummary = useMemo(
    () =>
      buildDailySummary(sessions, settings.categories, settings.goals, dateStr, settings.timeZone),
    [sessions, settings, dateStr]
  );

  const summary = useMemo(
    () =>
      buildDailySummary(
        filteredSessions,
        settings.categories,
        settings.goals,
        dateStr,
        settings.timeZone
      ),
    [filteredSessions, settings, dateStr]
  );

  if (!creds) {
    return <OnboardingView onAuthenticated={handleAuthenticated} />;
  }

  const navItems: Array<{ key: TabKey; label: string; shortLabel: string; icon: React.ReactNode }> = [
    {
      key: 'dashboard',
      label: 'Vue d’ensemble',
      shortLabel: 'Accueil',
      icon: <Activity className="w-4 h-4" />,
    },
    {
      key: 'reports',
      label: 'Rapports Prépa',
      shortLabel: 'Rapports',
      icon: <FileBarChart2 className="w-4 h-4" />,
    },
    {
      key: 'goals',
      label: 'Objectifs & Règles',
      shortLabel: 'Objectifs',
      icon: <SlidersHorizontal className="w-4 h-4" />,
    },
    {
      key: 'devices',
      label: 'Appareils & MàJ',
      shortLabel: 'Appareils',
      icon: <Laptop className="w-4 h-4" />,
    },
  ];

  // Focus Ring SVG math
  const focusScore = summary.focusScore ?? 0;
  const ringRadius = 42;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (ringCirc * Math.min(100, Math.max(0, focusScore))) / 100;

  const splitTotal = Math.max(
    1,
    summary.productiveSec + summary.neutralSec + summary.distractionSec
  );
  const prodPct = Math.round((summary.productiveSec / splitTotal) * 100);
  const neutralPct = Math.round((summary.neutralSec / splitTotal) * 100);
  const distPct = Math.max(0, 100 - prodPct - neutralPct);

  const renderDeviceIcon = (d: DeviceInfo) => {
    if (d.platform === 'windows') return <Laptop className="w-3.5 h-3.5 text-indigo-400 shrink-0" />;
    if (d.name.toLowerCase().includes('tab'))
      return <Tablet className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    return <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  };

  return (
    <div className="min-h-screen kairos-bg text-slate-100 flex flex-col md:flex-row">
      {/* DESKTOP / TABLET LANDSCAPE SIDEBAR */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 border-r border-white/[0.06] bg-black/30 backdrop-blur-xl p-5 justify-between sticky top-0 h-screen no-print">
        <div className="space-y-7 overflow-y-auto no-scrollbar">
          {/* Brand */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-zinc-100 flex items-center justify-center text-zinc-950 font-black text-sm">
                K
              </div>
              <div>
                <div className="font-semibold text-sm tracking-tight text-white leading-none">
                  Kairos
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  {creds.demoMode ? (
                    <span className="text-[10px] font-medium text-amber-300">Mode Démo</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400">
                      <ShieldCheck className="w-3 h-3 text-emerald-500" />
                      E2EE · v{nativeStatus.appVersion}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs font-medium transition ${
                    active
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.key === 'devices' && recentSecurityAlerts > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 text-[10px] font-semibold">
                      {recentSecurityAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Device Switcher */}
          <div className="space-y-2 pt-3 border-t border-white/[0.06]">
            <div className="px-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Appareils ({activeDevices.length})
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition ${
                  deviceFilter === 'all'
                    ? 'bg-white/[0.09] text-white font-semibold border border-white/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-indigo-300" />
                  Tous combinés
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-300">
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
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition ${
                      active
                        ? 'bg-white/[0.09] text-white font-semibold border border-white/10'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate pr-2">
                      {renderDeviceIcon(d)}
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {formatDurationFr(devSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sidebar Footer Sync Action */}
        <div className="pt-4 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 py-2 text-xs font-semibold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronisation...' : 'Synchroniser'}
          </button>
        </div>
      </aside>

      {/* MOBILE TOP BAR (S21+ / Tablet Portrait) */}
      <header className="md:hidden sticky top-0 z-30 bg-[#09090b]/95 backdrop-blur-md border-b border-zinc-800 px-4 py-3 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-lg bg-zinc-100 flex items-center justify-center text-zinc-950 font-black text-xs">
            K
          </div>
          <div>
            <div className="font-semibold text-sm leading-none text-white">Kairos</div>
            <div className="text-[10px] text-zinc-400 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-2.5 h-2.5 text-emerald-500" />
              {creds.demoMode ? 'Mode Démo' : `E2EE · v${nativeStatus.appVersion}`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSyncNow}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 active:scale-95 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-zinc-400 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Synchro…' : 'Sync'}</span>
        </button>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 md:pb-10 max-w-6xl w-full mx-auto space-y-5">
        {/* Critical Security / Tampering Alert Banner */}
        {securityAlert && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/50 px-4 py-3 text-xs text-rose-100 flex items-center justify-between gap-3 no-print">
            <span className="font-medium">{securityAlert}</span>
            <button
              type="button"
              onClick={() => setTab('devices')}
              className="rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
            >
              Journal sécurité
            </button>
          </div>
        )}

        {/* Toast Banner */}
        {banner && (
          <div className="rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-2.5 text-xs text-zinc-100 flex items-center justify-between gap-3 no-print">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-zinc-400 hover:text-white font-bold px-1"
            >
              ×
            </button>
          </div>
        )}

        {/* Top Contextual Bar: Date Navigation + Mobile Device Pills */}
        {(tab === 'dashboard' || tab === 'reports') && (
          <div className="space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  {tab === 'dashboard' ? 'Vue d’ensemble' : 'Rapports Prépa'}
                </h1>
                <p className="text-xs text-slate-400 hidden sm:block">
                  {deviceFilter === 'all'
                    ? `Tous tes appareils combinés (${activeDevices.length})`
                    : activeDevices.find((d) => d.id === deviceFilter)?.name ?? 'Appareil'}
                </p>
              </div>

              {/* Clean Date Switcher Pill */}
              <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.08] rounded-2xl p-1">
                <button
                  type="button"
                  onClick={() => setDateStr((d) => shiftDate(d, -1))}
                  className="p-2 rounded-xl hover:bg-white/[0.08] text-slate-300 transition"
                  title="Jour précédent"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <label className="relative px-2.5 py-1 text-xs font-semibold text-white cursor-pointer select-none">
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
                  className="p-2 rounded-xl hover:bg-white/[0.08] text-slate-300 transition"
                  title="Jour suivant"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {dateStr !== todayYmd() && (
                  <button
                    type="button"
                    onClick={() => setDateStr(todayYmd())}
                    className="ml-0.5 px-2.5 py-1.5 rounded-xl bg-indigo-600/25 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-600/40 transition"
                  >
                    Aujourd’hui
                  </button>
                )}
              </div>
            </div>

            {/* Mobile horizontal device selector pills */}
            <div className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition ${
                  deviceFilter === 'all'
                    ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                }`}
              >
                Tous ({activeDevices.length})
              </button>
              {activeDevices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDeviceFilter(d.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition inline-flex items-center gap-1.5 ${
                    deviceFilter === d.id
                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                  }`}
                >
                  {renderDeviceIcon(d)}
                  {d.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TAB 1 : REDESIGNED DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-5">
            {/* HERO FOCUS CARD (Focus Ring + Deduplicated Time + Split Bar + Goals) */}
            <section className="rounded-3xl glass-card p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center gap-6">
                {/* Focus Ring */}
                <div className="flex items-center gap-5 shrink-0">
                  <div className="relative h-24 w-24 shrink-0">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r={ringRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="8"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r={ringRadius}
                        fill="none"
                        stroke="url(#kairosRingGrad)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={ringCirc}
                        strokeDashoffset={summary.focusScore !== null ? ringOffset : ringCirc}
                        className="transition-all duration-500"
                      />
                      <defs>
                        <linearGradient id="kairosRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#6366f1" />
                          <stop offset="100%" stopColor="#10b981" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-black tabular-nums text-white">
                        {summary.focusScore !== null ? `${summary.focusScore}%` : '—'}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-slate-400">
                        Focus
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-sky-400" />
                      Temps réel dédupliqué
                    </div>
                    <div className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums text-white mt-0.5">
                      {loading ? '…' : formatDurationFr(summary.deduplicatedTotalSec)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      Cumulé brut : {formatDurationFr(summary.rawTotalSec)} • Deep Work max :{' '}
                      <span className="text-emerald-300 font-semibold">
                        {formatDurationFr(summary.longestDeepWorkSec)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Side: Split Bar + 3 Mini Stats */}
                <div className="flex-1 space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl bg-indigo-500/10 border border-indigo-400/20 p-3">
                      <div className="text-[11px] text-indigo-200/80 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-indigo-400" />
                        Prépa
                      </div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-indigo-300 mt-0.5">
                        {formatDurationFr(summary.productiveSec)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3">
                      <div className="text-[11px] text-slate-400">Neutre / Comm</div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-slate-200 mt-0.5">
                        {formatDurationFr(summary.neutralSec)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-rose-500/10 border border-rose-400/20 p-3">
                      <div className="text-[11px] text-rose-200/80 flex items-center gap-1">
                        <Flame className="w-3 h-3 text-rose-400" />
                        Distractions
                      </div>
                      <div className="text-base sm:text-lg font-bold tabular-nums text-rose-300 mt-0.5">
                        {formatDurationFr(summary.distractionSec)}
                      </div>
                    </div>
                  </div>

                  {/* Proportional split bar */}
                  <div className="space-y-1.5">
                    <div className="h-2.5 rounded-full bg-black/50 overflow-hidden flex gap-0.5">
                      {prodPct > 0 && (
                        <div
                          style={{ width: `${prodPct}%` }}
                          className="h-full bg-gradient-to-r from-indigo-500 to-sky-400 rounded-l-full"
                        />
                      )}
                      {neutralPct > 0 && (
                        <div
                          style={{ width: `${neutralPct}%` }}
                          className="h-full bg-slate-500/70"
                        />
                      )}
                      {distPct > 0 && (
                        <div
                          style={{ width: `${distPct}%` }}
                          className="h-full bg-gradient-to-r from-rose-500 to-pink-500 rounded-r-full"
                        />
                      )}
                    </div>

                    {/* Goal Mini Pills */}
                    {summary.goalProgress.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {summary.goalProgress.map((gp) => (
                          <span
                            key={gp.goal.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                              gp.achieved
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                                : 'bg-white/[0.04] border-white/10 text-slate-300'
                            }`}
                          >
                            {gp.achieved ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <XCircle className="w-3 h-3 text-amber-400" />
                            )}
                            {gp.goal.label} : {formatDurationFr(gp.actualMinutes * 60)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* UNIFIED MULTI-DEVICE GANTT TIMELINE */}
            <TimelineGantt
              dateStr={dateStr}
              devices={filteredDevices}
              sessions={filteredSessions}
              categories={settings.categories}
              onQuickRecategorize={(session, catId) => void handleQuickRecategorize(session, catId)}
            />

            {/* HOURLY CHART + TOP APPS */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <HourlyChart
                hourlyProductiveMin={summary.hourlyProductiveMin}
                hourlyDistractionMin={summary.hourlyDistractionMin}
              />

              <div className="rounded-3xl glass-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Top Applications</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Change la catégorie d’une app directement à droite.
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {summary.contextSwitches} switchs
                  </span>
                </div>

                {summary.topApps.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    Aucune session enregistrée sur cette date.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {summary.topApps.slice(0, 7).map((app) => {
                      const cat = settings.categories.find((c) => c.id === app.categoryId);
                      const pct =
                        summary.rawTotalSec > 0
                          ? Math.min(100, Math.round((app.totalSec / summary.rawTotalSec) * 100))
                          : 0;
                      return (
                        <div key={`${app.appId}-${app.appName}`} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: cat?.color ?? '#64748B' }}
                              />
                              <span className="font-semibold text-slate-100 truncate">
                                {app.appName}
                              </span>
                              <span className="text-[10px] text-slate-500 truncate hidden sm:inline">
                                {app.devices.join(' · ')}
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
                                className="rounded-lg bg-black/45 border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 focus:outline-none focus:border-indigo-500"
                              >
                                {settings.categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                              <span className="font-mono tabular-nums font-medium text-slate-200 w-14 text-right">
                                {formatDurationFr(app.totalSec)}
                              </span>
                            </div>
                          </div>

                          <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              style={{
                                width: `${Math.max(3, pct)}%`,
                                backgroundColor: cat?.color ?? '#64748B',
                              }}
                              className="h-full rounded-full"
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

        {/* TAB 2 : REPORTS */}
        {tab === 'reports' && <ReportsTab summary={summary} sessions={filteredSessions} />}

        {/* TAB 3 : GOALS & RULES */}
        {tab === 'goals' && (
          <GoalsAndRulesTab
            settings={settings}
            summary={summary}
            onSaveSettings={handleSaveSettings}
            saving={savingSettings}
          />
        )}

        {/* TAB 4 : DEVICES & UPDATES */}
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

      {/* BOTTOM NAVIGATION (Mobile S21+ / Tablet Portrait) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#09090b]/95 backdrop-blur-md border-t border-zinc-800 grid grid-cols-4 px-2 py-1.5 no-print">
        {navItems.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`py-2 rounded-lg flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                active
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-500 active:text-white'
              }`}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
