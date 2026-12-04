// Phone notifications (Web Push). The private half of this key lives only in Vercel (VAPID_PRIVATE_KEY).
import { iosVersion, isInAppBrowser, isIos, isStandalone, pushCase, type PushState } from './platform';
export type { PushState } from './platform';
import { supabase } from './supabase';
import { VAPID_PUBLIC_KEY } from './vapid';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = () => navigator.serviceWorker.register('/sw.js');

export async function pushState(): Promise<PushState> {
  const ok = supported();
  const sub = ok ? await (await registration()).pushManager.getSubscription() : null;
  return pushCase({ inApp: isInAppBrowser(), ios: isIos(), iosVer: iosVersion(), standalone: isStandalone(), supported: ok,
    permission: ok ? Notification.permission : 'default', subscribed: !!sub });
}

const b64 = (s: string) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Must run from a tap (iPhone refuses otherwise). Returns the new state. */
export async function enablePush(): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return pushState();
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription())
    ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  const { error } = await supabase.rpc('push_subscribe', { p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
  if (error) { await sub.unsubscribe(); throw error; }
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const sub = await (await registration()).pushManager.getSubscription();
  if (sub) {
    await supabase.rpc('push_unsubscribe', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
  return pushState();
}
