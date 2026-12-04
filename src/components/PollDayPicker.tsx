'use client';

import { List } from 'konsta/react';
import { TimeSelect } from '@/components/Sections';
import { IconCheck, IconTrash } from '@/components/Icons';
import { fmtDate, fromHHMM, PARTS, toHHMM } from '@/lib/format';

type Time = { start: string; end: string };
/** One picked day: no parts and no times = the whole day. */
export type DaySel = { parts: string[]; times: Time[] };
export type PollPick = Record<string, DaySel>;

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const next14 = () => Array.from({ length: 14 }, (_, i) => iso(new Date(Date.now() + i * 864e5)));
// Where each part sits among exact times, so a day's options read in time order.
const PART_AT: Record<string, number> = { sang: 360, chieu: 840, toi: 1140 };

export const pickBadTime = (pick: PollPick) => Object.values(pick).some((s) => s.times.some((t) => fromHHMM(t.end) <= fromHHMM(t.start)));

/** The poll options a pick makes, in day then time order (same exact time typed twice counts once). */
export function pickOptions(pick: PollPick) {
  type Opt = { day: string; part: string | null; start_min?: number; end_min?: number };
  return Object.keys(pick).sort().flatMap((day): Opt[] => {
    const { parts, times } = pick[day];
    const exact = [...new Map(times.map((t) => [`${t.start}-${t.end}`, t])).values()]
      .map((t) => ({ at: fromHHMM(t.start), o: { day, part: null, start_min: fromHHMM(t.start), end_min: fromHHMM(t.end) } }));
    const all = [...parts.map((part) => ({ at: PART_AT[part], o: { day, part } })), ...exact].sort((a, b) => a.at - b.at);
    return all.length ? all.map((x) => x.o) : [{ day, part: null }];
  });
}

const chip = (on: boolean) => `h-11 rounded-xl text-[15px] font-medium active:opacity-60 ${on ? 'bg-primary text-white' : 'bg-black/[0.06] text-black'}`;

/** Next 14 days; each picked day is voted whole, by part (sáng/chiều/tối) or at exact times.
 *  `taken`: what a day already has in the poll ("Cả ngày", "Tối", "19:00–21:00"), shown under its date. */
export default function PollDayPicker({ value, onChange, taken }: { value: PollPick; onChange: (v: PollPick) => void; taken?: Record<string, string[]> }) {
  const set = (d: string, s: DaySel) => onChange({ ...value, [d]: s });
  const toggleDay = (d: string) => {
    if (!value[d]) return set(d, { parts: [], times: [] });
    const rest = { ...value };
    delete rest[d];
    onChange(rest);
  };
  const addTime = (d: string, s: DaySel) => {
    const last = s.times.at(-1);
    const start = last ? Math.min(fromHHMM(last.end), 22 * 60) : 19 * 60;
    set(d, { ...s, times: [...s.times, { start: toHHMM(start), end: toHHMM(Math.min(start + 120, 24 * 60)) }] });
  };

  return (
    <List strong inset className="!mt-0">
      {next14().map((d, i) => {
        const s = value[d];
        const whole = !!s && !s.parts.length && !s.times.length;
        return (
          <li key={d} className="px-4 [&:not(:first-child)]:border-t border-black/10">
            <button type="button" onClick={() => toggleDay(d)} aria-pressed={!!s} className="w-full min-h-11 py-2.5 flex items-center gap-3 text-left active:opacity-60">
              <span className={`w-6 h-6 shrink-0 rounded-full grid place-items-center ${s ? 'bg-primary text-white' : 'border-[1.5px] border-black/25'}`}>
                {s && <IconCheck className="w-4 h-4" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[17px]">{i === 0 ? 'Hôm nay · ' : i === 1 ? 'Ngày mai · ' : ''}{fmtDate(d)}</span>
                {taken?.[d] && <span className="block text-[13px] text-black/60">Đã có: {taken[d].join(', ')}</span>}
              </span>
            </button>
            {s && (
              <div className="pb-3 space-y-2">
                <div role="group" aria-label={`Buổi vote ${fmtDate(d)}`} className="grid grid-cols-4 gap-2">
                  <button type="button" aria-pressed={whole} onClick={() => set(d, { parts: [], times: [] })} className={chip(whole)}>Cả ngày</button>
                  {Object.entries(PARTS).map(([k, label]) => {
                    const on = s.parts.includes(k);
                    return <button key={k} type="button" aria-pressed={on} onClick={() => set(d, { ...s, parts: on ? s.parts.filter((x) => x !== k) : [...s.parts, k] })} className={chip(on)}>{label}</button>;
                  })}
                </div>
                {s.times.map((t, i) => {
                  const bad = fromHHMM(t.end) <= fromHHMM(t.start);
                  const put = (x: Time) => set(d, { ...s, times: s.times.map((y, j) => (j === i ? x : y)) });
                  return (
                    <div key={i}>
                    <div className="flex items-center gap-2">
                      <TimeSelect label={`Giờ bắt đầu ${i + 1}, ${fmtDate(d)}`} value={t.start} onChange={(v) => put({ ...t, start: v })} className="flex-1 h-11" />
                      <span className="text-black/60">–</span>
                      <TimeSelect label={`Giờ kết thúc ${i + 1}, ${fmtDate(d)}`} value={t.end} onChange={(v) => put({ ...t, end: v })} className={`flex-1 h-11 ${bad ? '!text-red-700' : ''}`} />
                      <button type="button" aria-label={`Bỏ giờ ${i + 1}, ${fmtDate(d)}`} onClick={() => set(d, { ...s, times: s.times.filter((_, j) => j !== i) })} className="w-11 h-11 -mr-2 grid place-items-center text-red-600 active:opacity-40"><IconTrash className="w-[22px] h-[22px]" /></button>
                    </div>
                    {bad && <p className="pt-1 text-[13px] text-red-700">Giờ kết thúc phải sau giờ bắt đầu.</p>}
                    </div>
                  );
                })}
                <button type="button" onClick={() => addTime(d, s)} className="h-11 text-[15px] font-medium text-primary active:opacity-60">+ Giờ cụ thể</button>
              </div>
            )}
          </li>
        );
      })}
    </List>
  );
}
