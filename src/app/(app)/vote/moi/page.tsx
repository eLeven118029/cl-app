'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Block, BlockTitle, Button, List, ListInput, Navbar, Page, Toggle } from 'konsta/react';
import { BackButton } from '@/components/Glass';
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
      <Navbar title="Vote lịch" left={<BackButton onClick={() => router.back()} />} />
      <List strongIos insetIos>
        <ListInput label="Câu hỏi" value={title} onChange={(e) => setTitle(e.target.value)} />
      </List>
      <BlockTitle>Chọn các ngày</BlockTitle>
      <Block className="grid grid-cols-4 gap-2">
        {next14().map((d) => (
          <button key={d} onClick={() => toggleDay(d)}
            className={`rounded-xl py-2 text-sm border ${days.includes(d) ? 'bg-primary text-white border-primary' : 'border-black/10'}`}>
            {fmtDate(d)}
          </button>
        ))}
      </Block>
      {days.length > 0 && (
        <>
          <BlockTitle>Chia buổi sáng / chiều / tối?</BlockTitle>
          <List strong inset dividers>
            {days.map((d) => (
              <li key={d} className="flex items-center justify-between px-4 py-3">
                <span>{fmtDate(d)}</span>
                <Toggle checked={!!split[d]} onChange={() => setSplit({ ...split, [d]: !split[d] })} />
              </li>
            ))}
          </List>
        </>
      )}
      <Block>
        <Button large rounded disabled={busy || !days.length || !title.trim()} onClick={create}>Tạo vote và chia sẻ</Button>
        <p className="text-xs opacity-60 mt-2">Chưa cần chọn sân. Chốt được ngày đông người rồi mới đi đặt sân.</p>
      </Block>
    </Page>
  );
}
