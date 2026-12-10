import { useState } from 'react';
import {
  decodePairingUri,
  generateMasterKeyBase64,
  type DevicePlatform,
} from '@kairos/shared';
import { Copy, KeyRound, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { checkApiHealth, initializeVault, loginToVault } from '@/lib/apiClient';
import { getHostEnvironment, type StoredCredentials } from '@/lib/nativeBridge';

interface Props {
  onAuthenticated: (creds: StoredCredentials) => void;
}

export function OnboardingView({ onAuthenticated }: Props) {
  const host = getHostEnvironment();
  const defaultPlatform: DevicePlatform =
    host === 'android-app' ? 'android' : host === 'tauri-windows' ? 'windows' : 'web';
  const defaultDeviceName =
    host === 'android-app'
      ? 'Samsung Android'
      : host === 'tauri-windows'
        ? 'Lenovo Legion (Win11)'
        : 'Navigateur Web';

  const [mode, setMode] = useState<'setup' | 'pair' | 'login'>('setup');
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
        setMode('login');
        throw new Error(
          'Ce serveur Kairos est déjà initialisé. Passe sur « Connexion » ou « Appairage QR ».'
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
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setBusy(false);
    }
  };

  const handlePair = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = decodePairingUri(pairingUri);
      onAuthenticated({
        apiUrl: payload.apiUrl,
        deviceId: payload.deviceId,
        deviceName: deviceName.trim() || defaultDeviceName,
        deviceToken: payload.deviceToken,
        masterKeyBase64: payload.masterKeyBase64,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code d’appairage invalide.');
    }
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
      setError(err instanceof Error ? err.message : 'Échec de connexion');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = () => {
    onAuthenticated({
      apiUrl: 'demo://local',
      deviceId: 'demo-legion',
      deviceName: 'Lenovo Legion (Win11)',
      deviceToken: 'demo',
      masterKeyBase64: masterKey,
      demoMode: true,
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.18),_#0b0f19_60%)]">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-2">
          <div className="h-10 w-10 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 font-bold text-lg">
            K
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Kairos</h1>
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Suivi du temps multi-appareils • Chiffré de bout en bout (AES-256)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800 my-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setError(null);
            }}
            className={`py-2 rounded-lg transition ${
              mode === 'setup'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Créer le coffre
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('pair');
              setError(null);
            }}
            className={`py-2 rounded-lg transition ${
              mode === 'pair'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Appairer (QR)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded-lg transition ${
              mode === 'login'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Connexion
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {mode === 'setup' && (
          <form onSubmit={handleSetup} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                URL du serveur API Kairos (Vercel)
              </label>
              <input
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://kairos-api.vercel.app"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nom de cet appareil
                </label>
                <input
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Plateforme</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as DevicePlatform)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="windows">Windows 11</option>
                  <option value="android">Android (Tel / Tab)</option>
                  <option value="web">Web</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Mot de passe personnel (min. 8 car.)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Secret d’initialisation (`KAIROS_SETUP_SECRET`)
                </label>
                <input
                  type="password"
                  value={setupSecret}
                  onChange={(e) => setSetupSecret(e.target.value)}
                  placeholder="Celui de .env.local / Vercel"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="rounded-xl bg-indigo-950/40 border border-indigo-500/30 p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Ta clé secrète E2EE (ne quitte jamais tes appareils)
                </span>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  className="text-xs text-indigo-300 hover:text-white flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copiée !' : 'Copier'}
                </button>
              </div>
              <code className="block text-[11px] font-mono text-slate-300 break-all bg-slate-950/70 rounded-lg p-2">
                {masterKey}
              </code>
              <p className="text-[11px] text-slate-400 mt-1.5">
                Sauvegarde cette clé dans ton gestionnaire de mots de passe : sans elle, personne
                (pas même toi) ne pourra déchiffrer tes données.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
            >
              {busy ? 'Initialisation...' : 'Initialiser mon coffre Kairos'}
            </button>
          </form>
        )}

        {mode === 'pair' && (
          <form onSubmit={handlePair} className="space-y-3.5">
            <p className="text-xs text-slate-400">
              Sur ton PC (ou un appareil déjà connecté), ouvre <strong>Appareils → Ajouter un appareil</strong> puis copie/scanne le lien <code className="text-indigo-300">kairos://pair?...</code> ici.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nom de cet appareil
              </label>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Ex: Galaxy S21+ ou Galaxy Tab S7+"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-indigo-400" />
                Lien d’appairage Kairos
              </label>
              <textarea
                required
                rows={3}
                value={pairingUri}
                onChange={(e) => setPairingUri(e.target.value)}
                placeholder="kairos://pair?d=..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 py-2.5 text-sm font-semibold text-white transition"
            >
              Connecter cet appareil
            </button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                URL du serveur API Kairos
              </label>
              <input
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nom de l’appareil
                </label>
                <input
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Mot de passe
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Clé secrète E2EE (Base64)
              </label>
              <input
                type="password"
                required
                value={masterKey}
                onChange={(e) => setMasterKey(e.target.value)}
                placeholder="Colle ta clé maître AES-256"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
            >
              {busy ? 'Connexion...' : 'Se connecter au coffre'}
            </button>
          </form>
        )}

        <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">Envie de voir le rendu tout de suite ?</span>
          <button
            type="button"
            onClick={handleDemo}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-medium text-indigo-200 transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Mode Démo Prépa
          </button>
        </div>
      </div>
    </div>
  );
}
