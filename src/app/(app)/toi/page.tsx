'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Block, BlockTitle, Button, List, ListInput, ListItem, Navbar, Page } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { SectionTitle } from '@/components/Sections';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { myLines } from '@/lib/debts';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/format';
import { BANKS } from '@/lib/vietqr';

export default function Mine() {
  const { user, profile, reload } = useApp();
  const lines = useLoad(() => myLines(user!.id), [user!.id]);
  const owe = (lines.data ?? []).filter((l) => l.balance > 0);
  const back = (lines.data ?? []).filter((l) => l.balance < 0);
  const totalOwe = owe.reduce((t, l) => t + l.balance, 0);

  const [bin, setBin] = useState(profile?.bank_bin ?? '');
  const [acc, setAcc] = useState(profile?.bank_acc ?? '');
  const [holder, setHolder] = useState(profile?.bank_holder ?? '');
  const [saved, setSaved] = useState('');
  const saveBank = async () => {
    if (acc && !/^\d{6,19}$/.test(acc.replace(/\s/g, ''))) return setSaved('Số tài khoản chỉ gồm chữ số.');
    await supabase.from('profiles').update({ bank_bin: bin || null, bank_acc: acc.replace(/\s/g, '') || null, bank_holder: holder.trim().toUpperCase() || null }).eq('id', user!.id);
    await reload();
    setSaved('Đã lưu');
  };

  return (
    <Page className="pb-28">
      <Navbar large transparent title="Của tôi" />
      <List strong inset dividers>
        <ListItem
          media={profile?.avatar_url
            ? <img src={profile.avatar_url} alt="" className="w-14 h-14 rounded-full" />
            : <span className="w-14 h-14 rounded-full bg-black/10 grid place-items-center text-xl font-semibold text-black/60">{profile?.display_name?.charAt(0)}</span>}
          title={<span className="text-[20px] font-semibold">{profile?.display_name}</span>}
          subtitle={user?.email}
        />
      </List>

      <List strong inset dividers>
        <ListItem
          title="Tiền đang nợ"
          after={totalOwe > 0
            ? <span className="font-semibold text-black tabular">{fmt(totalOwe)}</span>
            : <span className="text-green-700">Không nợ ai</span>}
        />
      </List>
      {owe.length > 0 && (
        <List strong inset dividers>
          {owe.map((l) => (
            <ListItem key={l.registration_id} link component={Link} linkProps={{ href: `/buoi/${l.session.id}` }}
              title={l.session.title} subtitle={`${l.session.teams.name} · ${fmtDate(l.session.play_date)}${l.claimed ? ' · chờ host xác nhận' : ''}`}
              after={<span className="font-semibold tabular">{fmt(l.balance)}</span>} />
          ))}
        </List>
      )}
      {back.length > 0 && (
        <>
          <BlockTitle>Host cần trả lại bạn</BlockTitle>
          <List strong inset dividers>
            {back.map((l) => (
              <ListItem key={l.registration_id} link component={Link} linkProps={{ href: `/buoi/${l.session.id}` }}
                title={l.session.title} after={<span className="tabular">{fmt(-l.balance)}</span>} />
            ))}
          </List>
        </>
      )}

      <SectionTitle>Lịch sử</SectionTitle>
      {lines.data?.length === 0 && <p className="px-4 text-[15px] text-black/50">Chưa có buổi nào.</p>}
      <List strong inset dividers className="!mt-0">
        {lines.data?.slice(0, 30).map((l) => (
          <ListItem key={l.registration_id} link component={Link} linkProps={{ href: `/buoi/${l.session.id}` }}
            title={l.session.title} subtitle={`${l.session.teams.name} · ${fmtDate(l.session.play_date)}`}
            after={<span className="text-sm tabular opacity-80">{l.total ? fmt(l.total) : '—'}</span>} />
        ))}
      </List>

      <BlockTitle>Tài khoản nhận tiền khi bạn làm host</BlockTitle>
      <List strongIos insetIos>
        <ListInput label="Ngân hàng" type="select" dropdown value={bin} onChange={(e) => setBin(e.target.value)}>
          <option value="">Chọn ngân hàng</option>
          {BANKS.map(([b, n]) => <option key={b} value={b}>{n}</option>)}
        </ListInput>
        <ListInput label="Số tài khoản" inputMode="numeric" value={acc} onChange={(e) => setAcc(e.target.value)} />
        <ListInput label="Tên chủ tài khoản" placeholder="NGUYEN VAN A" value={holder} onChange={(e) => setHolder(e.target.value)} />
      </List>
      <Block className="space-y-2">
        <Button rounded onClick={saveBank}>Lưu tài khoản</Button>
        {saved && <p className="text-sm text-center">{saved}</p>}
        <Button clear onClick={() => supabase.auth.signOut()}>Đăng xuất</Button>
      </Block>
    </Page>
  );
}
