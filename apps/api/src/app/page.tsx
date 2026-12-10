export const revalidate = 180;

interface GhAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface GhRelease {
  tag_name: string;
  html_url: string;
  assets: GhAsset[];
}

interface ReleaseSummary {
  version: string;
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
    version: 'v0.3.0',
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

function WindowsLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 5.55 10.94 4.5v7.07H3V5.55Zm8.94-1.19L21 3v8.57h-9.06V4.36ZM3 12.43h7.94v7.07L3 18.45v-6.02Zm8.94 0H21V21l-9.06-1.36v-7.21Z" />
    </svg>
  );
}

function AndroidLogo() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.523 15.341a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm-11.046 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.136 8.95C15.6 8.25 13.86 7.86 12 7.86c-1.86 0-3.6.39-5.136 1.09L4.84 5.446a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.76h24c-.344-4.102-2.688-7.574-6.118-9.439Z" />
    </svg>
  );
}

function GitHubLogo() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11.03 11.03 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.07.79 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

function DownloadArrow() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ color: '#71717a', flexShrink: 0 }}
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

export default async function HomePage() {
  const rel = await fetchLatestRelease();

  return (
    <main style={{ width: '100%', maxWidth: 420, padding: '24px 20px' }}>
      {/* Clean Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: '#fafafa',
              color: '#09090b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            K
          </div>
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>Kairos</span>
        </div>
        <span
          style={{
            fontSize: 12,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            color: '#a1a1aa',
            padding: '3px 8px',
            borderRadius: 6,
            background: '#18181b',
            border: '1px solid #27272a',
          }}
        >
          {rel.version}
        </span>
      </div>

      {/* Direct Download Buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <a href={rel.windowsExeUrl} className="dl-btn">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ color: '#e4e4e7', display: 'flex' }}>
              <WindowsLogo />
            </span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
                Télécharger pour Windows
              </div>
              <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                Windows 11 (.exe){rel.windowsExeSizeMb ? ` · ${rel.windowsExeSizeMb}` : ''}
              </div>
            </div>
          </div>
          <DownloadArrow />
        </a>

        <a href={rel.androidApkUrl} className="dl-btn">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ color: '#e4e4e7', display: 'flex' }}>
              <AndroidLogo />
            </span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#fafafa' }}>
                Télécharger pour Android
              </div>
              <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
                Android (.apk){rel.androidApkSizeMb ? ` · ${rel.androidApkSizeMb}` : ''}
              </div>
            </div>
          </div>
          <DownloadArrow />
        </a>
      </div>

      {/* Minimal Footer */}
      <footer
        style={{
          marginTop: 22,
          paddingTop: 16,
          borderTop: '1px solid #18181b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <a href="/api/health" className="meta-link">
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#22c55e',
              display: 'inline-block',
            }}
          />
          Statut API
        </a>

        <a href={rel.releaseUrl} className="meta-link">
          <GitHubLogo />
          <span>{rel.version}</span>
        </a>
      </footer>
    </main>
  );
}
