'use client';

import { App } from 'konsta/react';
import { useEffect, useState } from 'react';
import { isAndroid } from '@/lib/device';
import { AppProvider } from '@/lib/app-context';

/** iPhone gets iOS look, Android gets Material look. */
export default function KonstaRoot({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'ios' | 'material'>('ios');
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (isAndroid()) setTheme('material');
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      setDark(mq.matches);
      document.documentElement.classList.toggle('dark', mq.matches);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return (
    <App theme={theme} dark={dark} safeAreas>
      <AppProvider>{children}</AppProvider>
    </App>
  );
}
