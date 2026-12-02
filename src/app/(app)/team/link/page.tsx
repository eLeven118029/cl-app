'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BlockTitle, List, ListItem, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Footnote } from '@/components/Sections';
import { IconCheck } from '@/components/Icons';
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
      <Navbar title="Link mời vào team" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" onClick={create}>{url ? 'Tạo lại' : 'Tạo'}</GlassButton>} />
      <BlockTitle>Link có hiệu lực trong</BlockTitle>
      <List strong inset dividers>
        {QUICK.map((q) => (
          <ListItem key={q.label} link chevron={false} title={q.label}
            after={customMinutes === 0 && minutes === q.minutes ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
            onClick={() => { setMinutes(q.minutes); setCustom({ h: '', m: '' }); }} />
        ))}
        <ListItem title="Tùy chỉnh"
          after={
            <span className="flex items-center gap-1.5 text-[15px] text-black/50">
              <input aria-label="Số giờ" inputMode="numeric" placeholder="0" value={custom.h} onChange={(e) => setCustom({ ...custom, h: e.target.value.replace(/\D/g, '') })} className="ios-field w-14 text-right !py-1" />giờ
              <input aria-label="Số phút" inputMode="numeric" placeholder="0" value={custom.m} onChange={(e) => setCustom({ ...custom, m: e.target.value.replace(/\D/g, '') })} className="ios-field w-14 text-right !py-1" />phút
            </span>
          } />
      </List>
      <Footnote>Tạo link mới thì link cũ không dùng được nữa.</Footnote>
      {url && (
        <>
          <BlockTitle>Link mời</BlockTitle>
          <List strong inset dividers>
            <ListItem title={<span className="break-all text-[15px] text-black/60">{url}</span>} />
            <ListItem link chevron={false} title={<span className="text-primary">Chia sẻ vào Zalo</span>} onClick={share} />
          </List>
        </>
      )}
      {msg && <Footnote>{msg}</Footnote>}
    </Page>
  );
}
