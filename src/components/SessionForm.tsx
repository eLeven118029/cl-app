'use client';

import { suggestPrices } from '@/lib/suggest';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Block, List, ListInput, ListItem, Navbar, Page } from 'konsta/react';
import { GlassButton, BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { loadVenues } from '@/lib/venue';
import { autoTitle, fromHHMM, toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';
import type { Member, Venue } from '@/lib/types';
import PickerRow from '@/components/PickerRow';
import VenuePicker from '@/components/VenuePicker';
import { AiNote, FieldError, Footnote, SectionTitle, TimeSelect } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import { IconCheck } from '@/components/Icons';
import CourtsEditor, { draftPrice, toDraft, type CourtDraft } from '@/components/CourtsEditor';

type Voter = { user_id: string | null; guest_name: string | null; guest_device: string | null };

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const today = () => iso(new Date());
/** A week after the last session, moved forward to today or later: teams play the same evening every week. */
const nextSameWeekday = (d: string) => {
  const t = new Date(d + 'T00:00:00');
  do t.setDate(t.getDate() + 7); while (iso(t) < today());
  return iso(t);
};
const LOCKS = [
  { value: 'none', label: 'Đến khi chốt danh sách' },
  { value: '60', label: '1 giờ trước giờ chơi' },
  { value: '180', label: '3 giờ trước giờ chơi' },
  { value: '1440', label: '1 ngày trước giờ chơi' },
] as const;

/** Create a session, or (editId) change one: same form, without the courts (edited in "Sửa sân"). */
export function NewSession({ editId }: { editId?: string }) {
  const { team, user, profile } = useApp();
  const router = useRouter();
  const fromOption = useSearchParams().get('from');
  const [title, setTitle] = useState('');
  const [titleEdited, setTitleEdited] = useState(false);
  const [date, setDate] = useState(today());
  const [start, setStart] = useState('19:00');
  const [end, setEnd] = useState('21:00');
  const [lock, setLock] = useState<'none' | '60' | '180' | '1440'>('none');
  const [venueId, setVenueId] = useState('');
  const [courts, setCourts] = useState<CourtDraft[]>([]);
  const [cohosts, setCohosts] = useState<string[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [voters, setVoters] = useState<Voter[]>([]);
  const [prefilled, setPrefilled] = useState(false);
  const [ai] = useState(() => (editId ? null : takeDraft('session')));
  const [editTeam, setEditTeam] = useState('');
  const [hostId, setHostId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const teamId = editTeam || team!.id;

  // Editing: the session as it is now.
  useEffect(() => {
    if (!editId) return;
    supabase.from('sessions').select('*, session_cohosts(user_id)').eq('id', editId).single().then(async ({ data: s }) => {
      if (!s) return setErr('Không tìm thấy buổi này.');
      setEditTeam(s.team_id); setHostId(s.host_id);
      setTitle(s.title); setTitleEdited(true); setDate(s.play_date);
      if (s.start_min != null) setStart(toHHMM(s.start_min));
      if (s.end_min != null) setEnd(toHHMM(s.end_min));
      setVenueId(s.venue_id ?? '');
      setCohosts(s.session_cohosts.map((c: { user_id: string }) => c.user_id).filter((u: string) => u !== s.host_id));
      if (s.lock_at && s.start_min != null) {
        const before = Math.round((new Date(s.play_date + 'T00:00:00').getTime() + s.start_min * 6e4 - new Date(s.lock_at).getTime()) / 6e4);
        setLock(['60', '180', '1440'].includes(String(before)) ? String(before) as '60' : 'none');
      }
      setVenues(await loadVenues(s.team_id));
      supabase.from('team_members').select('*, profiles(*)').eq('team_id', s.team_id).then(({ data }) => setMembers((data as Member[]) ?? []));
    });
  }, [editId]);

  useEffect(() => {
    if (editId) return;
    supabase.from('team_members').select('*, profiles(*)').eq('team_id', teamId).then(({ data }) => setMembers((data as Member[]) ?? []));
    // Start from the last session: most teams play the same place, courts and time every week.
    Promise.all([
      loadVenues(teamId),
      supabase.from('sessions').select('*, session_courts(*), session_cohosts(user_id)').eq('team_id', teamId)
        .neq('status', 'cancelled').order('play_date', { ascending: false }).limit(1).maybeSingle(),
      // Created from a poll option: its date, its exact time if it has one, and the voters carried over.
      fromOption ? supabase.from('poll_options').select('*, poll_votes(user_id, guest_name, guest_device)').eq('id', fromOption).maybeSingle() : null,
    ]).then(([v, { data: last }, opt]) => {
      setVenues(v);
      const o = opt?.data as { day: string; start_min?: number | null; end_min?: number | null; poll_votes: Voter[] } | null | undefined;
      const applyOption = () => {
        if (!o) return;
        setDate(o.day);
        setVoters(o.poll_votes ?? []);
        if (o.start_min == null || o.end_min == null) return;
        const s = toHHMM(o.start_min), e = toHHMM(o.end_min);
        setStart(s); setEnd(e);
        setCourts((cs) => cs.map((c) => ({ ...c, start: s, end: e })));
      };
      // What the assistant heard goes on top of the last session's setup.
      const applyAi = () => {
        if (!ai) return;
        if (ai.date && !fromOption) setDate(ai.date);
        if (ai.start) setStart(ai.start);
        if (ai.end) setEnd(ai.end);
        if (ai.venueId) setVenueId(ai.venueId);
        if (ai.courts) setCourts(ai.courts);
        else if (ai.venueId && ai.venueId !== last?.venue_id) setCourts([]);
        if (ai.cohosts) setCohosts(ai.cohosts);
        if (ai.title) { setTitle(ai.title); setTitleEdited(true); }
        setPrefilled(false);
      };
      if (!last) { if (v.length === 1) setVenueId(v[0].id); applyOption(); applyAi(); return; }
      const cs = (last.session_courts as { start_min: number; end_min: number }[]);
      const s = last.start_min ?? (cs.length ? Math.min(...cs.map((c) => c.start_min)) : null);
      const e = last.end_min ?? (cs.length ? Math.max(...cs.map((c) => c.end_min)) : null);
      if (s != null) setStart(toHHMM(s));
      if (e != null) setEnd(toHHMM(e));
      if (!fromOption) setDate(nextSameWeekday(last.play_date));
      setVenueId(last.venue_id ?? '');
      setCourts(last.session_courts.map(toDraft).map((c: CourtDraft) => ({ ...c, id: undefined })));
      setCohosts(last.session_cohosts.map((c: { user_id: string }) => c.user_id).filter((u: string) => u !== user!.id));
      if (last.lock_at && s != null) {
        const before = Math.round((new Date(last.play_date + 'T00:00:00').getTime() + s * 6e4 - new Date(last.lock_at).getTime()) / 6e4);
        if (['60', '180', '1440'].includes(String(before))) setLock(String(before) as '60');
      }
      setPrefilled(true);
      applyOption();
      applyAi();
    });
  }, [teamId, fromOption, user, ai, editId]);

  useEffect(() => { if (!titleEdited) setTitle(autoTitle(date, fromHHMM(start))); }, [date, start, titleEdited]);

  const startOver = () => {
    setPrefilled(false);
    setVenueId(venues.length === 1 ? venues[0].id : '');
    setCourts([]); setCohosts([]); setStart('19:00'); setEnd('21:00'); setLock('none');
    if (!fromOption) setDate(today());
  };

  // Courts booked for the whole play time follow it when the time changes.
  const changeTime = (s: string, e: string) => {
    setCourts(courts.map((c) => (c.start === start && c.end === end ? { ...c, start: s, end: e } : c)));
    setStart(s); setEnd(e); setErr('');
  };

  const slots = venues.find((v) => v.id === venueId)?.venue_prices ?? [];
  const startMin = fromHHMM(start);
  const endMin = fromHHMM(end);

  const save = async () => {
    setErr('');
    if (endMin <= startMin) return setErr('Giờ kết thúc phải sau giờ bắt đầu.');
    if (editId) {
      setBusy(true);
      const lockAt = lock !== 'none' ? new Date(new Date(date + 'T00:00:00').getTime() + (startMin - Number(lock)) * 6e4).toISOString() : null;
      const { error } = await supabase.from('sessions').update({
        title: title.trim(), play_date: date, venue_id: venueId || null, start_min: startMin, end_min: endMin, lock_at: lockAt,
      }).eq('id', editId);
      if (error) { setErr('Không lưu được, thử lại nhé.'); setBusy(false); return; }
      await supabase.from('session_cohosts').delete().eq('session_id', editId);
      if (cohosts.length) await supabase.from('session_cohosts').insert(cohosts.map((u) => ({ session_id: editId, user_id: u })));
      await logAction(teamId, editId, 'session_edit', { title: title.trim(), date, time: `${start}–${end}`, venue: venues.find((v) => v.id === venueId)?.name ?? null });
      router.replace(`/buoi/${editId}?sua=1`);
      return;
    }
    if (courts.some((c) => fromHHMM(c.end) <= fromHHMM(c.start))) return setErr('Có sân giờ kết thúc trước giờ bắt đầu.');
    if (courts.some((c) => draftPrice(slots, c) === null)) return setErr('Có sân chưa có giá. Nhập giá cho sân đó nhé.');
    setBusy(true);
    const lockAt = lock !== 'none' ? new Date(new Date(date + 'T00:00:00').getTime() + (startMin - Number(lock)) * 6e4).toISOString() : null;
    const { data: s, error } = await supabase.from('sessions').insert({
      team_id: teamId, title: title.trim(), play_date: date, venue_id: venueId || null, host_id: user!.id, from_option: fromOption,
      start_min: startMin, end_min: endMin, lock_at: lockAt,
    }).select().single();
    if (error || !s) { setErr('Không tạo được buổi, thử lại nhé.'); setBusy(false); return; }
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: s.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    await suggestPrices(teamId, venueId || null, s.id, courts.map((c) => ({ start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), price: draftPrice(slots, c) ?? 0 })), slots);
    if (cohosts.length) await supabase.from('session_cohosts').insert(cohosts.map((u) => ({ session_id: s.id, user_id: u })));
    // Voters are registered by default; they can cancel before the list is locked.
    const regs = voters.some((v) => v.user_id === user!.id) ? voters : [{ user_id: user!.id, guest_name: null, guest_device: null }, ...voters];
    await supabase.from('registrations').insert(regs.map((v) => ({ ...v, session_id: s.id, added_by: user!.id })));
    await logAction(teamId, s.id, 'session_create', { title: s.title, by: profile?.display_name, voters: voters.length });
    router.replace(`/buoi/${s.id}`);
  };

  const others = members.filter((m) => m.user_id !== (hostId || user!.id));
  const toggleCohost = (id: string) => setCohosts(cohosts.includes(id) ? cohosts.filter((x) => x !== id) : [...cohosts, id]);

  return (
    <Page className="pb-10">
      <Navbar title={editId ? 'Sửa buổi' : 'Tạo buổi'} left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy || !title.trim()} onClick={save}>{editId ? 'Lưu' : 'Tạo'}</GlassButton>} />

      {ai && <AiNote verb="Tạo" />}
      {voters.length > 0 && <p className="px-8 pt-3 text-[15px] text-black/60">{voters.length} người đã vote sẽ có sẵn trong danh sách.</p>}
      {prefilled && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl bg-primary/10 pl-4 pr-1">
          <p className="text-[15px] py-2">Đã điền giống buổi trước.</p>
          <button type="button" onClick={startOver} className="h-11 px-3 text-[15px] font-semibold text-primary active:opacity-40">Làm từ đầu</button>
        </div>
      )}

      <List strong inset>
        <ListInput label="Tên buổi" value={title} onChange={(e) => { setTitle(e.target.value); setTitleEdited(true); }} />
        <ListInput label="Ngày" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <ListItem title="Giờ chơi" after={
          <span className="flex items-center gap-2">
            <TimeSelect label="Giờ bắt đầu" value={start} onChange={(v) => changeTime(v, end)} className="w-20" />
            <span className="text-black/60">–</span>
            <TimeSelect label="Giờ kết thúc" value={end} onChange={(v) => changeTime(start, v)} className="w-20" />
          </span>} />
        <VenuePicker teamId={teamId} venues={venues} value={venueId} onChange={setVenueId} onAdded={(v) => setVenues([...venues, v])} />
      </List>
      <FieldError>{err}</FieldError>

      <List strong inset>
        <PickerRow label="Hạn hủy" value={lock} onChange={(v) => setLock(v || 'none')}
          options={[...LOCKS]} />
      </List>
      <Footnote>Sau hạn này ai có tên vẫn chia tiền dù vắng. Mọi người thấy hạn này trước khi đăng ký.</Footnote>

      {venueId && !editId && (
        <>
          <SectionTitle>Sân đã đặt</SectionTitle>
          <Footnote under="title">Chưa đặt sân thì để trống, nhập sau khi chốt danh sách.</Footnote>
          <Block className="!mt-0"><CourtsEditor courts={courts} onChange={setCourts} slots={slots} defaultTime={{ start, end }} /></Block>
        </>
      )}

      {others.length > 0 && (
        <>
          <SectionTitle>Co-host</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {others.map((m) => {
              const on = cohosts.includes(m.user_id);
              return (
                <ListItem key={m.user_id} link chevron={false} strongTitle={false} title={m.nickname || m.profiles.display_name}
                  media={<span role="checkbox" aria-checked={on}
                    className={`w-[22px] h-[22px] rounded-full grid place-items-center ${on ? 'bg-primary text-white' : 'border-2 border-black/20'}`}>
                    {on && <IconCheck className="w-3.5 h-3.5" />}
                  </span>}
                  onClick={() => toggleCohost(m.user_id)} />
              );
            })}
          </List>
          <Footnote>Co-host chốt danh sách và tính tiền giúp bạn được. Tiền vẫn chuyển vào tài khoản của bạn.</Footnote>
        </>
      )}

      {!profile?.bank_acc && (
        <div className="mx-4 mt-6 rounded-xl bg-white p-4">
          <p className="text-[15px] font-semibold">Chưa có tài khoản nhận tiền</p>
          <p className="mt-1 text-[15px] text-black/60">Nhập để mọi người quét mã QR trả bạn sau buổi chơi.</p>
          <Link href="/toi/ngan-hang" className="mt-2 inline-flex h-11 items-center text-[17px] text-primary active:opacity-40">Nhập tài khoản</Link>
        </div>
      )}
    </Page>
  );
}
