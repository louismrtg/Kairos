export default function HomePage() {
  return (
    <main
      style={{
        maxWidth: 520,
        padding: '2rem',
        borderRadius: 16,
        backgroundColor: '#111827',
        border: '1px solid #1f2937',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 13, letterSpacing: '0.12em', color: '#818cf8', fontWeight: 600 }}>
        KAIROS • E2EE SYNC SERVER
      </div>
      <h1 style={{ margin: '0.75rem 0 0.5rem', fontSize: 24, fontWeight: 700 }}>
        Serveur opérationnel
      </h1>
      <p style={{ margin: 0, color: '#94a3b8', fontSize: 14, lineHeight: 1.6 }}>
        Cet endpoint synchronise les sessions chiffrées (AES-256-GCM) entre tes applications
        Kairos (Windows 11, Samsung S21+ et Tab S7+). Aucune donnée personnelle n&apos;est lisible
        côté serveur.
      </p>
    </main>
  );
}
