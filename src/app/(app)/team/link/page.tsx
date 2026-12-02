'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Block, BlockTitle, Button, Chip, List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase, errorText } from '@/lib/supabase';
import { shareLink } from '@/lib/share';

const QUICK: { label: string; minutes: number | null }[] = [
  { label: '1 ngày', minutes: 1440 },
  { label: '7 ngày', minutes: 7 * 1440 },
  { label: '30 ngày', minutes: 30 * 1440 },
  { label: 'Không hết hạn', minutes: null },
];

export default function InviteLinkPage() {
  const { team } = useApp();
  const router = useRouter();
  const [minutes, setMinutes] = useState<number | null>(7 * 1440);
  const [custom, setCustom] = useState({ h: '', m: '' });
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');

  const customMinutes = Number(custom.h || 0) * 60 + Number(custom.m || 0);
  const chosen = customMinutes > 0 ? customMinutes : minutes;

  const create = async () => {
    const { data, error } = await supabase.rpc('new_invite', { p_team: team!.id, p_minutes: chosen });
    if (error) return setMsg(errorText(error));
    setUrl(`${location.origin}/moi/${data}`);
    setMsg('');
  };
  const share = async () => {
    const r = await shareLink(`Vào team ${team!.name}`, `Vào team ${team!.name} trên CL để đăng ký đánh cầu:`, url);
    if (r === 'copied') setMsg('Đã copy link, dán vào Zalo nhé.');
  };

  return (
    <Page>
      <Navbar title="Link mời vào team" left={<BackButton onClick={() => router.back()} />} />
      <BlockTitle>Link có hiệu lực trong</BlockTitle>
      <Block className="flex flex-wrap gap-2">
        {QUICK.map((q) => (
          <Chip key={q.label} outline={!(customMinutes === 0 && minutes === q.minutes)} onClick={() => { setMinutes(q.minutes); setCustom({ h: '', m: '' }); }}>{q.label}</Chip>
        ))}
      </Block>
      <BlockTitle>Hoặc tự nhập</BlockTitle>
      <List strongIos insetIos>
        <ListInput label="Giờ" type="number" inputMode="numeric" value={custom.h} onChange={(e) => setCustom({ ...custom, h: e.target.value })} />
        <ListInput label="Phút" type="number" inputMode="numeric" value={custom.m} onChange={(e) => setCustom({ ...custom, m: e.target.value })} />
      </List>
      <Block className="space-y-3">
        <Button large rounded onClick={create}>{url ? 'Tạo link khác' : 'Tạo link'}</Button>
        <p className="text-xs opacity-60">Tạo link mới thì link cũ không dùng được nữa.</p>
        {url && (
          <>
            <p className="break-all text-sm p-3 rounded-lg bg-black/5">{url}</p>
            <Button large rounded outline onClick={share}>Chia sẻ vào Zalo</Button>
          </>
        )}
        {msg && <p className="text-sm">{msg}</p>}
      </Block>
    </Page>
  );
}
