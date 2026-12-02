'use client';

import { App } from 'konsta/react';
import { createContext, useContext, useEffect, useState } from 'react';
import { isAndroid } from '@/lib/device';
import { AppProvider } from '@/lib/app-context';

type Platform = 'ios' | 'material';
const PlatformCtx = createContext<Platform>('ios');
/** 'ios' on iPhone/desktop, 'material' on Android. Lets components pick the glass (iOS 27) or Material look. */
export const usePlatform = () => useContext(PlatformCtx);

/** iPhone gets iOS look, Android gets Material look. Always light mode. */
export default function KonstaRoot({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Platform>('ios');
  useEffect(() => {
    if (isAndroid()) setTheme('material');
  }, []);
  return (
    <PlatformCtx.Provider value={theme}>
      <App id="app-root" theme={theme} dark={false} safeAreas>
        <AppProvider>{children}</AppProvider>
      </App>
    </PlatformCtx.Provider>
  );
}
