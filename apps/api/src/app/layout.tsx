import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kairos Sync API',
  description: 'Serveur de synchronisation chiffré de bout en bout (E2EE) pour Kairos.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          backgroundColor: '#0b0f19',
          color: '#e2e8f0',
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {children}
      </body>
    </html>
  );
}
