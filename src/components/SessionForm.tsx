'use client';

import { suggestPrices } from '@/lib/suggest';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Block, Button, Checkbox, List, ListInput, ListItem, Navbar, Page } from 'konsta/react';
import { GlassButton, BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { loadVenues } from '@/lib/venue';
import { autoTitle, fromHHMM, toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';
import type { Charge, Member, PaymentRow, Registration, Status, Venue } from '@/lib/types';
import { choiceFromSession, choiceToColumns, payeeId, sameBankChoice, syncSelfPayment, type SessionBankChoice } from '@/lib/session';
import PickerRow from '@/components/PickerRow';
import VenuePicker from '@/components/VenuePicker';
import BankPicker, { describeBankChoice } from '@/components/BankPicker';
import { ActionRow, Confirm, AiNote, FieldError, SectionTitle, TimeSelect } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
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
  const [editStatus, setEditStatus] = useState<Status | null>(null);
  const [bankChoice, setBankChoice] = useState<SessionBankChoice>(() => ({ kind: 'member', userId: user!.id }));
  const [origBank, setOrigBank] = useState<SessionBankChoice>(() => ({ kind: 'member', userId: user!.id }));
  const [askBank, setAskBank] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const teamId = editTeam || team!.id;

  // Editing: the session as it is now.
  useEffect(() => {
    if (!editId) return;
    supabase.from('sessions').select('*, session_cohosts(user_id)').eq('id', editId).single().then(async ({ data: s }) => {
      if (!s) return setErr('Không tìm thấy buổi này.');
      setEditTeam(s.team_id); setHostId(s.host_id); setEditStatus(s.status);
      const bc = choiceFromSession(s);
      setBankChoice(bc); setOrigBank(bc);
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

  const effectiveHostId = hostId || user!.id;

  const doSave = async () => {
    setErr('');
    if (endMin <= startMin) return setErr('Giờ kết thúc phải sau giờ bắt đầu.');
    if (editId) {
      setBusy(true);
      const lockAt = lock !== 'none' ? new Date(new Date(date + 'T00:00:00').getTime() + (startMin - Number(lock)) * 6e4).toISOString() : null;
      const { error } = await supabase.from('sessions').update({
        title: title.trim(), play_date: date, venue_id: venueId || null, start_min: startMin, end_min: endMin, lock_at: lockAt,
      }).eq('id', editId);
      if (error) { setErr('Không lưu được, thử lại nhé.'); setBusy(false); return; }
      const bankChanged = !sameBankChoice(bankChoice, origBank);
      if (bankChanged) {
        const cols = choiceToColumns(bankChoice, effectiveHostId);
        const { error: bankErr } = await supabase.from('sessions').update(cols).eq('id', editId);
        if (bankErr) { setErr('Chưa đổi được tài khoản nhận, thử lại nhé.'); setBusy(false); return; }
        if (editStatus === 'closed') {
          const [regs, charges, payments] = await Promise.all([
            supabase.from('registrations').select('id, user_id').eq('session_id', editId),
            supabase.from('charges').select('registration_id, total').eq('session_id', editId),
            supabase.from('payments').select('registration_id, amount, kind, status, method').eq('session_id', editId),
          ]);
          const nextPid = payeeId({ host_id: effectiveHostId, ...cols });
          await syncSelfPayment(editId, (regs.data as Registration[]) ?? [], (charges.data as Charge[]) ?? [], (payments.data as PaymentRow[]) ?? [], nextPid);
        }
        await logAction(teamId, editId, 'bank_change', { to: describeBankChoice(bankChoice, members, effectiveHostId) });
      }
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
    // Migration 0021: only write bank columns when host picked a non-default account (safe before 0021 runs).
    const cols = choiceToColumns(bankChoice, user!.id);
    if (cols.pay_user_id || cols.pay_bank_acc) {
      await supabase.from('sessions').update(cols).eq('id', s.id);
    }
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: s.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    await suggestPrices(teamId, venueId || null, s.id, courts.map((c) => ({ start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), price: draftPrice(slots, c) ?? 0 })), slots);
    if (cohosts.length) await supabase.from('session_cohosts').insert(cohosts.map((u) => ({ session_id: s.id, user_id: u })));
    // Voters are registered by default and follow the poll day until the list is locked (via_vote, 0019).
    const regs = voters.some((v) => v.user_id === user!.id) ? voters : [{ user_id: user!.id, guest_name: null, guest_device: null }, ...voters];
    const rows = regs.map((v) => ({ ...v, session_id: s.id, added_by: user!.id, via_vote: v.user_id !== user!.id }));
    const { error: regErr } = await supabase.from('registrations').insert(rows);
    // ponytail: before 0019 runs the column is missing; drop this retry once it has.
    if (regErr) await supabase.from('registrations').insert(rows.map((r) => ({ ...r, via_vote: undefined })));
    await logAction(teamId, s.id, 'session_create', { title: s.title, by: profile?.display_name, voters: voters.length });
    router.replace(`/buoi/${s.id}`);
  };

  const save = () => {
    if (editId && editStatus === 'closed' && !sameBankChoice(bankChoice, origBank)) {
      if (endMin <= startMin) return setErr('Giờ kết thúc phải sau giờ bắt đầu.');
      setAskBank(true);
      return;
    }
    doSave();
  };

  const others = members.filter((m) => m.user_id !== effectiveHostId);
  const toggleCohost = (id: string) => setCohosts(cohosts.includes(id) ? cohosts.filter((x) => x !== id) : [...cohosts, id]);
  const needOwnBank = bankChoice.kind === 'member' && bankChoice.userId === user!.id && !profile?.bank_acc;

  return (
    <Page className="pb-10">
      <Navbar title={editId ? 'Sửa buổi' : 'Tạo buổi'} left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent disabled={busy || !title.trim()} onClick={save}>{editId ? 'Lưu' : 'Tạo'}</GlassButton>} />

      {ai && <AiNote verb="Tạo" />}
      {voters.length > 0 && <p className="px-8 pt-3 text-[15px] text-black/60 dark:text-white/60">{voters.length} người đã vote sẽ có sẵn trong danh sách.</p>}
      {prefilled && (
        <Block strong inset colors={{ strongBgIos: 'bg-primary/10', strongBgMaterial: 'bg-primary/10' }}
          className="!mt-3 !mb-0 !py-0 !pr-1 flex items-center justify-between gap-3">
          <p className="text-[15px] py-2">Đã điền giống buổi trước.</p>
          <Button clear inline rounded className="!h-11 px-3 text-[15px] font-semibold" onClick={startOver}>Làm từ đầu</Button>
        </Block>
      )}

      <List strong inset>
        <ListInput placeholder="Tên buổi" aria-label="Tên buổi" value={title} onChange={(e) => { setTitle(e.target.value); setTitleEdited(true); }} />
        <ListItem title="Ngày" after={<input type="date" aria-label="Ngày" value={date} onChange={(e) => setDate(e.target.value)} className="ios-field tabular text-black dark:text-white/92" />} />
        <ListItem title="Giờ chơi" after={
          <span className="flex items-center gap-2">
            <TimeSelect label="Giờ bắt đầu" value={start} onChange={(v) => changeTime(v, end)} className="w-20" />
            <span className="text-black/60 dark:text-white/60">–</span>
            <TimeSelect label="Giờ kết thúc" value={end} onChange={(v) => changeTime(start, v)} className="w-20" />
          </span>} />
        <VenuePicker teamId={teamId} venues={venues} value={venueId} onChange={setVenueId} onAdded={(v) => setVenues([...venues, v])} />
      </List>
      <FieldError>{err}</FieldError>

      <List strong inset>
        <PickerRow label="Hạn hủy" value={lock} onChange={(v) => setLock(v || 'none')}
          options={[...LOCKS]} />
      </List>

      {venueId && !editId && (
        <>
          <SectionTitle>Sân đã đặt</SectionTitle>
          <CourtsEditor courts={courts} onChange={setCourts} slots={slots} defaultTime={{ start, end }} />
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
                  media={<Checkbox component="span" role="checkbox" aria-checked={on} checked={on} readOnly />}
                  onClick={() => toggleCohost(m.user_id)} />
              );
            })}
          </List>
        </>
      )}

      <List strong inset dividers>
        <BankPicker value={bankChoice} onChange={setBankChoice} members={members} hostId={effectiveHostId}
          currentUserId={user!.id} hostProfile={effectiveHostId === user!.id ? profile : null} />
        {needOwnBank && (
          <ActionRow onClick={() => router.push('/toi/ngan-hang')}>Nhập tài khoản ngân hàng của bạn</ActionRow>
        )}
      </List>

      <Confirm opened={askBank} onClose={() => setAskBank(false)} title="Đổi tài khoản nhận?" cancelLabel="Hủy" confirmLabel="Đổi"
        text={`Mã QR sẽ dùng ${describeBankChoice(bankChoice, members, effectiveHostId)}. Các khoản đã xác nhận trước đó vẫn giữ nguyên.`}
        onConfirm={doSave} />
    </Page>
  );
}
