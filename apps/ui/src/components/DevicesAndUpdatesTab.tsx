import { useEffect, useState } from 'react';
import { encodePairingUri, type DeviceInfo, type DevicePlatform } from '@kairos/shared';
import {
  BatteryCharging,
  Check,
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
import { createPairedDevice, revokeDevice, type SecurityEventItem } from '@/lib/apiClient';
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
  securityEvents: SecurityEventItem[];
  recentSecurityAlerts: number;
  onRefreshDevices: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function DevicesAndUpdatesTab({
  creds,
  devices,
  nativeStatus,
  securityEvents,
  recentSecurityAlerts,
  onRefreshDevices,
  onSyncNow,
  onLogout,
}: Props) {
  const [newName, setNewName] = useState('Galaxy S21+');
  const [newPlatform, setNewPlatform] = useState<DevicePlatform>('android');
  const [pairedDeviceLabel, setPairedDeviceLabel] = useState<string>('');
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
    QRCode.toDataURL(pairingUri, { width: 260, margin: 2, errorCorrectionLevel: 'M' })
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
        deviceName: res.device.name,
        deviceToken: res.deviceToken,
        masterKeyBase64: creds.masterKeyBase64,
      });
      setPairedDeviceLabel(res.device.name);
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
      {/* Samsung Android Permissions Helper */}
      {nativeStatus.host === 'android-app' && (
        <section className="rounded-3xl bg-amber-500/10 border border-amber-400/30 p-5 space-y-3.5">
          <div className="flex items-center gap-2.5 text-amber-200 font-semibold text-sm">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            Réglages Samsung One UI (à activer 1 seule fois)
          </div>
          <p className="text-xs text-amber-100/80 leading-relaxed">
            Indispensable pour que ton S21+ / Tab S7+ capture chaque app à la seconde près sans
            mise en veille profonde Samsung :
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={openAndroidUsageSettings}
              className="flex items-center justify-between rounded-2xl bg-black/50 border border-white/10 px-4 py-3 text-xs text-white hover:border-amber-400 transition"
            >
              <span className="font-medium">1. Accès aux données d’utilisation</span>
              {nativeStatus.androidUsageAccessGranted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <span className="text-amber-300 font-semibold shrink-0">Activer →</span>
              )}
            </button>
            <button
              type="button"
              onClick={openAndroidBatterySettings}
              className="flex items-center justify-between rounded-2xl bg-black/50 border border-white/10 px-4 py-3 text-xs text-white hover:border-amber-400 transition"
            >
              <span className="flex items-center gap-1.5 font-medium">
                <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />
                2. Batterie → Non restreinte
              </span>
              {nativeStatus.androidBatteryUnrestricted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <span className="text-amber-300 font-semibold shrink-0">Régler →</span>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Auto-Updater Card */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-400 shrink-0">
              <DownloadCloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Mises à jour automatiques • Kairos v{nativeStatus.appVersion}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Met à jour ton app PC ou Android en 1 clic directement depuis GitHub Releases.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-100 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
              Synchro ({nativeStatus.pendingLocalSessions} en attente)
            </button>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition"
            >
              {checkingUpdate ? 'Vérification...' : 'Vérifier les mises à jour'}
            </button>
          </div>
        </div>

        {updateInfo && (
          <div
            className={`rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-3 border ${
              updateInfo.available
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                : 'bg-black/40 border-white/[0.08] text-slate-300'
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
                <span>Ton application Kairos (v{updateInfo.currentVersion}) est déjà à jour.</span>
              )}
            </div>
            {updateInfo.available && (
              <button
                type="button"
                disabled={installingUpdate}
                onClick={handleInstallUpdate}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition"
              >
                {installingUpdate ? 'Téléchargement...' : 'Installer maintenant'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Paired devices + QR Pairing */}
      <section className="rounded-3xl glass-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Appareils synchronisés</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Serveur E2EE : <code className="text-indigo-300">{creds.apiUrl}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 px-3.5 py-2 text-xs text-slate-300 hover:text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnecter cet appareil
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {devices.map((d) => {
            const isTab = d.name.toLowerCase().includes('tab');
            const isOnline =
              d.lastSyncAt !== null && Date.now() - Date.parse(d.lastSyncAt) < 30 * 60_000;
            return (
              <div
                key={d.id}
                className="rounded-2xl bg-black/40 border border-white/[0.07] p-4 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                    {d.platform === 'windows' ? (
                      <Laptop className="w-4 h-4 text-indigo-400" />
                    ) : isTab ? (
                      <Tablet className="w-4 h-4 text-sky-400" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-white flex items-center gap-1.5 truncate">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          d.revokedAt
                            ? 'bg-rose-500'
                            : isOnline
                              ? 'bg-emerald-400'
                              : 'bg-amber-400'
                        }`}
                      />
                      <span className="truncate">{d.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {d.lastSyncAt
                        ? `Synchro : ${new Date(d.lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                        : 'En attente de 1re synchro'}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      {d.id === creds.deviceId && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[10px] font-medium">
                          Cet appareil
                        </span>
                      )}
                      {d.revokedAt && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-medium">
                          Révoqué
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {!d.revokedAt && d.id !== creds.deviceId && !creds.demoMode && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(d.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                    title="Révoquer l'accès de cet appareil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Add new device + QR Code pairing */}
        <div className="pt-4 border-t border-white/[0.07] space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-200">
            <QrCode className="w-4 h-4 text-indigo-400" />
            Appairer ton S21+, ta Tab S7+ ou un autre appareil (QR Code direct)
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleCreatePairedDevice} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex: Galaxy Tab S7+"
              className="sm:col-span-5 rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
            <select
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as DevicePlatform)}
              className="sm:col-span-4 rounded-xl bg-[#0c101d] border border-white/10 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="android">Android (S21+ / Tab S7+)</option>
              <option value="windows">Windows 11</option>
              <option value="web">Web</option>
            </select>
            <button
              type="submit"
              disabled={creating}
              className="sm:col-span-3 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-60 py-2.5 text-xs font-semibold text-zinc-950 transition"
            >
              {creating ? 'Création...' : 'Générer QR Code'}
            </button>
          </form>

          {pairingUri && (
            <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 flex flex-col sm:flex-row items-center gap-5">
              {qrDataUrl && (
                <div className="bg-white p-2.5 rounded-xl shrink-0">
                  <img
                    src={qrDataUrl}
                    alt="QR Code d'appairage Kairos"
                    className="w-44 h-44 block"
                  />
                </div>
              )}
              <div className="space-y-2.5 min-w-0 flex-1 text-center sm:text-left">
                <div className="text-sm font-semibold text-white">
                  Appairage prêt pour « {pairedDeviceLabel} »
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Scanne ce QR code avec l’appareil photo Samsung de ton S21+ ou ta Tab S7+ puis
                  touche <strong className="text-zinc-200">Ouvrir avec Kairos</strong>.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(pairingUri);
                      setCopiedUri(true);
                      setTimeout(() => setCopiedUri(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition"
                  >
                    {copiedUri ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedUri ? 'Lien copié' : 'Copier le lien kairos://pair'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Security Audit & Anti-MITM Status */}
      <section className="rounded-2xl glass-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              Sécurité & Protection anti-interception
              {recentSecurityAlerts > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-semibold">
                  {recentSecurityAlerts} alerte(s) (7j)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold">
                  RAS
                </span>
              )}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              AES-256-GCM E2EE · TLS strict (certificats proxy/MITM rejetés + notification immédiate) · HSTS.
            </p>
          </div>
        </div>

        {securityEvents.length === 0 ? (
          <p className="text-xs text-zinc-500">Aucun événement de sécurité enregistré.</p>
        ) : (
          <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-xl overflow-hidden">
            {securityEvents.slice(0, 10).map((ev) => (
              <div
                key={ev.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-zinc-950/60"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      ev.severity === 'critical'
                        ? 'bg-rose-500'
                        : ev.severity === 'warning'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <span className="font-mono text-[11px] text-zinc-300 shrink-0">
                    {ev.eventType}
                  </span>
                  <span className="text-zinc-400 truncate">{ev.details ?? ''}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                  {new Date(ev.createdAt).toLocaleString('fr-FR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
