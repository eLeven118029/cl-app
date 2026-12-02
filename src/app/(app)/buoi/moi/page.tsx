'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Block, BlockTitle, List, ListInput, ListItem, Navbar, Page } from 'konsta/react';
import { GlassButton, BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { loadVenues } from '@/lib/venue';
import { fromHHMM, fmtDate } from '@/lib/format';
import { logAction } from '@/lib/share';
import type { Member, Venue } from '@/lib/types';
import PickerRow from '@/components/PickerRow';
import { Footnote } from '@/components/Sections';
import { IconCheck } from '@/components/Icons';
import CourtsEditor, { draftPrice, toDraft, type CourtDraft } from '@/components/CourtsEditor';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

function NewSession() {
  const { team, user, profile } = useApp();
  const router = useRouter();
  const fromOption = useSearchParams().get('from');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [venueId, setVenueId] = useState('');
  const [courts, setCourts] = useState<CourtDraft[]>([]);
  const [cohosts, setCohosts] = useState<string[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [voters, setVoters] = useState<{ user_id: string | null; guest_name: string | null; guest_device: string | null }[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const teamId = team!.id;

  useEffect(() => {
    loadVenues(teamId).then((v) => { setVenues(v); if (v.length === 1) setVenueId(v[0].id); });
    supabase.from('team_members').select('*, profiles(*)').eq('team_id', teamId).then(({ data }) => setMembers((data as Member[]) ?? []));
  }, [teamId]);

  // Created from a poll option: prefill the date and carry the voters over.
  useEffect(() => {
    if (!fromOption) return;
    supabase.from('poll_options').select('day, poll_votes(user_id, guest_name, guest_device)').eq('id', fromOption).single().then(({ data }) => {
      if (!data) return;
      setDate(data.day);
      setVoters(data.poll_votes ?? []);
    });
  }, [fromOption]);

  useEffect(() => { setTitle(`Cầu lông ${fmtDate(date)}`); }, [date]);

  const copyLast = async () => {
    const { data: last } = await supabase.from('sessions').select('*, session_courts(*), session_cohosts(user_id)')
      .eq('team_id', teamId).order('play_date', { ascending: false }).limit(1).single();
    if (!last) return setErr('Team chưa có buổi nào trước đó.');
    setVenueId(last.venue_id ?? '');
    setCourts(last.session_courts.map(toDraft));
    setCohosts(last.session_cohosts.map((c: { user_id: string }) => c.user_id));
  };

  const slots = venues.find((v) => v.id === venueId)?.venue_prices ?? [];

  const create = async () => {
    if (courts.some((c) => draftPrice(slots, c) === null)) return setErr('Có sân rơi vào khung giờ chưa có giá.');
    setBusy(true);
    const { data: s, error } = await supabase.from('sessions').insert({
      team_id: teamId, title: title.trim(), play_date: date, venue_id: venueId || null, host_id: user!.id, from_option: fromOption,
    }).select().single();
    if (error || !s) { setErr('Không tạo được buổi, thử lại nhé.'); setBusy(false); return; }
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: s.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    if (cohosts.length) await supabase.from('session_cohosts').insert(cohosts.map((u) => ({ session_id: s.id, user_id: u })));
    // Voters are registered by default; they can cancel before the list is locked.
    const regs = voters.some((v) => v.user_id === user!.id) ? voters : [{ user_id: user!.id, guest_name: null, guest_device: null }, ...voters];
    await supabase.from('registrations').insert(regs.map((v) => ({ ...v, session_id: s.id, added_by: user!.id })));
    await logAction(teamId, s.id, 'session_create', { title: s.title, by: profile?.display_name, voters: voters.length });
    router.replace(`/buoi/${s.id}`);
  };

  return (
    <Page>
      <Navbar title="Tạo buổi" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy || !title.trim()} onClick={create}>Tạo</GlassButton>} />
      {voters.length > 0 && <p className="px-8 pt-3 text-[15px] text-black/50">{voters.length} người đã vote sẽ có sẵn trong danh sách.</p>}
      <List strongIos insetIos>
        <ListInput label="Tên buổi" value={title} onChange={(e) => setTitle(e.target.value)} />
        <ListInput label="Ngày" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <PickerRow label="Địa điểm" value={venueId} placeholder="Chưa chọn" onChange={setVenueId}
          options={venues.map((v) => ({ value: v.id, label: v.name }))} />
      </List>
      <Footnote>{venues.length ? 'Chưa đặt sân thì để trống, nhập sau khi chốt danh sách.' : 'Team chưa có sân quen. Nhờ quản trị thêm ở tab Team.'}</Footnote>
      <List strong inset>
        <ListItem link title={<span className="text-primary">Điền giống buổi trước</span>} onClick={copyLast} />
      </List>
      {venueId && (
        <>
          <BlockTitle>Sân và giờ (không bắt buộc)</BlockTitle>
          <Block><CourtsEditor courts={courts} onChange={setCourts} slots={slots} /></Block>
        </>
      )}
      {members.length > 1 && (<>
      <BlockTitle>Co-host</BlockTitle>
      <List strong inset dividers>
        {members.filter((m) => m.user_id !== user!.id).map((m) => (
          <ListItem key={m.user_id} link chevron={false} title={m.nickname || m.profiles.display_name}
            after={cohosts.includes(m.user_id) ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
            onClick={() => setCohosts(cohosts.includes(m.user_id) ? cohosts.filter((x) => x !== m.user_id) : [...cohosts, m.user_id])} />
        ))}
      </List>
      <Footnote>Co-host chốt buổi giúp bạn được. Tiền vẫn chuyển vào tài khoản của bạn.</Footnote>
      </>)}
      {err && <p className="px-8 text-red-600 text-[15px]">{err}</p>}
      {!profile?.bank_acc && <p className="px-8 pb-6 text-[15px] text-amber-600">Bạn chưa nhập tài khoản ngân hàng nên mọi người chưa quét QR trả bạn được. Nhập ở tab Của tôi.</p>}
    </Page>
  );
}

export default function NewSessionPage() {
  return <Suspense><NewSession /></Suspense>;
}
