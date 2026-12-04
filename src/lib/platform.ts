// Which phone / browser / mode the app runs in. Shared by notifications and the install guide.
export { isInAppBrowser, isAndroid } from './device';

export const isIos = (ua = navigator.userAgent) => /iPhone|iPad|iPod/.test(ua);

/** iOS version as a number (16.4), or null when not iOS. */
export function iosVersion(ua = navigator.userAgent): number | null {
  const m = ua.match(/OS (\d+)[_.](\d+)/);
  return isIos(ua) && m ? Number(`${m[1]}.${m[2]}`) : null;
}

/** Safari or another browser on iPhone: the Share button sits in a different place. */
export const iosBrowser = (ua = navigator.userAgent): 'safari' | 'chrome' | 'other' =>
  /CriOS|EdgiOS/.test(ua) ? 'chrome' : /FxiOS|OPiOS|GSA\//.test(ua) ? 'other' : 'safari';

/** Opened from the home-screen icon (installed app). */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** on/off: can toggle. ios: iPhone not opened from the home screen. inapp: Zalo/Messenger browser.
 *  denied: blocked in the browser settings. none: this browser has no push. */
export type PushState = 'on' | 'off' | 'ios' | 'inapp' | 'denied' | 'none';


/** Which case applies, from what the browser says. Pure so it can be tested. iPhone push needs iOS 16.4. */
export function pushCase(o: { inApp: boolean; ios: boolean; iosVer?: number | null; standalone: boolean; supported: boolean; permission: string; subscribed: boolean }): PushState {
  if (o.ios && o.iosVer != null && o.iosVer < 16.4) return 'none';
  if (o.inApp) return 'inapp';
  if (o.ios && !o.standalone) return 'ios';
  if (!o.supported) return 'none';
  if (o.permission === 'denied') return 'denied';
  return o.subscribed && o.permission === 'granted' ? 'on' : 'off';
}
