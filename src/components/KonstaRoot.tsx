'use client';

import { App, Glass, Preloader } from 'konsta/react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isAndroid } from '@/lib/device';
import { AppProvider } from '@/lib/app-context';
import { useBusy } from '@/lib/busy';
import { applyDark, getStoredTheme, resolveDark, saveTheme } from '@/lib/theme';

type Platform = 'ios' | 'material';
const PlatformCtx = createContext<Platform>('ios');
/** 'ios' on iPhone/desktop, 'material' on Android. Lets components pick the glass (iOS 27) or Material look. */
export const usePlatform = () => useContext(PlatformCtx);

type ThemeMode = { dark: boolean; setDark: (dark: boolean) => void };
const ThemeCtx = createContext<ThemeMode>({ dark: false, setDark: () => {} });
/** Current light/dark state + toggle setter (defaults to device setting until toggled). */
export const useThemeMode = () => useContext(ThemeCtx);

/** iPhone gets iOS look, Android gets Material look. Follows system light/dark until toggled in Settings. */
export default function KonstaRoot({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Platform>('ios');
  const [dark, setDarkState] = useState(false);

  useEffect(() => {
    if (isAndroid()) setTheme('material');
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      const next = resolveDark(getStoredTheme(), mq.matches);
      setDarkState(next);
      applyDark(next);
    };
    sync();
    const onChange = () => { if (!getStoredTheme()) sync(); };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const setDark = useCallback((next: boolean) => {
    saveTheme(next);
    setDarkState(next);
    applyDark(next);
  }, []);

  return (
    <PlatformCtx.Provider value={theme}>
      <ThemeCtx.Provider value={{ dark, setDark }}>
        <App id="app-root" theme={theme} dark={dark} safeAreas>
          <AppProvider>{children}</AppProvider>
          <BusySpinner />
        </App>
      </ThemeCtx.Provider>
    </PlatformCtx.Provider>
  );
}

/** Small spinner at the top while something is being saved, so a tap never looks like it did nothing. */
function BusySpinner() {
  const busy = useBusy();
  return (
    <div aria-hidden className={`fixed z-[100] left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+8px)] pointer-events-none transition-opacity ${busy ? 'opacity-100' : 'opacity-0'}`}>
      <Glass highlight={false} className="flex items-center gap-2 h-9 pl-3 pr-4 rounded-full text-[15px] font-medium">
        <Preloader className="w-4 h-4" />
        {busy ? 'Đang lưu' : ''}
      </Glass>
    </div>
  );
}
