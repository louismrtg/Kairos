import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kairos',
  description: 'Télécharger Kairos pour Windows et Android.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <style>{`
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: #09090b;
            color: #fafafa;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            -webkit-font-smoothing: antialiased;
          }
          .dl-btn {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 14px;
            width: 100%;
            padding: 15px 18px;
            border-radius: 12px;
            background: #111113;
            border: 1px solid #27272a;
            color: #fafafa;
            text-decoration: none;
            transition: background 140ms ease, border-color 140ms ease, transform 140ms ease;
          }
          .dl-btn:hover {
            background: #18181b;
            border-color: #3f3f46;
            transform: translateY(-1px);
          }
          .meta-link {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #a1a1aa;
            text-decoration: none;
            font-size: 13px;
            transition: color 140ms ease;
          }
          .meta-link:hover {
            color: #fafafa;
          }
        `}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
