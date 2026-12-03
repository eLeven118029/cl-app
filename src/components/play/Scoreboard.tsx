'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Confirm } from '@/components/Sections';

/** Full-screen landscape scoreboard for one court. Each +/- is saved at once so every open court
 *  screen (guests too) sees the score move. Read-only for people who may not score. */
export default function Scoreboard({ court, teamA, teamB, names, score, canScore, onScore, onFinish, onClose }: {
  court: string; teamA: string; teamB: string; names: [string, string];
  score: [number, number]; canScore: boolean;
  onScore: (a: number, b: number) => void; onFinish: (a: number, b: number) => Promise<string | null>; onClose: () => void;
}) {
  const [s, setS] = useState(score);
  const [ask, setAsk] = useState<null | 'reset' | 'finish'>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const local = useRef(0);
  // Follow the live score from other phones, unless this phone just tapped (its own save is on the way).
  useEffect(() => { if (Date.now() - local.current > 1500) setS(score); }, [score]);

  // Landscape + screen on while watching. Android honours the lock in full screen; iPhone shows a hint.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const el = document.documentElement;
    (async () => {
      try { await el.requestFullscreen?.(); } catch {}
      try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch {}
      try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request('screen') ?? null; } catch {}
    })();
    return () => {
      lock?.release().catch(() => {});
      try { screen.orientation.unlock?.(); } catch {}
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const set = (a: number, b: number) => {
    local.current = Date.now();
    setS([a, b]);
    onScore(a, b);
  };
  const finish = async () => {
    if (s[0] === s[1]) return setErr('Tỉ số đang hòa. Chỉnh lại trước khi kết thúc.');
    setBusy(true);
    const e = await onFinish(s[0], s[1]);
    setBusy(false);
    if (e) setErr(e);
  };

  const side = (i: 0 | 1) => (
    <div className="@container flex-1 min-w-0 flex flex-col items-center justify-center gap-2 px-3">
      <p className="text-[clamp(18px,4vmin,28px)] font-bold text-white/90">{i ? teamB : teamA}</p>
      <p className="text-[clamp(14px,3vmin,20px)] text-white/70 text-center truncate max-w-full">{names[i]}</p>
      {/* Number on top, buttons under it: never overlap however narrow the side is. + is the big one. */}
      <span className="tabular font-bold text-white leading-none text-[clamp(64px,min(26vmin,40cqw),200px)]" aria-live="polite">{s[i]}</span>
      {canScore && (
        <div className="flex items-center gap-3">
          <Big small label={`Bớt 1 điểm ${i ? teamB : teamA}`} onClick={() => set(i ? s[0] : Math.max(s[0] - 1, 0), i ? Math.max(s[1] - 1, 0) : s[1])}>−</Big>
          <Big label={`Thêm 1 điểm ${i ? teamB : teamA}`} onClick={() => set(i ? s[0] : s[0] + 1, i ? s[1] + 1 : s[1])}>+</Big>
        </div>
      )}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 bg-[#0b3d2e] text-white flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="flex items-center justify-between px-3 h-12 shrink-0">
        <button type="button" onClick={onClose} className="h-11 px-3 text-[17px] text-white/90 active:opacity-50">Đóng</button>
        <p className="text-[17px] font-semibold">{court}</p>
        <span className="w-16" />
      </div>
      <p className="portrait:block landscape:hidden text-center text-[13px] text-white/60">Xoay ngang điện thoại để xem to hơn</p>
      <div className="flex-1 min-h-0 flex portrait:flex-col landscape:flex-row items-stretch">
        {side(0)}
        <div className="portrait:h-px portrait:mx-8 landscape:w-px landscape:my-8 bg-white/20" />
        {side(1)}
      </div>
      {err && <p role="alert" className="text-center text-[15px] text-amber-300">{err}</p>}
      {canScore && (
        <div className="flex gap-3 px-4 py-3 shrink-0">
          <button type="button" onClick={() => setAsk('reset')} className="flex-1 h-12 rounded-full bg-white/15 text-[17px] font-semibold active:opacity-60">Đấu lại</button>
          <button type="button" disabled={busy} onClick={() => setAsk('finish')} className="flex-1 h-12 rounded-full bg-white text-[#0b3d2e] text-[17px] font-semibold active:opacity-60 disabled:opacity-50">Kết thúc trận</button>
        </div>
      )}
      <Confirm opened={ask === 'reset'} onClose={() => setAsk(null)} title="Đấu lại từ 0–0?" confirmLabel="Đấu lại" onConfirm={() => { setErr(''); set(0, 0); }} />
      <Confirm opened={ask === 'finish'} onClose={() => setAsk(null)} title="Kết thúc set?" confirmLabel="Kết thúc"
        text={`${teamA} ${s[0]} – ${s[1]} ${teamB}. Sân này sẽ gọi trận tiếp theo.`} onConfirm={finish} />
    </div>,
    document.getElementById('app-root') ?? document.body,
  );
}

function Big({ children, onClick, label, small }: { children: React.ReactNode; onClick: () => void; label: string; small?: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className={`rounded-full font-semibold leading-none active:bg-white/30 ${small
        ? 'w-12 h-12 bg-white/10 text-[28px]'
        : 'w-[clamp(64px,16vmin,96px)] h-[clamp(64px,16vmin,96px)] bg-white/20 text-[clamp(32px,9vmin,52px)]'}`}>
      {children}
    </button>
  );
}
