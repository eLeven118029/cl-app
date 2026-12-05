'use client';

import { useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HomeCard } from '@/components/Push';
import NavListItem from '@/components/NavListItem';
import { Actions, ActionsButton, ActionsGroup, Block, Button, List, Navbar, Page, Preloader, Segmented, SegmentedButton } from 'konsta/react';
import { GlassButton } from '@/components/Glass';
import { EmptyState, SectionTitle } from '@/components/Sections';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { unclaimed, balance } from '@/lib/money';
import { fmtDate, inRange, toHHMM, type PastRange } from '@/lib/format';
import { vnToday } from '@/lib/play';
import type { Poll, Session, Status } from '@/lib/types';
import TeamSwitcher from '@/components/TeamSwitcher';
import StatusChip from '@/components/StatusChip';
import { IconCalendarFill, IconChevron, IconPlus } from '@/components/Icons';

type Pay = { registration_id: string; amount: number; kind: 'prepay' | 'pay' | 'refund'; status: 'claimed' | 'confirmed' | 'rejected' };
type Row = Session & {
  registrations: { id: string; user_id: string | null }[];
  session_courts: { start_min: number; end_min: number }[];
  session_cohosts: { user_id: string }[];
  charges: { registration_id: string; total: number }[];
  payments: Pay[];
};
type PollRow = Poll & { poll_options: { id: string; day: string; part: string | null; sort: number; poll_votes: { user_id: string | null; guest_device: string | null }[] }[] };

/** For a closed session I run: how many reported a transfer, how many still owe (not counting the host). */
function toCollect(s: Row) {
  const people = s.registrations.filter((r) => r.user_id !== s.host_id);
  const pays = (id: string) => s.payments.filter((p) => p.registration_id === id);
  const total = (id: string) => s.charges.find((c) => c.registration_id === id)?.total ?? 0;
  const waiting = people.filter((r) => pays(r.id).some((p) => p.status === 'claimed')).length;
  const unpaid = people.filter((r) => unclaimed(total(r.id), pays(r.id)) > 0 && balance(total(r.id), pays(r.id)) > 0).length;
  return { waiting, unpaid };
}

export default function SessionsPage() {
  const { team, user } = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<'sessions' | 'polls'>('sessions');
  // The assistant links here with ?tab=polls.
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'polls') setTab('polls'); }, []);
  const [newOpen, setNewOpen] = useState(false);
  // Past sessions stay folded: most people only look ahead.
  const [showPast, setShowPast] = useState(false);
  const [range, setRange] = useState<PastRange>('week');
  const today = vnToday();
  const [day, setDay] = useState(today);
  const host = canHost(team?.role);
  const teamId = team!.id;

  const sessions = useLoad(async () => must<Row[]>(await supabase
    .from('sessions').select('*, registrations(id, user_id), session_courts(start_min, end_min), session_cohosts(user_id), charges(registration_id, total), payments(registration_id, amount, kind, status)')
    .eq('team_id', teamId).order('play_date', { ascending: false }).limit(60)), [teamId]);
  const polls = useLoad(async () => must<PollRow[]>(await supabase
    .from('polls').select('*, poll_options(id, day, part, sort, poll_votes(user_id, guest_device))').eq('team_id', teamId)
    .order('created_at', { ascending: false }).limit(20)), [teamId]);

  const all = sessions.data ?? [];
  const upcoming = all.filter((s) => s.status === 'open' || s.status === 'locked').reverse();
  const past = all.filter((s) => s.status === 'closed' || s.status === 'cancelled');
  const shown = past.filter((s) => inRange(s.play_date, range, today, day));
  const collect = all
    .filter((s) => s.status === 'closed' && (s.host_id === user!.id || s.session_cohosts.some((c) => c.user_id === user!.id)))
    .map((s) => ({ s, ...toCollect(s) }))
    .filter((x) => x.waiting || x.unpaid);
  const fromOptions = new Set(all.filter((s) => s.status !== 'cancelled').map((s) => s.from_option).filter(Boolean));

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={() => Promise.all([sessions.reload(), polls.reload()])} />
      <Navbar
        large
        transparent
        title="Buổi"
        titleClassName="!hidden"
        left={<TeamSwitcher />}
        right={host ? <GlassButton onClick={() => setNewOpen(true)} label="Tạo mới" className="mr-2 !px-0 w-11"><IconPlus /></GlassButton> : undefined}
      />
      <Block>
        <Segmented strong>
          <SegmentedButton active={tab === 'sessions'} onClick={() => setTab('sessions')}>Buổi chơi</SegmentedButton>
          <SegmentedButton active={tab === 'polls'} onClick={() => setTab('polls')}>Vote lịch</SegmentedButton>
        </Segmented>
      </Block>

      {tab === 'sessions' && (sessions.loading && !sessions.data ? <Block className="text-center"><Preloader /></Block> : (
        <>
          <HomeCard />
          {collect.length > 0 && (
            <>
              <SectionTitle>Cần thu</SectionTitle>
              <List strong inset dividers className="!mt-0">
                {collect.map(({ s, waiting, unpaid }) => (
                  <NavListItem key={s.id} href={`/buoi/${s.id}/thu-tien`} strongTitle={false} title={s.title}
                    subtitle={<span className="text-black/60">{fmtDate(s.play_date)}</span>}
                    after={<span className="text-[15px] text-right leading-tight">
                      {waiting > 0 && <span className="block text-amber-800">{waiting} chờ xác nhận</span>}
                      {unpaid > 0 && <span className="block text-black">{unpaid} chưa trả</span>}
                    </span>} />
                ))}
              </List>
            </>
          )}
          {upcoming.length === 0 && past.length === 0 ? (
            <EmptyState
              icon={<IconCalendarFill />}
              title="Chưa có buổi nào"
              text={host ? 'Tạo buổi để mọi người đăng ký, hoặc tạo vote lịch để hỏi trước.' : 'Host tạo buổi xong sẽ hiện ở đây.'}
              action={host ? <Button rounded component={Link} href="/buoi/moi" className="px-6">Tạo buổi</Button> : undefined}
            />
          ) : (
            <>
              <SectionTitle>Sắp tới</SectionTitle>
              {upcoming.length === 0
                ? <p className="px-4 text-[15px] text-black/60">Chưa có buổi sắp tới.</p>
                : <List strong inset dividers className="!mt-0">{upcoming.map((s) => <SessionItem key={s.id} s={s} />)}</List>}
            </>
          )}
          {past.length > 0 && (
            <>
              <button type="button" onClick={() => setShowPast(!showPast)} aria-expanded={showPast}
                className="mt-7 mb-2 px-4 w-full h-11 flex items-center gap-1.5 active:opacity-50">
                <span className="text-[20px] font-bold tracking-tight">Đã chơi</span>
                <span className="text-[17px] text-black/60 tabular">{past.length}</span>
                <IconChevron className={`w-5 h-5 text-black/60 transition-transform ${showPast ? 'rotate-90' : ''}`} />
              </button>
              {showPast && (
                <>
                  <Block className="!my-0">
                    <Segmented strong>
                      {([['week', '7 ngày qua'], ['month', '30 ngày qua'], ['day', 'Theo ngày'], ['all', 'Tất cả']] as const).map(([k, label]) => (
                        <SegmentedButton key={k} active={range === k} onClick={() => setRange(k)}>{label}</SegmentedButton>
                      ))}
                    </Segmented>
                  </Block>
                  {range === 'day' && (
                    <label className="mx-4 mt-2 flex items-center justify-between rounded-2xl bg-white px-4 h-12">
                      <span className="text-[17px]">Ngày</span>
                      <input type="date" aria-label="Chọn ngày" value={day} max={today} onChange={(e) => setDay(e.target.value || today)}
                        className="text-[17px] text-primary bg-transparent tabular" />
                    </label>
                  )}
                  {shown.length
                    ? <List strong inset dividers className="!mt-2">{shown.map((s) => <SessionItem key={s.id} s={s} />)}</List>
                    : <p className="px-4 pt-3 text-[15px] text-black/60">
                        {range === 'week' ? '7 ngày qua chưa có buổi nào.' : range === 'month' ? '30 ngày qua chưa có buổi nào.' : `Không có buổi nào ngày ${fmtDate(day)}.`}
                      </p>}
                </>
              )}
            </>
          )}
        </>
      ))}

      {tab === 'polls' && (polls.loading && !polls.data ? <Block className="text-center"><Preloader /></Block> : (
        <>
          {polls.data?.length === 0 && (
            <EmptyState
              icon={<IconCalendarFill />}
              title="Chưa có vote nào"
              text={host ? 'Hỏi mọi người tuần này đánh ngày nào, chốt được rồi mới đặt sân.' : 'Host tạo vote lịch xong sẽ hiện ở đây.'}
              action={host ? <Button rounded component={Link} href="/vote/moi" className="px-6">Tạo vote</Button> : undefined}
            />
          )}
          {!!polls.data?.length && (
            <List strong inset dividers>
              {polls.data.map((p) => {
                const voters = new Set(p.poll_options.flatMap((o) => o.poll_votes.map((v) => v.user_id ?? v.guest_device)));
                const made = p.poll_options.some((o) => fromOptions.has(o.id));
                return (
                  <NavListItem key={p.id} href={`/v/${p.public_token}`} strongTitle={false} title={p.title}
                    subtitle={<span className="text-black/60">{voters.size} đã vote{p.closed_at ? ' · Đã đóng' : ''}{made ? ' · Đã tạo buổi' : ''}</span>} />
                );
              })}
            </List>
          )}
        </>
      ))}

      <Actions opened={newOpen} onBackdropClick={() => setNewOpen(false)}>
        <ActionsGroup>
          <ActionsButton onClick={() => { setNewOpen(false); router.push('/buoi/moi'); }}>Tạo buổi</ActionsButton>
          <ActionsButton onClick={() => { setNewOpen(false); router.push('/vote/moi'); }}>Tạo vote lịch</ActionsButton>
        </ActionsGroup>
        <ActionsGroup><ActionsButton bold onClick={() => setNewOpen(false)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>
    </Page>
  );
}

function SessionItem({ s }: { s: Row & { status: Status } }) {
  const start = s.start_min ?? (s.session_courts.length ? Math.min(...s.session_courts.map((c) => c.start_min)) : null);
  const bits = [fmtDate(s.play_date), start != null ? toHHMM(start) : null, `${s.registrations.length} người`].filter(Boolean);
  return (
    <NavListItem
      href={`/buoi/${s.id}`}
      strongTitle={false}
      title={s.title}
      subtitle={<span className="text-black/60 tabular">{bits.join(' · ')}</span>}
      after={<StatusChip status={s.status} />}
    />
  );
}
