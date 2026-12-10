import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kairos — Suivi du Temps Multi-Appareils (E2EE)',
  description:
    'Télécharge Kairos pour Windows 11 et Android (Samsung S21+ / Tab S7+). Suivi du temps personnel chiffré de bout en bout.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          fontFamily:
            'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          backgroundColor: '#070a12',
          color: '#f1f5f9',
          minHeight: '100vh',
          backgroundImage:
            'radial-gradient(60% 45% at 18% 0%, rgba(99, 102, 241, 0.18), transparent 70%), radial-gradient(50% 40% at 85% 10%, rgba(14, 165, 233, 0.13), transparent 70%)',
        }}
      >
        {children}
      </body>
    </html>
  );
}
