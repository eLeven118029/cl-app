'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AiNote, FieldError, Footnote, SectionTitle, TimeSelect } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import { IconCheck } from '@/components/Icons';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { fmtDate, fromHHMM, PARTS, toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const next14 = () => Array.from({ length: 14 }, (_, i) => iso(new Date(Date.now() + i * 864e5)));
// Where each part sits among exact times, so a day's options read in time order.
const PART_AT: Record<string, number> = { sang: 360, chieu: 840, toi: 1140 };
type Time = { start: string; end: string };

const chip = (on: boolean) => `h-11 rounded-xl text-[15px] font-medium active:opacity-60 ${on ? 'bg-primary text-white' : 'bg-black/[0.06] text-black'}`;

/** Schedule poll: pick days; each day is voted whole, by part (sáng/chiều/tối) or at exact times. No court needed. */
export default function NewPoll() {
  const { team, user } = useApp();
  const router = useRouter();
  const [ai] = useState(() => takeDraft('poll'));
  const [title, setTitle] = useState(ai?.title || 'Tuần này đánh ngày nào?');
  // The day list covers the next 14 days; an AI date outside it is dropped.
  const aiDays = (ai?.days ?? []).filter((d) => next14().includes(d.date));
  const [days, setDays] = useState<string[]>(() => aiDays.map((d) => d.date).sort());
  const [parts, setParts] = useState<Record<string, string[]>>(() => Object.fromEntries(aiDays.map((d) => [d.date, d.parts ?? []])));
  const [times, setTimes] = useState<Record<string, Time[]>>(() => Object.fromEntries(aiDays.map((d) => [d.date, d.times ?? []])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const toggleDay = (d: string) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  const partsOf = (d: string) => parts[d] ?? [];
  const timesOf = (d: string) => times[d] ?? [];
  const wholeDay = (d: string) => { setParts({ ...parts, [d]: [] }); setTimes({ ...times, [d]: [] }); };
  const togglePart = (d: string, p: string) => setParts({ ...parts, [d]: partsOf(d).includes(p) ? partsOf(d).filter((x) => x !== p) : [...partsOf(d), p] });
  const addTime = (d: string) => {
    const last = timesOf(d).at(-1);
    const start = last ? Math.min(fromHHMM(last.end), 22 * 60) : 19 * 60;
    setTimes({ ...times, [d]: [...timesOf(d), { start: toHHMM(start), end: toHHMM(Math.min(start + 120, 24 * 60)) }] });
  };
  const setTime = (d: string, i: number, t: Time) => setTimes({ ...times, [d]: timesOf(d).map((x, j) => (j === i ? t : x)) });
  const dropTime = (d: string, i: number) => setTimes({ ...times, [d]: timesOf(d).filter((_, j) => j !== i) });
  const badTime = days.some((d) => timesOf(d).some((t) => fromHHMM(t.end) <= fromHHMM(t.start)));

  const create = async () => {
    if (badTime) return setErr('Có khung giờ kết thúc trước giờ bắt đầu.');
    setBusy(true);
    setErr('');
    const { data: p, error } = await supabase.from('polls').insert({ team_id: team!.id, title: title.trim(), created_by: user!.id }).select().single();
    if (error || !p) { setErr('Không tạo được vote, thử lại nhé.'); setBusy(false); return; }
    type Opt = { poll_id: string; day: string; part: string | null; sort: number; start_min?: number; end_min?: number };
    const options = days.flatMap((day): Opt[] => {
      const exact = [...new Map(timesOf(day).map((t) => [`${t.start}-${t.end}`, t])).values()]
        .map((t) => ({ part: null, start_min: fromHHMM(t.start), end_min: fromHHMM(t.end), at: fromHHMM(t.start) }));
      const all = [...partsOf(day).map((part) => ({ part, at: PART_AT[part] })), ...exact].sort((a, b) => a.at - b.at);
      if (!all.length) return [{ poll_id: p.id, day, part: null, sort: 0 }];
      return all.map((o, i) => ({ part: o.part, ...('start_min' in o ? { start_min: o.start_min, end_min: o.end_min } : {}), poll_id: p.id, day, sort: i }));
    });
    const { error: e2 } = await supabase.from('poll_options').insert(options);
    if (e2) {
      await supabase.from('polls').delete().eq('id', p.id); // no half-made poll left behind
      setErr('Không lưu được các ngày, thử lại nhé.');
      setBusy(false);
      return;
    }
    await logAction(team!.id, null, 'poll_create', { title: p.title });
    router.replace(`/v/${p.public_token}?new=1`);
  };

  return (
    <Page className="pb-10">
      <Navbar title="Vote lịch" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy || !days.length || !title.trim()} onClick={create}>Tạo</GlassButton>} />
      {ai && <AiNote verb="Tạo" />}
      <List strong inset>
        <ListInput label="Câu hỏi" value={title} onChange={(e) => setTitle(e.target.value)} />
      </List>
      <FieldError>{err}</FieldError>
      <SectionTitle>Chọn các ngày</SectionTitle>
      <Footnote under="title">Mỗi ngày vote cả ngày, hoặc chọn buổi, giờ cụ thể.</Footnote>
      <List strong inset className="!mt-0">
        {next14().map((d) => {
          const on = days.includes(d);
          const whole = !partsOf(d).length && !timesOf(d).length;
          return (
            <li key={d} className="px-4 [&:not(:first-child)]:border-t border-black/10">
              <button type="button" onClick={() => toggleDay(d)} aria-pressed={on} className="w-full min-h-11 py-2.5 flex items-center justify-between text-left text-[17px] active:opacity-60">
                {fmtDate(d)}
                {on && <IconCheck className="w-5 h-5 text-primary" />}
              </button>
              {on && (
                <div className="pb-3 space-y-2">
                  <div role="group" aria-label={`Buổi vote ${fmtDate(d)}`} className="grid grid-cols-4 gap-2">
                    <button type="button" aria-pressed={whole} onClick={() => wholeDay(d)} className={chip(whole)}>Cả ngày</button>
                    {Object.entries(PARTS).map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={partsOf(d).includes(k)} onClick={() => togglePart(d, k)} className={chip(partsOf(d).includes(k))}>{label}</button>
                    ))}
                  </div>
                  {timesOf(d).map((t, i) => {
                    const bad = fromHHMM(t.end) <= fromHHMM(t.start);
                    return (
                      <div key={i} className="flex items-center gap-2">
                        <TimeSelect label={`Giờ bắt đầu ${i + 1}, ${fmtDate(d)}`} value={t.start} onChange={(v) => setTime(d, i, { ...t, start: v })} className="flex-1 h-11" />
                        <span className="text-black/60">–</span>
                        <TimeSelect label={`Giờ kết thúc ${i + 1}, ${fmtDate(d)}`} value={t.end} onChange={(v) => setTime(d, i, { ...t, end: v })} className={`flex-1 h-11 ${bad ? '!text-red-700' : ''}`} />
                        <button type="button" onClick={() => dropTime(d, i)} className="h-11 px-3 text-[15px] text-red-700 active:opacity-60">Bỏ</button>
                      </div>
                    );
                  })}
                  <button type="button" onClick={() => addTime(d)} className="h-11 text-[15px] font-medium text-primary active:opacity-60">+ Giờ cụ thể</button>
                </div>
              )}
            </li>
          );
        })}
      </List>
      <Footnote>Chưa cần chọn sân. Chốt được ngày đông người rồi mới đi đặt sân.</Footnote>
    </Page>
  );
}
