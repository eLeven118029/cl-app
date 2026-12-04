'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListInput, ListItem, Navbar, Page, Toggle } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AiNote, FieldError, Footnote, SectionTitle } from '@/components/Sections';
import PollDayPicker, { ALLOW_ADD_NOTE, next14, pickBadTime, pickOptions, type PollPick } from '@/components/PollDayPicker';
import { takeDraft } from '@/lib/ai';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { logAction } from '@/lib/share';

/** Schedule poll: pick days (whole, by part or exact times). No court needed. */
export default function NewPoll() {
  const { team, user } = useApp();
  const router = useRouter();
  const [ai] = useState(() => takeDraft('poll'));
  const [title, setTitle] = useState(ai?.title || 'Tuần này đánh ngày nào?');
  // The day list covers the next 14 days; an AI date outside it is dropped.
  const [pick, setPick] = useState<PollPick>(() => Object.fromEntries((ai?.days ?? []).filter((d) => next14().includes(d.date))
    .map((d) => [d.date, { parts: d.parts ?? [], times: d.times ?? [] }])));
  const [allowAdd, setAllowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const create = async () => {
    if (pickBadTime(pick)) return setErr('Có khung giờ kết thúc trước giờ bắt đầu.');
    setBusy(true);
    setErr('');
    const { data: p, error } = await supabase.from('polls')
      .insert({ team_id: team!.id, title: title.trim(), created_by: user!.id, ...(allowAdd ? { allow_add: true } : {}) }).select().single();
    if (error || !p) { setErr('Không tạo được vote, thử lại nhé.'); setBusy(false); return; }
    const { error: e2 } = await supabase.from('poll_options').insert(pickOptions(pick).map((o) => ({ ...o, poll_id: p.id })));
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
        right={<GlassButton prominent className="mr-2" disabled={busy || !Object.keys(pick).length || !title.trim() || pickBadTime(pick)} onClick={create}>Tạo</GlassButton>} />
      {ai && <AiNote verb="Tạo" />}
      <List strong inset>
        <ListInput label="Câu hỏi" value={title} onChange={(e) => setTitle(e.target.value)} />
      </List>
      <FieldError>{err}</FieldError>
      <SectionTitle>Chọn các ngày</SectionTitle>
      <Footnote under="title">Mỗi ngày vote cả ngày, hoặc chọn buổi, giờ cụ thể.</Footnote>
      <PollDayPicker value={pick} onChange={setPick} />
      <Footnote>{Object.keys(pick).length ? `Vote sẽ có ${pickOptions(pick).length} lựa chọn.` : 'Chọn ít nhất 1 ngày.'}</Footnote>
      <List strong inset>
        <ListItem title="Cho thành viên thêm ngày" after={<Toggle checked={allowAdd} onChange={() => setAllowAdd(!allowAdd)} />} />
      </List>
      <Footnote>{ALLOW_ADD_NOTE}</Footnote>
      <Footnote>Chưa cần chọn sân. Chốt được ngày đông người rồi mới đi đặt sân.</Footnote>
    </Page>
  );
}
