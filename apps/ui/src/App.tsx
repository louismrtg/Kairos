import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailySummary,
  createDefaultVaultSettings,
  formatDurationFr,
  type DeviceInfo,
  type UsageSession,
  type VaultSettings,
} from '@kairos/shared';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileBarChart2,
  Flame,
  Laptop,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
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
  listDevices,
  saveEncryptedSettings,
} from '@/lib/apiClient';
import { buildDemoSessionsForDate, DEMO_DEVICES } from '@/lib/demoData';
import {
  clearCredentials,
  getNativeStatus,
  loadCredentials,
  saveCredentials,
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
    appVersion: '0.1.0',
    trackingPaused: false,
    pendingLocalSessions: 0,
    lastNativeSyncAt: null,
  });

  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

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
        const res = await fetchDecryptedSessions(activeCreds, fromIso, toIso, currentSettings);
        setDevices(res.devices);
        setSessions(res.sessions);
        if (res.decryptErrors > 0) {
          setBanner(
            `${res.decryptErrors} session(s) non déchiffrées (vérifie la clé E2EE sur l’appareil source).`
          );
        }
      } catch (err) {
        setBanner(err instanceof Error ? err.message : 'Erreur de chargement');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Initial vault settings + data load when credentials become available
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

  // Reload sessions when date or rules change
  useEffect(() => {
    if (!creds) return;
    void loadData(creds, dateStr, settings);
  }, [dateStr, settings, creds, loadData]);

  const handleAuthenticated = async (newCreds: StoredCredentials) => {
    await saveCredentials(newCreds, settings.privacy);
    setCreds(newCreds);
    setBanner(null);
  };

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

  const filteredSessions = useMemo(() => {
    if (deviceFilter === 'all') return sessions;
    return sessions.filter((s) => s.deviceId === deviceFilter);
  }, [sessions, deviceFilter]);

  const filteredDevices = useMemo(() => {
    if (deviceFilter === 'all') return devices;
    return devices.filter((d) => d.id === deviceFilter);
  }, [devices, deviceFilter]);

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

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'dashboard', label: 'Tableau de bord', icon: <Activity className="w-4 h-4" /> },
    { key: 'reports', label: 'Rapports', icon: <FileBarChart2 className="w-4 h-4" /> },
    { key: 'goals', label: 'Objectifs & Règles', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { key: 'devices', label: 'Appareils & MàJ', icon: <Laptop className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0f19] text-slate-100 pb-20 md:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#0b0f19]/90 border-b border-slate-800/80 no-print">
        <div className="max-w-6xl mx-auto px-4 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 font-bold text-sm">
              K
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight text-white">Kairos</span>
                {creds.demoMode ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-medium">
                    Mode Démo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400">
                    <ShieldCheck className="w-3 h-3" />
                    E2EE
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-xl p-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  tab === item.key
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-indigo-400 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{syncing ? 'Synchro...' : 'Synchroniser'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-5 space-y-5">
        {banner && (
          <div className="rounded-xl bg-indigo-500/15 border border-indigo-500/30 px-4 py-2.5 text-xs text-indigo-200 flex items-center justify-between no-print">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-indigo-300 hover:text-white ml-3"
            >
              ×
            </button>
          </div>
        )}

        {/* Date & Device Filter Bar (visible on Dashboard & Reports) */}
        {(tab === 'dashboard' || tab === 'reports') && (
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDateStr((d) => shiftDate(d, -1))}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300"
                title="Jour précédent"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs font-medium text-white"
              />
              <button
                type="button"
                onClick={() => setDateStr((d) => shiftDate(d, 1))}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300"
                title="Jour suivant"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {dateStr !== todayYmd() && (
                <button
                  type="button"
                  onClick={() => setDateStr(todayYmd())}
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-xs text-indigo-200"
                >
                  Aujourd’hui
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setDeviceFilter('all')}
                className={`px-3 py-1.5 rounded-xl border transition ${
                  deviceFilter === 'all'
                    ? 'bg-indigo-600 border-indigo-500 text-white font-medium'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Tous combinés ({devices.length})
              </button>
              {devices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDeviceFilter(d.id)}
                  className={`px-3 py-1.5 rounded-xl border transition ${
                    deviceFilter === d.id
                      ? 'bg-indigo-600 border-indigo-500 text-white font-medium'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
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
          <div className="space-y-5">
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Temps réel dédupliqué</span>
                  <Clock className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-bold text-white mt-1.5">
                  {loading ? '…' : formatDurationFr(summary.deduplicatedTotalSec)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Cumulé brut : {formatDurationFr(summary.rawTotalSec)}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Travail / Prépa</span>
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-bold text-indigo-300 mt-1.5">
                  {loading ? '…' : formatDurationFr(summary.productiveSec)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Deep Work max : {formatDurationFr(summary.longestDeepWorkSec)}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Score de Focus</span>
                  <Target className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold text-emerald-300 mt-1.5">
                  {summary.focusScore !== null ? `${summary.focusScore} %` : '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {summary.contextSwitches} changements d’app
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Distractions</span>
                  <Flame className="w-4 h-4 text-rose-400" />
                </div>
                <div className="text-2xl font-bold text-rose-300 mt-1.5">
                  {loading ? '…' : formatDurationFr(summary.distractionSec)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Neutre / Comm : {formatDurationFr(summary.neutralSec)}
                </div>
              </div>
            </div>

            {/* Unified Multi-Device Gantt Timeline */}
            <TimelineGantt
              dateStr={dateStr}
              devices={filteredDevices}
              sessions={filteredSessions}
              categories={settings.categories}
            />

            {/* Hourly chart + Category & Top Apps */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <HourlyChart
                hourlyProductiveMin={summary.hourlyProductiveMin}
                hourlyDistractionMin={summary.hourlyDistractionMin}
              />

              <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Top Applications du jour</h3>
                {summary.topApps.length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune session enregistrée sur cette date.</p>
                ) : (
                  <div className="space-y-2.5">
                    {summary.topApps.slice(0, 7).map((app) => {
                      const cat = settings.categories.find((c) => c.id === app.categoryId);
                      const pct =
                        summary.rawTotalSec > 0
                          ? Math.min(100, Math.round((app.totalSec / summary.rawTotalSec) * 100))
                          : 0;
                      return (
                        <div key={`${app.appId}-${app.appName}`} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-200 truncate">
                              {app.appName}{' '}
                              <span className="text-[11px] text-slate-500">
                                ({app.devices.join(', ')})
                              </span>
                            </span>
                            <span className="font-mono text-slate-300 shrink-0 ml-2">
                              {formatDurationFr(app.totalSec)}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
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
            onRefreshDevices={handleRefreshDevices}
            onSyncNow={handleSyncNow}
            onLogout={handleLogout}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation (S21+ / Tab S7+ portrait) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0b0f19]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-4 no-print">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`py-2.5 flex flex-col items-center gap-1 text-[10px] font-medium transition ${
              tab === item.key ? 'text-indigo-400' : 'text-slate-500'
            }`}
          >
            {item.icon}
            <span className="truncate max-w-[78px]">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
