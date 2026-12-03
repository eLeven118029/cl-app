import { useEffect, useState, useSyncExternalStore } from 'react';

// Counts requests that save something (Supabase writes and write RPCs), so one small spinner can show
// for every button that waits on the network, without each button keeping its own "saving" state.
let n = 0;
const subs = new Set<() => void>();
const set = (d: number) => { n += d; subs.forEach((f) => f()); };
const READS = /\/rpc\/(public_session|public_poll|play_board|invite_info|invite_preview|link_open|ai_take_turn)\b/;

export const trackedFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const saves = method !== 'GET' && method !== 'HEAD' && /\/(rest|storage)\/v1\//.test(url) && !READS.test(url);
  if (!saves) return fetch(input, init);
  set(1);
  try { return await fetch(input, init); } finally { set(-1); }
};

/** True while something is being saved for more than `delay` ms (quick saves show nothing). */
export function useBusy(delay = 250) {
  const busy = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => n > 0, () => false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) return setShown(false);
    const t = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(t);
  }, [busy, delay]);
  return shown;
}
