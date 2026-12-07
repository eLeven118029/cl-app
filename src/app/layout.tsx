import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import KonstaRoot from '@/components/KonstaRoot';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';

// Apple devices use SF Pro via -apple-system; everything else gets Inter, the closest match.
const inter = Inter({ subsets: ['latin', 'vietnamese'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  // Absolute URLs for link previews (og:image).
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000'),
  title: 'CL',
  description: 'Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.',
  appleWebApp: { capable: true, title: 'CL', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#efeff4',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <KonstaRoot>{children}</KonstaRoot>
      </body>
    </html>
  );
}
