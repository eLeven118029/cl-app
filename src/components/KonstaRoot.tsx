'use client';

import { App } from 'konsta/react';
import { createContext, useContext, useEffect, useState } from 'react';
import { isAndroid } from '@/lib/device';
import { AppProvider } from '@/lib/app-context';
import { useBusy } from '@/lib/busy';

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
      <BusySpinner />
    </PlatformCtx.Provider>
  );
}

/** Small spinner at the top while something is being saved, so a tap never looks like it did nothing. */
function BusySpinner() {
  const busy = useBusy();
  return (
    <div aria-hidden className={`fixed z-[100] left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+8px)] pointer-events-none transition-opacity ${busy ? 'opacity-100' : 'opacity-0'}`}>
      <span className="glass flex items-center gap-2 h-9 pl-3 pr-4 rounded-full text-[15px] font-medium">
        <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin motion-reduce:animate-none" />
        {busy ? 'Đang lưu' : ''}
      </span>
    </div>
  );
}
