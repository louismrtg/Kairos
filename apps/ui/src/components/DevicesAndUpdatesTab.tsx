import { useEffect, useState } from 'react';
import { encodePairingUri, type DeviceInfo, type DevicePlatform } from '@kairos/shared';
import {
  BatteryCharging,
  Check,
  CheckCircle2,
  Copy,
  DownloadCloud,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  LogOut,
  Pencil,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  createPairedDevice,
  purgeDevice,
  renameDevice,
  type SecurityEventItem,
} from '@/lib/apiClient';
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
  const [newName, setNewName] = useState('Galaxy Tab S7+');
  const [newPlatform, setNewPlatform] = useState<DevicePlatform>('android');
  const [pairedDeviceLabel, setPairedDeviceLabel] = useState<string>('');
  const [pairingUri, setPairingUri] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [creating, setCreating] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const [showKey, setShowKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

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

  const handlePurgeDevice = async (id: string) => {
    if (creds.demoMode) return;
    setError(null);
    setDeletingId(id);
    try {
      await purgeDevice(creds, id);
      setConfirmDeleteId(null);
      await onRefreshDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer cet appareil');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRenameDevice = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed || creds.demoMode) return;
    setError(null);
    try {
      await renameDevice(creds, id, trimmed);
      setEditingId(null);
      await onRefreshDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de renommer cet appareil');
    }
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
    setError(null);
    try {
      await installAppUpdate(updateInfo?.downloadUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour');
    } finally {
      setInstallingUpdate(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Samsung Android Permissions Helper */}
      {nativeStatus.host === 'android-app' && (
        <section className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-5 space-y-3.5">
          <div className="flex items-center gap-2.5 text-amber-200 font-semibold text-sm">
            <ShieldAlert className="w-4 h-4 shrink-0" />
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
              className="flex items-center justify-between rounded-lg bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-100 hover:border-amber-400 transition"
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
              className="flex items-center justify-between rounded-lg bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-100 hover:border-amber-400 transition"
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
      <section className="rounded-xl glass-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200 shrink-0">
              <DownloadCloud className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Mises à jour · Kairos v{nativeStatus.appVersion}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Met à jour ton app PC ou Android sur place sans perdre tes réglages.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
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
            className={`rounded-lg p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 border ${
              updateInfo.available
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300'
            }`}
          >
            <div>
              {updateInfo.available ? (
                <>
                  <div className="font-semibold text-emerald-300">
                    Nouvelle version v{updateInfo.latestVersion} disponible
                  </div>
                  {updateInfo.releaseNotes && (
                    <p className="text-zinc-300 mt-0.5">{updateInfo.releaseNotes}</p>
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
                className="rounded-lg bg-zinc-100 hover:bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition"
              >
                {installingUpdate ? 'Téléchargement...' : 'Installer maintenant'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Paired devices + Permanent delete + QR Pairing */}
      <section className="rounded-xl glass-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Appareils synchronisés ({devices.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Serveur E2EE : <code className="text-zinc-200">{creds.apiUrl}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-rose-500/15 border border-zinc-800 hover:border-rose-500/40 px-3 py-2 text-xs text-zinc-300 hover:text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnecter cet appareil
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {devices.map((d) => {
            const isTab = d.name.toLowerCase().includes('tab');
            const isOnline =
              d.lastSyncAt !== null && Date.now() - Date.parse(d.lastSyncAt) < 30 * 60_000;
            const isCurrent = d.id === creds.deviceId;
            const isConfirmingDelete = confirmDeleteId === d.id;
            const isEditing = editingId === d.id;

            return (
              <div
                key={d.id}
                className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="h-9 w-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      {d.platform === 'windows' ? (
                        <Laptop className="w-4 h-4 text-blue-400" />
                      ) : isTab ? (
                        <Tablet className="w-4 h-4 text-sky-400" />
                      ) : (
                        <Smartphone className="w-4 h-4 text-emerald-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRenameDevice(d.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="w-full rounded bg-zinc-900 border border-zinc-700 px-2 py-1 text-xs text-white focus:outline-none focus:border-zinc-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameDevice(d.id)}
                            className="p-1 rounded bg-zinc-100 text-zinc-950"
                            title="Valider"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 rounded bg-zinc-800 text-zinc-300"
                            title="Annuler"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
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
                      )}
                      <div className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                        {d.lastSyncAt
                          ? `Synchro : ${new Date(d.lastSyncAt).toLocaleString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : 'Aucune synchro'}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {d.appVersion && (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-[10px]">
                            v{d.appVersion}
                          </span>
                        )}
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-950 text-[10px] font-semibold">
                            Cet appareil
                          </span>
                        )}
                        {d.revokedAt && (
                          <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] font-medium">
                            Révoqué
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {!creds.demoMode && !isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(d.id);
                          setEditName(d.name);
                        }}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition"
                        title="Renommer cet appareil"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : d.id)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Supprimer définitivement cet appareil et ses doublons"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isConfirmingDelete && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 space-y-2">
                    <p className="text-[11px] text-rose-200 leading-snug">
                      Supprimer définitivement <strong>{d.name}</strong> et toutes ses sessions ?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === d.id}
                        onClick={() => handlePurgeDevice(d.id)}
                        className="flex-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-60 py-1.5 text-[11px] font-semibold text-white transition"
                      >
                        {deletingId === d.id ? 'Suppression...' : 'Supprimer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 py-1.5 text-[11px] text-zinc-300 transition"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add new device + QR Code pairing */}
        <div className="pt-4 border-t border-zinc-800 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <QrCode className="w-4 h-4 text-zinc-400" />
            Appairer un nouvel appareil (QR Code direct)
          </div>

          <form onSubmit={handleCreatePairedDevice} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex: Galaxy Tab S7+"
              className="sm:col-span-5 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-500"
            />
            <select
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as DevicePlatform)}
              className="sm:col-span-4 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-zinc-500"
            >
              <option value="android">Android (S21+ / Tab S7+)</option>
              <option value="windows">Windows 11</option>
              <option value="web">Web</option>
            </select>
            <button
              type="submit"
              disabled={creating}
              className="sm:col-span-3 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-60 py-2 text-xs font-semibold text-zinc-950 transition"
            >
              {creating ? 'Création...' : 'Générer QR Code'}
            </button>
          </form>

          {pairingUri && (
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-5 flex flex-col sm:flex-row items-center gap-5">
              {qrDataUrl && (
                <div className="bg-white p-2.5 rounded-lg shrink-0">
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

      {/* Personal E2EE Key Backup Card */}
      {!creds.demoMode && (
        <section className="rounded-xl glass-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300 shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Ta clé secrète E2EE (AES-256)</h2>
                <p className="text-xs text-zinc-400">
                  Sauvegarde-la dans Bitwarden pour reconnecter un appareil sans QR code.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300 transition"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showKey ? 'Masquer' : 'Afficher'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(creds.masterKeyBase64);
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition"
              >
                {copiedKey ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey ? 'Clé copiée' : 'Copier la clé'}
              </button>
            </div>
          </div>
          <div className="rounded-lg bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 font-mono text-xs text-zinc-300 break-all select-all">
            {showKey ? creds.masterKeyBase64 : '••••••••••••••••••••••••••••••••••••••••••••'}
          </div>
        </section>
      )}

      {/* Security Audit & Anti-MITM Status */}
      <section className="rounded-xl glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              Sécurité & Protection anti-interception
              {recentSecurityAlerts > 0 ? (
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-semibold">
                  {recentSecurityAlerts} alerte(s) (7j)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold">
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
