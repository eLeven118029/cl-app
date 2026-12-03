'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListInput, ListItem, Navbar, Page, Toggle } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AiNote, FieldError, Footnote, SectionTitle } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import { IconCheck } from '@/components/Icons';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { fmtDate } from '@/lib/format';
import { logAction } from '@/lib/share';

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const next14 = () => Array.from({ length: 14 }, (_, i) => iso(new Date(Date.now() + i * 864e5)));

/** Weekly schedule poll: pick days, optionally split each into morning/afternoon/evening. No court needed. */
export default function NewPoll() {
  const { team, user } = useApp();
  const router = useRouter();
  const [ai] = useState(() => takeDraft('poll'));
  const [title, setTitle] = useState(ai?.title || 'Tuần này đánh ngày nào?');
  // The day list covers the next 14 days; an AI date outside it is dropped.
  const [days, setDays] = useState<string[]>(() => (ai?.days ?? []).map((d) => d.date).filter((d) => next14().includes(d)).sort());
  const [split, setSplit] = useState<Record<string, boolean>>(() => Object.fromEntries((ai?.days ?? []).map((d) => [d.date, d.split])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const toggleDay = (d: string) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  const create = async () => {
    setBusy(true);
    setErr('');
    const { data: p, error } = await supabase.from('polls').insert({ team_id: team!.id, title: title.trim(), created_by: user!.id }).select().single();
    if (error || !p) { setErr('Không tạo được vote, thử lại nhé.'); setBusy(false); return; }
    type Opt = { poll_id: string; day: string; part: string | null; sort: number };
    const options = days.flatMap((day): Opt[] => split[day]
      ? ['sang', 'chieu', 'toi'].map((part, i) => ({ poll_id: p.id, day, part, sort: i }))
      : [{ poll_id: p.id, day, part: null, sort: 0 }]);
    const { error: e2 } = await supabase.from('poll_options').insert(options);
    if (e2) { setErr('Không lưu được các ngày, thử lại nhé.'); setBusy(false); return; }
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
      <List strong inset dividers className="!mt-0">
        {next14().map((d) => {
          const on = days.includes(d);
          return (
            <ListItem key={d} link chevron={false} strongTitle={false} title={fmtDate(d)} onClick={() => toggleDay(d)}
              after={on ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
              footer={on ? (
                <span className="flex items-center justify-between pt-1" onClick={(e) => e.stopPropagation()}>
                  <span className="text-[15px] text-black/60">Chia sáng / chiều / tối</span>
                  <Toggle checked={!!split[d]} onChange={() => setSplit({ ...split, [d]: !split[d] })} />
                </span>
              ) : undefined} />
          );
        })}
      </List>
      <Footnote>Chưa cần chọn sân. Chốt được ngày đông người rồi mới đi đặt sân.</Footnote>
    </Page>
  );
}
