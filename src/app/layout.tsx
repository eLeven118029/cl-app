import type { Metadata, Viewport } from 'next';
import KonstaRoot from '@/components/KonstaRoot';
import './globals.css';

export const metadata: Metadata = {
  title: 'CL',
  description: 'Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.',
  appleWebApp: { capable: true, title: 'CL', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b7a5a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <KonstaRoot>{children}</KonstaRoot>
      </body>
    </html>
  );
}
