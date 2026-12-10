import { useEffect, useState } from 'react';
import { encodePairingUri, type DeviceInfo, type DevicePlatform } from '@kairos/shared';
import {
  BatteryCharging,
  CheckCircle2,
  Copy,
  DownloadCloud,
  Laptop,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { createPairedDevice, revokeDevice } from '@/lib/apiClient';
import {
  checkForAppUpdate,
  installAppUpdate,
  openAndroidBatterySettings,
  openAndroidUsageSettings,
  type NativeStatus,
  type StoredCredentials,
  type UpdateCheckResult,
} from '@/lib/nativeBridge';

interface Props {
  creds: StoredCredentials;
  devices: DeviceInfo[];
  nativeStatus: NativeStatus;
  onRefreshDevices: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function DevicesAndUpdatesTab({
  creds,
  devices,
  nativeStatus,
  onRefreshDevices,
  onSyncNow,
  onLogout,
}: Props) {
  const [newName, setNewName] = useState('Galaxy S21+');
  const [newPlatform, setNewPlatform] = useState<DevicePlatform>('android');
  const [pairingUri, setPairingUri] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [creating, setCreating] = useState(false);

  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pairingUri) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(pairingUri, { width: 220, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [pairingUri]);

  const handleCreatePairedDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creds.demoMode) {
      setError('Quitte le Mode Démo pour appairer tes vrais appareils.');
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const res = await createPairedDevice(creds, newName, newPlatform);
      const uri = encodePairingUri({
        v: 1,
        apiUrl: creds.apiUrl,
        deviceId: res.device.id,
        deviceToken: res.deviceToken,
        masterKeyBase64: creds.masterKeyBase64,
      });
      setPairingUri(uri);
      await onRefreshDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création appareil');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (creds.demoMode) return;
    await revokeDevice(creds, id);
    await onRefreshDevices();
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate();
      setUpdateInfo(res);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    setInstallingUpdate(true);
    try {
      await installAppUpdate(updateInfo?.downloadUrl);
    } finally {
      setInstallingUpdate(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Samsung Android Permissions Helper (auto-shown inside Android APK) */}
      {nativeStatus.host === 'android-app' && (
        <section className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
            <ShieldAlert className="w-5 h-5" />
            Réglages Samsung One UI (à activer 1 seule fois)
          </div>
          <p className="text-xs text-amber-100/80">
            Pour que ton S21+ / Tab S7+ relève chaque app utilisée à la seconde près sans être mis
            en veille profonde par Samsung :
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={openAndroidUsageSettings}
              className="flex items-center justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-xs text-white hover:border-amber-400 transition"
            >
              <span>1. Accès aux données d’utilisation</span>
              {nativeStatus.androidUsageAccessGranted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <span className="text-amber-300 font-semibold">Activer →</span>
              )}
            </button>
            <button
              type="button"
              onClick={openAndroidBatterySettings}
              className="flex items-center justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-xs text-white hover:border-amber-400 transition"
            >
              <span className="flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4 text-emerald-400" />
                2. Batterie → Non restreinte
              </span>
              {nativeStatus.androidBatteryUnrestricted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <span className="text-amber-300 font-semibold">Régler →</span>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Auto-Updater Card (PC Tauri + Android APK) */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <DownloadCloud className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Mises à jour automatiques (Kairos v{nativeStatus.appVersion})
              </h2>
              <p className="text-xs text-slate-400">
                Vérifie les nouvelles versions sur GitHub Releases et mets à jour en 1 clic.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-100 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Synchroniser ({nativeStatus.pendingLocalSessions} en attente)
            </button>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white transition"
            >
              {checkingUpdate ? 'Vérification...' : 'Vérifier les mises à jour'}
            </button>
          </div>
        </div>

        {updateInfo && (
          <div
            className={`rounded-xl p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 border ${
              updateInfo.available
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                : 'bg-slate-950/60 border-slate-800 text-slate-300'
            }`}
          >
            <div>
              {updateInfo.available ? (
                <>
                  <div className="font-semibold text-emerald-300">
                    Nouvelle version v{updateInfo.latestVersion} disponible !
                  </div>
                  {updateInfo.releaseNotes && (
                    <p className="text-slate-300 mt-0.5">{updateInfo.releaseNotes}</p>
                  )}
                </>
              ) : (
                <span>Ton application Kairos (v{updateInfo.currentVersion}) est à jour.</span>
              )}
            </div>
            {updateInfo.available && (
              <button
                type="button"
                disabled={installingUpdate}
                onClick={handleInstallUpdate}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white transition"
              >
                {installingUpdate ? 'Téléchargement...' : 'Installer maintenant'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Paired devices list */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Tes appareils connectés</h2>
            <p className="text-xs text-slate-400">
              Serveur : <code className="text-indigo-300">{creds.apiUrl}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 px-3 py-1.5 text-xs text-slate-300 hover:text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnecter cet appareil
          </button>
        </div>

        <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
          {devices.map((d) => {
            const isTab = d.name.toLowerCase().includes('tab');
            return (
              <div
                key={d.id}
                className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-950/50 text-xs"
              >
                <div className="flex items-center gap-3">
                  {d.platform === 'windows' ? (
                    <Laptop className="w-4 h-4 text-indigo-400" />
                  ) : isTab ? (
                    <Tablet className="w-4 h-4 text-sky-400" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-emerald-400" />
                  )}
                  <div>
                    <div className="font-semibold text-white flex items-center gap-2">
                      {d.name}
                      {d.id === creds.deviceId && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px]">
                          Cet appareil
                        </span>
                      )}
                      {d.revokedAt && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                          Révoqué
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Dernière synchro :{' '}
                      {d.lastSyncAt
                        ? new Date(d.lastSyncAt).toLocaleString('fr-FR')
                        : 'Jamais synchronisé'}
                    </div>
                  </div>
                </div>
                {!d.revokedAt && d.id !== creds.deviceId && !creds.demoMode && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(d.id)}
                    className="text-slate-500 hover:text-rose-400 transition"
                    title="Révoquer l'accès de cet appareil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Add new device + QR Code pairing */}
        <div className="pt-3 border-t border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-200">
            <QrCode className="w-4 h-4" />
            Ajouter ton S21+, ta Tab S7+ ou un autre appareil (QR Code E2EE)
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleCreatePairedDevice} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex: Galaxy Tab S7+"
              className="sm:col-span-5 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
            <select
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as DevicePlatform)}
              className="sm:col-span-4 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              <option value="android">Android (S21+ / Tab S7+)</option>
              <option value="windows">Windows 11</option>
              <option value="web">Web</option>
            </select>
            <button
              type="submit"
              disabled={creating}
              className="sm:col-span-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 py-2 text-xs font-semibold text-white transition"
            >
              {creating ? 'Création...' : 'Générer QR Code'}
            </button>
          </form>

          {pairingUri && (
            <div className="rounded-2xl bg-slate-950 border border-indigo-500/40 p-4 flex flex-col sm:flex-row items-center gap-4">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="QR Code d'appairage Kairos"
                  className="w-44 h-44 rounded-xl bg-white p-1.5 shrink-0"
                />
              )}
              <div className="space-y-2 min-w-0 flex-1">
                <div className="text-xs font-semibold text-white">
                  Appairage prêt pour « {newName} »
                </div>
                <p className="text-[11px] text-slate-400">
                  Ce QR code transfère directement l’URL API, le token unique de l’appareil et ta
                  clé E2EE sans jamais l’exposer sur le serveur.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(pairingUri);
                    setCopiedUri(true);
                    setTimeout(() => setCopiedUri(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-indigo-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedUri ? 'Lien copié !' : 'Copier le lien kairos://pair'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
