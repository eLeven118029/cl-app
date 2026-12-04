// Installing CL to the home screen (phones only). Android Chromium browsers hand us an install prompt
// (beforeinstallprompt) that we keep for a button; iPhone has none, so it gets written steps.
import { isAndroid, isInAppBrowser, isIos, isStandalone } from './platform';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: PromptEvent | null = null;
let installed = false;
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as PromptEvent; ping(); });
  window.addEventListener('appinstalled', () => { installed = true; deferred = null; ping(); });
}

export const onInstallChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** prompt: one-tap install. ios / android: written steps. inapp: open in a real browser first.
 *  installed: running from the home screen (or just installed). none: nothing to offer (a computer). */
export type InstallKind = 'prompt' | 'ios' | 'android' | 'inapp' | 'installed' | 'none';

export function installCase(o: { standalone: boolean; installed: boolean; inApp: boolean; ios: boolean; android: boolean; prompt: boolean }): InstallKind {
  if (o.standalone || o.installed) return 'installed';
  if (o.inApp) return 'inapp';
  if (o.ios) return 'ios';
  // CL is a phone app: nothing to offer on a computer, even when its browser could install it.
  if (!o.android) return 'none';
  return o.prompt ? 'prompt' : 'android';
}

export const installKind = (): InstallKind => installCase({
  standalone: isStandalone(), installed, inApp: isInAppBrowser(), ios: isIos(), android: isAndroid(), prompt: !!deferred,
});

/** Shows the browser's own install dialog. True when the person accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const ok = (await e.userChoice).outcome === 'accepted';
  if (ok) installed = true;
  ping();
  return ok;
}
