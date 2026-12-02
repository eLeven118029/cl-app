'use client';

import { App } from 'konsta/react';
import { useEffect, useState } from 'react';
import { isAndroid } from '@/lib/device';
import { AppProvider } from '@/lib/app-context';

/** iPhone gets iOS look, Android gets Material look. Always light mode. */
export default function KonstaRoot({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'ios' | 'material'>('ios');
  useEffect(() => {
    if (isAndroid()) setTheme('material');
  }, []);
  return (
    <App id="app-root" theme={theme} dark={false} safeAreas>
      <AppProvider>{children}</AppProvider>
    </App>
  );
}
