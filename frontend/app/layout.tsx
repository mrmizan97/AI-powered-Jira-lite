import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Flowboard',
  description: 'Multi-tenant project tracker with realtime and AI',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
