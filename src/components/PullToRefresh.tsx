'use client';

import { useEffect, useRef, useState } from 'react';
import { Preloader } from 'konsta/react';

const TRIGGER = 64; // px of pull (after damping) that starts a refresh
const MAX = 96;

/** Pull down at the top of a page to reload. Put it anywhere inside a Konsta <Page>: it listens on
 *  that page's scroll area. The page itself does not bounce (globals.css), so the navbar stays put
 *  and only this spinner moves. */
export default function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> | void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const cb = useRef(onRefresh);
  cb.current = onRefresh;

  useEffect(() => {
    const page = ref.current?.closest('.k-page') as HTMLElement | null;
    if (!page) return;
    let start: number | null = null;
    let dist = 0;
    let running = false;
    const down = (e: TouchEvent) => { start = page.scrollTop <= 0 && !running ? e.touches[0].clientY : null; dist = 0; };
    const move = (e: TouchEvent) => {
      if (start == null) return;
      const dy = e.touches[0].clientY - start;
      if (dy <= 0 || page.scrollTop > 0) { dist = 0; setPull(0); return; }
      dist = Math.min(MAX, dy * 0.5);
      setPull(dist);
    };
    const up = async () => {
      if (start == null) return;
      start = null;
      if (dist < TRIGGER) { setPull(0); return; }
      running = true;
      setBusy(true);
      setPull(TRIGGER);
      try { await cb.current(); } finally {
        running = false;
        setBusy(false);
        setPull(0);
      }
    };
    page.addEventListener('touchstart', down, { passive: true });
    page.addEventListener('touchmove', move, { passive: true });
    page.addEventListener('touchend', up);
    page.addEventListener('touchcancel', up);
    return () => {
      page.removeEventListener('touchstart', down);
      page.removeEventListener('touchmove', move);
      page.removeEventListener('touchend', up);
      page.removeEventListener('touchcancel', up);
    };
  }, []);

  const shown = pull > 0 || busy;
  return (
    <div ref={ref} aria-hidden={!busy} role={busy ? 'status' : undefined}
      className="pointer-events-none fixed left-0 right-0 z-30 flex justify-center"
      style={{ top: 'calc(env(safe-area-inset-top) + 56px)', transform: `translateY(${pull - 40}px)`, opacity: shown ? Math.min(1, pull / TRIGGER) : 0,
        transition: start0(pull, busy) ? 'transform .2s, opacity .2s' : 'none' }}>
      <span className="w-9 h-9 rounded-full bg-white dark:bg-ios-dark-surface-1 shadow-md grid place-items-center">
        {/* Konsta's spinner while loading; the arrow only follows the finger (Konsta has no pull indicator). */}
        {busy ? <Preloader className="!w-5 !h-5" /> : (
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-primary" style={{ transform: `rotate(${(pull / TRIGGER) * 270}deg)` }}
            fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4h-4" />
          </svg>
        )}
      </span>
      {busy && <span className="sr-only">Đang tải lại</span>}
    </div>
  );
}

// Animate only when springing back or settling into the refreshing position, not while the finger drags.
const start0 = (pull: number, busy: boolean) => busy || pull === 0;
