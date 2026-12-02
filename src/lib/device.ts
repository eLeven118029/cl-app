// Browser-only helpers about the current device.

const KEY = 'cl.device';

/** Random id kept in this browser so a guest can cancel or claim payment only from the phone they registered on. */
export function guestDeviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** Best-effort device name. Browsers do not reveal the exact iPhone model. */
export function deviceLabel(ua = navigator.userAgent): string {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  const android = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build|\))/);
  if (android) return android[1].trim();
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Máy tính Windows';
  if (/Macintosh/.test(ua)) return 'Máy Mac';
  return 'Thiết bị khác';
}

/** In-app browsers (Zalo, Facebook, Messenger...) where Google blocks sign-in. */
export const isInAppBrowser = (ua = navigator.userAgent) => /Zalo|FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\//i.test(ua);

export const isAndroid = (ua = navigator.userAgent) => /Android/i.test(ua);
