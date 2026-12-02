import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import KonstaRoot from '@/components/KonstaRoot';
import './globals.css';

// Apple devices use SF Pro via -apple-system; everything else gets Inter, the closest match.
const inter = Inter({ subsets: ['latin', 'vietnamese'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: 'CL',
  description: 'Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.',
  appleWebApp: { capable: true, title: 'CL', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.variable} suppressHydrationWarning>
      <body>
        <KonstaRoot>{children}</KonstaRoot>
      </body>
    </html>
  );
}
