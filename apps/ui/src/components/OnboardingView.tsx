import { useEffect, useState } from 'react';
import {
  decodePairingUri,
  generateMasterKeyBase64,
  type DevicePlatform,
} from '@kairos/shared';
import { ArrowRight, Check, Copy, KeyRound, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { checkApiHealth, initializeVault, loginToVault } from '@/lib/apiClient';
import {
  consumePendingAndroidPairingUri,
  getHostEnvironment,
  type StoredCredentials,
} from '@/lib/nativeBridge';

interface Props {
  onAuthenticated: (creds: StoredCredentials) => void;
}

export function OnboardingView({ onAuthenticated }: Props) {
  const host = getHostEnvironment();
  const isAndroid = host === 'android-app';
  const defaultPlatform: DevicePlatform = isAndroid
    ? 'android'
    : host === 'tauri-windows'
      ? 'windows'
      : 'web';
  const defaultDeviceName = isAndroid
    ? 'Galaxy S21+'
    : host === 'tauri-windows'
      ? 'Lenovo Legion'
      : 'Navigateur Web';

  // On Android, default to QR pairing tab since the PC typically initializes the vault first!
  const [mode, setMode] = useState<'pair' | 'setup' | 'login'>(isAndroid ? 'pair' : 'setup');
  const [apiUrl, setApiUrl] = useState('https://kairos.lmrtg.eu.org');
  const [setupSecret, setSetupSecret] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [platform, setPlatform] = useState<DevicePlatform>(defaultPlatform);
  const [masterKey, setMasterKey] = useState(() => generateMasterKeyBase64());
  const [pairingUri, setPairingUri] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const completePairingFromUri = (uri: string) => {
    setError(null);
    try {
      const payload = decodePairingUri(uri);
      onAuthenticated({
        apiUrl: payload.apiUrl,
        deviceId: payload.deviceId,
        deviceName: payload.deviceName?.trim() || deviceName.trim() || defaultDeviceName,
        deviceToken: payload.deviceToken,
        masterKeyBase64: payload.masterKeyBase64,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code d’appairage invalide.');
    }
  };

  // Auto-connect immediately if Android was opened via Samsung Camera QR scan (`kairos://pair?...`)
  useEffect(() => {
    const pending = consumePendingAndroidPairingUri();
    if (pending) {
      completePairingFromUri(pending);
    }

    const onDeepLink = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.includes('kairos://pair')) {
        completePairingFromUri(detail);
      }
    };
    window.addEventListener('kairos-pair-uri', onDeepLink);
    return () => window.removeEventListener('kairos-pair-uri', onDeepLink);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopyKey = async () => {
    await navigator.clipboard.writeText(masterKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const health = await checkApiHealth(apiUrl);
      if (health.initialized) {
        setMode('pair');
        throw new Error(
          'Ton coffre Kairos existe déjà ! Utilise l’onglet « Appairer (QR) » ou « Connexion ».'
        );
      }
      const res = await initializeVault({
        apiUrl,
        setupSecret,
        password,
        masterKeyBase64: masterKey,
        deviceName,
        platform,
      });
      onAuthenticated({
        apiUrl: apiUrl.trim().replace(/\/+$/, ''),
        deviceId: res.device.id,
        deviceName: res.device.name,
        deviceToken: res.deviceToken,
        masterKeyBase64: masterKey,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’initialisation.');
    } finally {
      setBusy(false);
    }
  };

  const handlePair = (e: React.FormEvent) => {
    e.preventDefault();
    completePairingFromUri(pairingUri);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await loginToVault({
        apiUrl,
        password,
        masterKeyBase64: masterKey,
        deviceName,
        platform,
      });
      onAuthenticated({
        apiUrl: apiUrl.trim().replace(/\/+$/, ''),
        deviceId: res.device.id,
        deviceName: res.device.name,
        deviceToken: res.deviceToken,
        masterKeyBase64: masterKey,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de connexion.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = () => {
    onAuthenticated({
      apiUrl: 'demo://local',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion',
      deviceToken: 'demo',
      masterKeyBase64: masterKey,
      demoMode: true,
    });
  };

  return (
    <div className="min-h-screen kairos-bg flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md sm:max-w-lg rounded-3xl glass-card p-6 sm:p-8">
        {/* Brand Header */}
        <div className="flex items-center gap-3.5 mb-6">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25 flex items-center justify-center text-white font-black text-xl">
            K
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Kairos</h1>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Suivi du temps Prépa • Chiffrement E2EE AES-256
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 bg-black/40 p-1 rounded-2xl border border-white/[0.06] mb-6 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('pair');
              setError(null);
            }}
            className={`py-2.5 rounded-xl transition ${
              mode === 'pair'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Appairer (QR)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setError(null);
            }}
            className={`py-2.5 rounded-xl transition ${
              mode === 'setup'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Créer le coffre
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2.5 rounded-xl transition ${
              mode === 'login'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Connexion
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-4 py-3 text-xs text-rose-200 leading-relaxed">
            {error}
          </div>
        )}

        {mode === 'pair' && (
          <form onSubmit={handlePair} className="space-y-4">
            <div className="rounded-2xl bg-indigo-500/10 border border-indigo-400/20 p-4 space-y-1.5">
              <div className="text-xs font-semibold text-indigo-200 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-indigo-400" />
                Connexion rapide depuis ton PC
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                1. Sur ton PC dans Kairos, ouvre <strong>Appareils & MàJ → Générer QR Code</strong>.
                <br />
                2. <strong>Scanne-le avec l’appareil photo</strong> de ton S21+ / Tab S7+ → appuie sur{' '}
                <strong>Ouvrir avec Kairos</strong> (connexion instantanée), ou colle le lien ci-dessous.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Lien d’appairage (<code className="text-indigo-300">kairos://pair?d=...</code>)
              </label>
              <textarea
                required
                rows={3}
                value={pairingUri}
                onChange={(e) => setPairingUri(e.target.value)}
                placeholder="Colle ici le lien kairos://pair?d=..."
                className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition"
            >
              Connecter cet appareil
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {mode === 'setup' && (
          <form onSubmit={handleSetup} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Serveur Kairos
              </label>
              <input
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nom de cet appareil
                </label>
                <input
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Plateforme</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as DevicePlatform)}
                  className="w-full rounded-2xl bg-[#0c101d] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="windows">Windows 11</option>
                  <option value="android">Android (Tel / Tab)</option>
                  <option value="web">Web</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mot de passe (min. 8 car.)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Secret d’initialisation
                </label>
                <input
                  type="password"
                  value={setupSecret}
                  onChange={(e) => setSetupSecret(e.target.value)}
                  placeholder="KAIROS_SETUP_SECRET"
                  className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-indigo-950/35 border border-indigo-400/25 p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Clé secrète E2EE (à sauvegarder)
                </span>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  className="text-xs text-indigo-300 hover:text-white inline-flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copiée' : 'Copier'}
                </button>
              </div>
              <code className="block text-[11px] font-mono text-slate-300 break-all bg-black/50 rounded-xl p-2.5">
                {masterKey}
              </code>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition"
            >
              {busy ? 'Initialisation...' : 'Initialiser mon coffre Kairos'}
            </button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Serveur Kairos
              </label>
              <input
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nom de l’appareil
                </label>
                <input
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mot de passe
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Clé secrète E2EE (Base64)
              </label>
              <input
                type="password"
                required
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                placeholder="Colle ta clé maître AES-256"
                className="w-full rounded-2xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition"
            >
              {busy ? 'Connexion...' : 'Se connecter au coffre'}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-white/[0.07] flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">Explorer sans serveur ?</span>
          <button
            type="button"
            onClick={handleDemo}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 px-3.5 py-2 text-xs font-medium text-indigo-200 transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Mode Démo Prépa
          </button>
        </div>
      </div>
    </div>
  );
}
