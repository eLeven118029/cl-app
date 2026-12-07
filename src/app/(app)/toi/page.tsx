'use client';

import NavListItem from '@/components/NavListItem';
import PullToRefresh from '@/components/PullToRefresh';
import { Block, List, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { Avatar, SectionTitle } from '@/components/Sections';
import { GlassButton } from '@/components/Glass';
import { IconGear } from '@/components/Icons';
import { useLoad } from '@/lib/useLoad';
import { myLines, type MyLine } from '@/lib/debts';
import { payeeId } from '@/lib/session';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/format';
import { BANKS } from '@/lib/vietqr';

export default function Mine() {
  const { user, profile } = useApp();
  const lines = useLoad(() => myLines(user!.id), [user!.id]);
  const all = lines.data ?? [];
  const hosted = (l: MyLine) => l.session.host_id === user!.id;
  const isPayee = (l: MyLine) => payeeId(l.session) === user!.id;
  const owe = all.filter((l) => l.balance > 0 && !isPayee(l));
  const back = all.filter((l) => l.balance < 0 && !isPayee(l));
  const totalOwe = owe.filter((l) => !l.claimed).reduce((t, l) => t + l.balance, 0);
  const bankName = BANKS.find((x) => x[0] === profile?.bank_bin)?.[1];
  const name = profile?.display_name ?? '';

  const historyAfter = (l: MyLine) => {
    if (hosted(l) && isPayee(l)) return <span className="text-[15px] text-black/60 dark:text-white/60">Bạn làm host</span>;
    if (l.session.status === 'cancelled') return <span className="text-[15px] text-black/60 dark:text-white/60">Đã hủy</span>;
    if (l.session.status !== 'closed') return <span className="text-[15px] text-black/60 dark:text-white/60">Chưa tính</span>;
    return <span className="text-[15px] tabular">{fmt(l.total)}</span>;
  };

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={lines.reload} />
      <Navbar large transparent title="Của tôi"
        right={<GlassButton href="/toi/cai-dat" label="Cài đặt"><IconGear /></GlassButton>} />
      <List strong inset dividers>
        <ListItem
          media={<Avatar name={name || '?'} src={profile?.avatar_url} size="w-14 h-14" text="text-[22px]" />}
          title={<span className="text-[20px] font-semibold">{name}</span>}
          subtitle={<span className="text-black/60 dark:text-white/60">{user?.is_anonymous ? 'Bản demo · dữ liệu mẫu' : user?.email}</span>}
        />
      </List>

      {lines.loading && !lines.data ? <Block className="text-center"><Preloader /></Block> : (
        <>
          <SectionTitle action={owe.length > 1 ? <span className="text-[17px] font-semibold tabular">{fmt(totalOwe)}</span> : undefined}>Cần trả</SectionTitle>
          {owe.length === 0
            ? <p className="px-4 text-[15px] text-primary">Bạn không nợ buổi nào.</p>
            : (
              <List strong inset dividers className="!mt-0">
                {owe.map((l) => (
                  <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`} strongTitle={false}
                    title={l.session.title}
                    subtitle={<span className={l.claimed ? 'text-amber-800 dark:text-amber-400' : 'text-black/60 dark:text-white/60'}>{l.claimed ? 'Chờ host xác nhận' : `${l.session.teams.name} · ${fmtDate(l.session.play_date)}`}</span>}
                    after={<span className="font-semibold tabular text-black dark:text-white/92">{fmt(l.balance)}</span>} />
                ))}
              </List>
            )}

          {back.length > 0 && (
            <>
              <SectionTitle>Host cần trả lại bạn</SectionTitle>
              <List strong inset dividers className="!mt-0">
                {back.map((l) => (
                  <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`} strongTitle={false}
                    title={l.session.title} subtitle={<span className="text-black/60 dark:text-white/60">{fmtDate(l.session.play_date)}</span>}
                    after={<span className="tabular text-black dark:text-white/92">{fmt(-l.balance)}</span>} />
                ))}
              </List>
            </>
          )}

          <SectionTitle>Lịch sử</SectionTitle>
          {all.length === 0 && <p className="px-4 text-[15px] text-black/60 dark:text-white/60">Chưa có buổi nào.</p>}
          {all.length > 0 && (
            <List strong inset dividers className="!mt-0">
              {[...all].sort((a, b) => b.session.play_date.localeCompare(a.session.play_date)).slice(0, 30).map((l) => (
                <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`} strongTitle={false}
                  title={l.session.title} subtitle={<span className="text-black/60 dark:text-white/60">{l.session.teams.name} · {fmtDate(l.session.play_date)}</span>}
                  after={historyAfter(l)} />
              ))}
            </List>
          )}
        </>
      )}

      <SectionTitle>Khi bạn làm host</SectionTitle>
      <List strong inset dividers className="!mt-0">
        <NavListItem href="/toi/ngan-hang" title="Tài khoản nhận tiền" strongTitle={false}
          subtitle={<span className={bankName ? 'text-black/60 dark:text-white/60' : 'text-amber-800 dark:text-amber-400'}>{bankName ? `${bankName} ···${profile?.bank_acc?.slice(-4)}` : 'Chưa nhập'}</span>} />
      </List>
    </Page>
  );
}
