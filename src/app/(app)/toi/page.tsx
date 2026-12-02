'use client';

import NavListItem from '@/components/NavListItem';
import { BlockTitle, List, ListItem, Navbar, Page } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { DangerRow, SectionTitle } from '@/components/Sections';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { myLines } from '@/lib/debts';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/format';
import { BANKS } from '@/lib/vietqr';

export default function Mine() {
  const { user, profile } = useApp();
  const lines = useLoad(() => myLines(user!.id), [user!.id]);
  const owe = (lines.data ?? []).filter((l) => l.balance > 0);
  const back = (lines.data ?? []).filter((l) => l.balance < 0);
  const totalOwe = owe.reduce((t, l) => t + l.balance, 0);

  const bankName = BANKS.find((x) => x[0] === profile?.bank_bin)?.[1];

  return (
    <Page className="pb-28">
      <Navbar large transparent title="Của tôi" />
      <List strong inset dividers>
        <ListItem
          media={profile?.avatar_url
            ? <img src={profile.avatar_url} alt="" className="w-14 h-14 rounded-full" />
            : <span className="w-14 h-14 rounded-full bg-black/10 grid place-items-center text-xl font-semibold text-black/60">{profile?.display_name?.charAt(0)}</span>}
          title={<span className="text-[20px] font-semibold">{profile?.display_name}</span>}
          subtitle={user?.is_anonymous ? 'Bản demo · dữ liệu mẫu' : user?.email}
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
            <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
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
              <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
                title={l.session.title} after={<span className="tabular">{fmt(-l.balance)}</span>} />
            ))}
          </List>
        </>
      )}

      <SectionTitle>Lịch sử</SectionTitle>
      {lines.data?.length === 0 && <p className="px-4 text-[15px] text-black/50">Chưa có buổi nào.</p>}
      <List strong inset dividers className="!mt-0">
        {[...(lines.data ?? [])].sort((a, b) => b.session.play_date.localeCompare(a.session.play_date)).slice(0, 30).map((l) => (
          <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
            title={l.session.title} subtitle={`${l.session.teams.name} · ${fmtDate(l.session.play_date)}`}
            after={<span className="text-sm tabular opacity-80">{l.total ? fmt(l.total) : '—'}</span>} />
        ))}
      </List>

      <BlockTitle>Khi bạn làm host</BlockTitle>
      <List strong inset dividers>
        <NavListItem href={'/toi/ngan-hang'} title="Tài khoản nhận tiền"
          after={<span className={bankName ? 'text-black/50' : 'text-amber-600'}>{bankName ? `${bankName} ···${profile?.bank_acc?.slice(-4)}` : 'Chưa nhập'}</span>} />
      </List>
      <DangerRow onClick={() => supabase.auth.signOut()}>{user?.is_anonymous ? 'Thoát bản demo' : 'Đăng xuất'}</DangerRow>
    </Page>
  );
}
