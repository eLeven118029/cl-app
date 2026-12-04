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

// Where a link was opened. In-app browsers first: their UA also says Safari / Chrome.
const WHERE: [RegExp, string][] = [
  [/Zalo/i, 'trong Zalo'], [/Messenger|Orca-Android/, 'trong Messenger'], [/FBAN|FBAV|FB_IAB/, 'trong Facebook'],
  [/Instagram/, 'trong Instagram'], [/Line\//, 'trong Line'], [/coc_coc|CocCoc/i, 'Cốc Cốc'], [/SamsungBrowser/, 'Samsung Internet'],
  [/EdgiOS|Edg\//, 'Edge'], [/FxiOS|Firefox/, 'Firefox'], [/CriOS|Chrome/, 'Chrome'], [/Safari/, 'Safari'],
];

/** "iPhone · trong Zalo", "Android SM-A536E · Chrome": kept with each link open so the host tells devices apart. */
export function openLabel(ua = navigator.userAgent, installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches) {
  const d = deviceLabel(ua);
  // Android Chrome now hides the model and sends "K".
  const dev = isAndroid(ua) && !/^Android$/.test(d) ? (d === 'K' ? 'Android' : `Android ${d}`) : d;
  const app = WHERE.find(([re]) => re.test(ua))?.[1];
  const where = app?.startsWith('trong') ? app : installed ? 'app CL' : app;
  return where ? `${dev} · ${where}` : dev;
}

export type LinkViewer = { label: string; first_at: string; last_at: string; opens: number; me: boolean; member: string | null; guest: string | null };

/** "21:30" today, "Hôm qua 20:05", "03/12 20:05". */
export function fmtSeen(iso: string, now = new Date()) {
  const d = new Date(iso);
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return t;
  if (d.toDateString() === y.toDateString()) return `Hôm qua ${t}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${t}`;
}

/** Rows for the "who opened" list: a name for each browser (unknown ones numbered by first open), newest
 *  open first, the viewer's own browsers last. `rows` come ordered by first open. */
export function viewerRows(rows: LinkViewer[]) {
  let n = 0;
  const named = rows.map((r) => ({
    ...r, name: r.me ? 'Bạn' : r.member ?? (r.guest ? `${r.guest} (khách)` : `Chưa rõ tên ${++n}`),
  }));
  return named.sort((a, b) => Number(a.me) - Number(b.me) || b.last_at.localeCompare(a.last_at));
}
