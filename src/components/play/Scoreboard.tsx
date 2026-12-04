'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Confirm } from '@/components/Sections';
import { IconEllipsis } from '@/components/Icons';
import { setWinner } from '@/lib/play';

/** Full-screen landscape scoreboard for one court. Tap anywhere on a team's half for +1; each change
 *  is saved at once so every open court screen (guests too) sees it. Read-only for people who may not score. */
export default function Scoreboard({ court, teamA, teamB, names, score, canScore, onScore, onFinish, onClose }: {
  court: string; teamA: string; teamB: string; names: [string, string];
  score: [number, number]; canScore: boolean;
  onScore: (a: number, b: number) => void; onFinish: (a: number, b: number) => Promise<string | null>; onClose: () => void;
}) {
  const [s, setS] = useState(score);
  const [ask, setAsk] = useState<null | 'reset' | 'finish'>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const local = useRef(0);
  const cur = useRef(score); // latest score, so quick taps in a row each add to the one before
  // Follow the live score from other phones, unless this phone just tapped (its own save is on the way).
  useEffect(() => { if (Date.now() - local.current > 1500) { cur.current = score; setS(score); } }, [score]);

  // Landscape + screen on while watching. Android honours the lock in full screen; iPhone shows a hint.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const el = document.documentElement;
    el.classList.add('scoreboard');
    (async () => {
      try { await el.requestFullscreen?.(); } catch {}
      try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch {}
      try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request('screen') ?? null; } catch {}
    })();
    return () => {
      el.classList.remove('scoreboard');
      lock?.release().catch(() => {});
      try { screen.orientation.unlock?.(); } catch {}
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const set = (a: number, b: number) => {
    local.current = Date.now();
    setErr('');
    cur.current = [a, b];
    setS([a, b]);
    onScore(a, b);
  };
  const add = (i: 0 | 1, d: number) => { const [a, b] = cur.current; set(Math.max(a + (i ? 0 : d), 0), Math.max(b + (i ? d : 0), 0)); };
  const finish = async () => {
    setBusy(true);
    const e = await onFinish(s[0], s[1]);
    setBusy(false);
    if (e) setErr(e);
  };
  const askFinish = () => (s[0] === s[1] ? setErr('Tỉ số đang hòa. Chỉnh lại trước khi xong set.') : setAsk('finish'));
  const won = setWinner(s[0], s[1]);
  const lead = s[0] > s[1] ? teamA : teamB;
  const hi = Math.max(...s), lo = Math.min(...s);

  const side = (i: 0 | 1) => (
    <div style={{ containerType: 'size' }} className={`relative flex-1 min-w-0 min-h-0 ${i ? 'bg-[#0f4a37]' : 'bg-[#0b3d2e]'}`}>
      <button type="button" disabled={!canScore} aria-label={`Thêm 1 điểm ${i ? teamB : teamA}`} onClick={() => add(i, 1)}
        className="absolute inset-0 flex flex-col items-center justify-center px-4 active:bg-white/10 disabled:active:bg-transparent">
        <span className="text-[clamp(17px,7cqh,30px)] font-bold">{i ? teamB : teamA}</span>
        <span className="max-w-full truncate text-[clamp(13px,5cqh,20px)] text-white/75">{names[i]}</span>
        <span className="mt-[2cqh] tabular font-bold leading-none text-[min(55cqh,42cqw)]" aria-live="polite">{s[i]}</span>
        {canScore && <span className="mt-[2cqh] text-[13px] text-white/60">Chạm để +1</span>}
      </button>
      {canScore && (
        <button type="button" aria-label={`Bớt 1 điểm ${i ? teamB : teamA}`} onClick={() => add(i, -1)}
          className={`absolute bottom-3 ${i ? 'right-3' : 'left-3'} w-14 h-14 rounded-full bg-white/15 text-[20px] font-semibold active:bg-white/30`}>−1</button>
      )}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 bg-[#0b3d2e] text-white flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center px-2 h-14 shrink-0">
        <button type="button" onClick={onClose} className="justify-self-start h-11 px-3 text-[17px] active:opacity-50">Đóng</button>
        <div className="text-center leading-tight">
          <p className="text-[17px] font-semibold">{court}</p>
          <p className="text-[13px] text-white/70">Đến 21 · tối đa 30</p>
        </div>
        {canScore ? (
          <button type="button" aria-label="Thêm tuỳ chọn" aria-expanded={more} onClick={() => setMore(!more)}
            className="justify-self-end w-11 h-11 rounded-full grid place-items-center active:bg-white/15"><IconEllipsis /></button>
        ) : <span />}
        {more && <button type="button" aria-label="Đóng tuỳ chọn" onClick={() => setMore(false)} className="fixed inset-0 z-10 cursor-default" />}
        {more && (
          <div className="absolute right-2 top-12 z-20 w-48 rounded-xl bg-white text-black shadow-xl overflow-hidden">
            <button type="button" onClick={() => { setMore(false); setAsk('reset'); }} className="w-full h-12 px-4 text-left text-[17px] text-red-600 active:bg-black/5">Về 0–0</button>
          </div>
        )}
      </div>
      <p className="portrait:block landscape:hidden pb-1 text-center text-[13px] text-white/70">Xoay ngang điện thoại để xem to hơn</p>
      <div className="flex-1 min-h-0 flex portrait:flex-col landscape:flex-row">
        {side(0)}
        {side(1)}
      </div>
      {err && <p role="alert" className="pt-2 text-center text-[15px] text-amber-300">{err}</p>}
      {canScore && (
        <div className="flex items-center gap-3 px-4 py-3 shrink-0">
          {won !== null && <p className="flex-1 text-[17px] font-semibold">{won ? teamB : teamA} thắng {hi}–{lo}</p>}
          <button type="button" disabled={busy} onClick={askFinish}
            className={`h-12 px-8 rounded-full text-[17px] font-semibold active:opacity-60 disabled:opacity-50 ${won !== null ? 'bg-amber-300 text-black' : 'flex-1 bg-white text-[#0b3d2e]'}`}>
            Xong set
          </button>
        </div>
      )}
      <Confirm opened={ask === 'reset'} onClose={() => setAsk(null)} danger title="Về 0–0?" text="Tỉ số set này về lại 0–0." confirmLabel="Về 0–0" onConfirm={() => set(0, 0)} />
      <Confirm opened={ask === 'finish'} onClose={() => setAsk(null)} title={`${lead} thắng ${hi}–${lo}?`} cancelLabel="Đánh tiếp" confirmLabel="Xong set"
        text={`${won === null ? 'Chưa đội nào đủ 21 điểm. ' : ''}Sân này sẽ gọi trận tiếp theo.`} onConfirm={finish} />
    </div>,
    document.getElementById('app-root') ?? document.body,
  );
}
