export const revalidate = 180; // Refresh latest GitHub release every 3 minutes

interface GhAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface GhRelease {
  tag_name: string;
  published_at: string;
  html_url: string;
  assets: GhAsset[];
}

interface ReleaseSummary {
  version: string;
  publishedDate: string | null;
  releaseUrl: string;
  windowsExeUrl: string;
  windowsExeSizeMb: string | null;
  androidApkUrl: string;
  androidApkSizeMb: string | null;
}

const GITHUB_REPO = 'louismrtg/Kairos';
const FALLBACK_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;

async function fetchLatestRelease(): Promise<ReleaseSummary> {
  const fallback: ReleaseSummary = {
    version: 'v0.2.0',
    publishedDate: null,
    releaseUrl: FALLBACK_RELEASES_URL,
    windowsExeUrl: FALLBACK_RELEASES_URL,
    windowsExeSizeMb: null,
    androidApkUrl: `https://github.com/${GITHUB_REPO}/releases/latest/download/kairos-android.apk`,
    androidApkSizeMb: null,
  };

  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Kairos-Portal',
      },
      next: { revalidate: 180 },
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as GhRelease;

    const winAsset =
      data.assets.find((a) => a.name.endsWith('-setup.exe')) ??
      data.assets.find((a) => a.name.endsWith('.msi'));
    const androidAsset = data.assets.find((a) => a.name.endsWith('.apk'));

    return {
      version: data.tag_name || fallback.version,
      publishedDate: data.published_at
        ? new Date(data.published_at).toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        : null,
      releaseUrl: data.html_url || FALLBACK_RELEASES_URL,
      windowsExeUrl: winAsset?.browser_download_url ?? data.html_url ?? FALLBACK_RELEASES_URL,
      windowsExeSizeMb: winAsset ? `${(winAsset.size / (1024 * 1024)).toFixed(1)} Mo` : null,
      androidApkUrl: androidAsset?.browser_download_url ?? fallback.androidApkUrl,
      androidApkSizeMb: androidAsset
        ? `${(androidAsset.size / (1024 * 1024)).toFixed(1)} Mo`
        : null,
    };
  } catch {
    return fallback;
  }
}

export default async function HomePage() {
  const rel = await fetchLatestRelease();

  return (
    <main
      style={{
        maxWidth: 920,
        margin: '0 auto',
        padding: '48px 20px 64px',
        boxSizing: 'border-box',
      }}
    >
      {/* Top Status Pill */}
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 14px',
            borderRadius: 999,
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.28)',
            fontSize: 12,
            fontWeight: 600,
            color: '#6ee7b7',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: '#10b981',
              boxShadow: '0 0 8px #10b981',
            }}
          />
          Serveur E2EE actif (Europe • Francfort) · Dernière version {rel.version}
        </div>
      </div>

      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: 42 }}>
        <div
          style={{
            width: 64,
            height: 64,
            margin: '0 auto 18px',
            borderRadius: 18,
            background: 'linear-gradient(135deg, #6366f1, #7c3aed)',
            boxShadow: '0 14px 35px -8px rgba(99, 102, 241, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 30,
            fontWeight: 900,
            color: '#ffffff',
          }}
        >
          K
        </div>
        <h1
          style={{
            margin: 0,
            fontSize: 'clamp(28px, 5vw, 44px)',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: '#ffffff',
          }}
        >
          Kairos
        </h1>
        <p
          style={{
            margin: '12px auto 0',
            maxWidth: 560,
            fontSize: 15,
            lineHeight: 1.65,
            color: '#94a3b8',
          }}
        >
          Ton espace personnel de suivi du temps Prépa synchronisé entre ton PC Windows 11, ton
          téléphone et ta tablette Android — chiffré de bout en bout en AES-256-GCM.
        </p>
      </div>

      {/* Download Cards Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: 20,
          marginBottom: 32,
        }}
      >
        {/* Windows 11 Card */}
        <section
          style={{
            borderRadius: 24,
            padding: 28,
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.09)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 600,
                color: '#a5b4fc',
                marginBottom: 10,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Windows 11 • Natif Rust
            </div>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, color: '#ffffff' }}>
              Application PC (.exe)
            </h2>
            <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
              Suivi précis par application et titre de fenêtre, détection d’inactivité (AFK), icône
              discrète près de l’horloge et synchronisation automatique toutes les 5 min.
            </p>
          </div>

          <div>
            <a
              href={rel.windowsExeUrl}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                width: '100%',
                boxSizing: 'border-box',
                padding: '13px 18px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: 14,
                boxShadow: '0 10px 25px -8px rgba(99, 102, 241, 0.55)',
              }}
            >
              Télécharger pour Windows ({rel.version})
            </a>
            <div style={{ marginTop: 10, fontSize: 11, color: '#64748b', textAlign: 'center' }}>
              Installeur NSIS 64-bit{rel.windowsExeSizeMb ? ` • ${rel.windowsExeSizeMb}` : ''} •
              Mises à jour 1 clic intégrées
            </div>
          </div>
        </section>

        {/* Android Card */}
        <section
          style={{
            borderRadius: 24,
            padding: 28,
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.09)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 600,
                color: '#6ee7b7',
                marginBottom: 10,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              Android • Téléphone & Tablette
            </div>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, color: '#ffffff' }}>
              Application Android (.apk)
            </h2>
            <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: 1.6, color: '#94a3b8' }}>
              Un seul APK pour ton Samsung S21+ et ta Galaxy Tab S7+. Collecte native économe en
              batterie, appairage instantané par QR code et rapports Prépa complets.
            </p>
          </div>

          <div>
            <a
              href={rel.androidApkUrl}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                width: '100%',
                boxSizing: 'border-box',
                padding: '13px 18px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, #059669, #0d9488)',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: 14,
                boxShadow: '0 10px 25px -8px rgba(16, 185, 129, 0.45)',
              }}
            >
              Télécharger l’APK Android ({rel.version})
            </a>
            <div style={{ marginTop: 10, fontSize: 11, color: '#64748b', textAlign: 'center' }}>
              Android 8+ (One UI){rel.androidApkSizeMb ? ` • ${rel.androidApkSizeMb}` : ''} • Auto-update
              intégré
            </div>
          </div>
        </section>
      </div>

      {/* Quick 3-step Setup Strip */}
      <section
        style={{
          borderRadius: 24,
          padding: '22px 26px',
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: '#cbd5e1',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            marginBottom: 14,
          }}
        >
          Mise en route rapide (S21+ & Tab S7+)
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 16,
            fontSize: 13,
            lineHeight: 1.55,
            color: '#94a3b8',
          }}
        >
          <div>
            <strong style={{ color: '#e2e8f0' }}>1. Installe l’APK</strong>
            <br />
            Si Play Protect affiche un avertissement (app perso hors Store), touche{' '}
            <em>Plus de détails → Installer quand même</em>.
          </div>
          <div>
            <strong style={{ color: '#e2e8f0' }}>2. Scanne le QR Code du PC</strong>
            <br />
            Dans Kairos PC (<em>Appareils & MàJ</em>), génère un QR code et pointe l’appareil photo
            Samsung → <em>Ouvrir avec Kairos</em>.
          </div>
          <div>
            <strong style={{ color: '#e2e8f0' }}>3. Active les 2 réglages One UI</strong>
            <br />
            Autorise <em>Accès aux données d’utilisation</em> et mets la batterie sur{' '}
            <em>Non restreinte</em>.
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer
        style={{
          marginTop: 28,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          fontSize: 12,
          color: '#64748b',
        }}
      >
        <span>
          Kairos {rel.version}
          {rel.publishedDate ? ` · Publié le ${rel.publishedDate}` : ''}
        </span>
        <div style={{ display: 'flex', gap: 16 }}>
          <a href="/api/health" style={{ color: '#94a3b8', textDecoration: 'none' }}>
            Statut API
          </a>
          <a href={rel.releaseUrl} style={{ color: '#94a3b8', textDecoration: 'none' }}>
            Toutes les versions (GitHub)
          </a>
        </div>
      </footer>
    </main>
  );
}
