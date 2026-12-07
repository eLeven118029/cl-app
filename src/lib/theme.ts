export type StoredTheme = 'light' | 'dark' | null;

export const THEME_KEY = 'cl.theme';
export const LIGHT_THEME_COLOR = '#efeff4';
export const DARK_THEME_COLOR = '#000000';

/** Inline script run in <head> before paint to avoid a white flash in dark mode. */
export const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('${THEME_KEY}');var d=s==='dark'||(s!=='light'&&matchMedia('(prefers-color-scheme:dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',d?'${DARK_THEME_COLOR}':'${LIGHT_THEME_COLOR}');}catch(e){}})();`;

export function parseStoredTheme(v: string | null | undefined): StoredTheme {
  return v === 'dark' || v === 'light' ? v : null;
}

/** Explicit user choice wins; otherwise follow the device's system theme. */
export function resolveDark(stored: StoredTheme, systemDark: boolean): boolean {
  return stored ? stored === 'dark' : systemDark;
}

export function getStoredTheme(): StoredTheme {
  try {
    return parseStoredTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return null;
  }
}

export function saveTheme(dark: boolean): void {
  try {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  } catch {}
}

export function applyDark(dark: boolean): void {
  if (typeof document === 'undefined') return;
  const r = document.documentElement;
  r.classList.toggle('dark', dark);
  r.style.colorScheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
}
