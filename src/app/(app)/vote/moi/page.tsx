'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BlockTitle, List, ListInput, ListItem, Navbar, Page, Toggle } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Footnote } from '@/components/Sections';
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
  const [title, setTitle] = useState('Tuần này đánh ngày nào?');
  const [days, setDays] = useState<string[]>([]);
  const [split, setSplit] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const toggleDay = (d: string) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  const create = async () => {
    setBusy(true);
    const { data: p, error } = await supabase.from('polls').insert({ team_id: team!.id, title: title.trim(), created_by: user!.id }).select().single();
    if (error || !p) { setBusy(false); return; }
    type Opt = { poll_id: string; day: string; part: string | null; sort: number };
    const options = days.flatMap((day): Opt[] => split[day]
      ? ['sang', 'chieu', 'toi'].map((part, i) => ({ poll_id: p.id, day, part, sort: i }))
      : [{ poll_id: p.id, day, part: null, sort: 0 }]);
    await supabase.from('poll_options').insert(options);
    await logAction(team!.id, null, 'poll_create', { title: p.title });
    router.replace(`/v/${p.public_token}`);
  };

  return (
    <Page>
      <Navbar title="Vote lịch" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy || !days.length || !title.trim()} onClick={create}>Tạo</GlassButton>} />
      <List strongIos insetIos>
        <ListInput label="Câu hỏi" value={title} onChange={(e) => setTitle(e.target.value)} />
      </List>
      <BlockTitle>Chọn các ngày</BlockTitle>
      <List strong inset dividers>
        {next14().map((d) => {
          const on = days.includes(d);
          return (
            <ListItem key={d} link chevron={false} title={fmtDate(d)} onClick={() => toggleDay(d)}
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
