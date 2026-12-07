'use client';

import { useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HomeCard } from '@/components/Push';
import NavListItem from '@/components/NavListItem';
import { Actions, ActionsButton, ActionsGroup, Block, Button, List, ListInput, Navbar, Page, Preloader, Segmented, SegmentedButton } from 'konsta/react';
import { GlassButton } from '@/components/Glass';
import { Count, EmptyState, SectionTitle } from '@/components/Sections';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { unclaimed, balance } from '@/lib/money';
import { payeeId } from '@/lib/session';
import { fmtDate, inRange, toHHMM, type PastRange } from '@/lib/format';
import { isPollEnded, pollBadge } from '@/lib/poll';
import { vnToday } from '@/lib/play';
import type { Poll, Session, Status } from '@/lib/types';
import TeamSwitcher from '@/components/TeamSwitcher';
import StatusChip, { PollStatusChip } from '@/components/StatusChip';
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

/** For a closed session I run or collect: how many reported a transfer, how many still owe (not counting the payee). */
function toCollect(s: Row) {
  const pid = payeeId(s);
  const people = s.registrations.filter((r) => !pid || r.user_id !== pid);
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
  // Past sessions & ended polls stay folded: most people only look ahead.
  const [showPast, setShowPast] = useState(false);
  const [showEndedPolls, setShowEndedPolls] = useState(false);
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
    .filter((s) => s.status === 'closed' && (s.host_id === user!.id || s.session_cohosts.some((c) => c.user_id === user!.id) || payeeId(s) === user!.id))
    .map((s) => ({ s, ...toCollect(s) }))
    .filter((x) => x.waiting || x.unpaid);
  const fromOptions = new Set(all.filter((s) => s.status !== 'cancelled').map((s) => s.from_option).filter(Boolean));
  const allPolls = polls.data ?? [];
  const activePolls = allPolls.filter((p) => !isPollEnded(p, p.poll_options.map((o) => o.day), today));
  const endedPolls = allPolls.filter((p) => isPollEnded(p, p.poll_options.map((o) => o.day), today));

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={() => Promise.all([sessions.reload(), polls.reload()])} />
      <Navbar
        large
        transparent
        title="Buổi"
        titleClassName="!hidden"
        leftClassName="min-w-0" left={<TeamSwitcher />}
        right={host ? <GlassButton onClick={() => setNewOpen(true)} label="Tạo mới"><IconPlus /></GlassButton> : undefined}
      />
      <Block>
        <Segmented strong rounded>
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
                    subtitle={<span className="text-black/60 dark:text-white/60">{fmtDate(s.play_date)}{waiting > 0 && <span className="text-amber-800 dark:text-amber-400"> · {waiting} chờ xác nhận</span>}</span>}
                    after={unpaid > 0 ? <span className="text-black dark:text-white/92">{unpaid} chưa trả</span> : undefined} />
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
                ? <p className="px-4 text-[15px] text-black/60 dark:text-white/60">Chưa có buổi sắp tới.</p>
                : <List strong inset dividers className="!mt-0">{upcoming.map((s) => <SessionItem key={s.id} s={s} />)}</List>}
            </>
          )}
          {past.length > 0 && (
            <>
              <Button clear rounded onClick={() => setShowPast(!showPast)} aria-expanded={showPast}
                colors={{ textIos: 'text-black dark:text-white/92', textMaterial: 'text-black dark:text-white/92', clearBgIos: 'active:bg-black/5 dark:active:bg-white/10' }}
                className="!mt-7 !mb-2 !h-11 !px-4 !justify-start gap-2 !font-normal">
                <span className="text-[20px] font-semibold">Đã chơi</span>
                <Count n={past.length} />
                <IconChevron className={`w-5 h-5 text-black/60 dark:text-white/60 transition-transform ${showPast ? 'rotate-90' : ''}`} />
              </Button>
              {showPast && (
                <>
                  <Block className="!my-0">
                    <Segmented strong rounded>
                      {([['week', '7 ngày'], ['month', '30 ngày'], ['day', 'Theo ngày'], ['all', 'Tất cả']] as const).map(([k, label]) => (
                        <SegmentedButton key={k} active={range === k} onClick={() => setRange(k)}>{label}</SegmentedButton>
                      ))}
                    </Segmented>
                  </Block>
                  {range === 'day' && (
                    <List strong inset className="!mt-2 !mb-0">
                      <ListInput type="date" label="Ngày" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} inputClassName="tabular" />
                    </List>
                  )}
                  {shown.length
                    ? <List strong inset dividers className="!mt-2">{shown.map((s) => <SessionItem key={s.id} s={s} />)}</List>
                    : <p className="px-4 pt-3 text-[15px] text-black/60 dark:text-white/60">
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
          {allPolls.length === 0 ? (
            <EmptyState
              icon={<IconCalendarFill />}
              title="Chưa có vote nào"
              text={host ? 'Hỏi mọi người tuần này đánh ngày nào, chốt được rồi mới đặt sân.' : 'Host tạo vote lịch xong sẽ hiện ở đây.'}
              action={host ? <Button rounded component={Link} href="/vote/moi" className="px-6">Tạo vote</Button> : undefined}
            />
          ) : (
            <>
              <SectionTitle>Đang diễn ra</SectionTitle>
              {activePolls.length === 0
                ? <p className="px-4 text-[15px] text-black/60 dark:text-white/60">Chưa có vote đang diễn ra.</p>
                : <List strong inset dividers className="!mt-0">{activePolls.map((p) => <PollItem key={p.id} p={p} fromOptions={fromOptions} ended={false} today={today} />)}</List>}
            </>
          )}
          {endedPolls.length > 0 && (
            <>
              <Button clear rounded onClick={() => setShowEndedPolls(!showEndedPolls)} aria-expanded={showEndedPolls}
                colors={{ textIos: 'text-black dark:text-white/92', textMaterial: 'text-black dark:text-white/92', clearBgIos: 'active:bg-black/5 dark:active:bg-white/10' }}
                className="!mt-7 !mb-2 !h-11 !px-4 !justify-start gap-2 !font-normal">
                <span className="text-[20px] font-semibold">Đã kết thúc</span>
                <Count n={endedPolls.length} />
                <IconChevron className={`w-5 h-5 text-black/60 dark:text-white/60 transition-transform ${showEndedPolls ? 'rotate-90' : ''}`} />
              </Button>
              {showEndedPolls && (
                <List strong inset dividers className="!mt-0">
                  {endedPolls.map((p) => <PollItem key={p.id} p={p} fromOptions={fromOptions} ended today={today} />)}
                </List>
              )}
            </>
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

function PollItem({ p, fromOptions, ended, today }: { p: PollRow; fromOptions: Set<string | null>; ended: boolean; today: string }) {
  const voters = new Set(p.poll_options.flatMap((o) => o.poll_votes.map((v) => v.user_id ?? v.guest_device)));
  const made = p.poll_options.some((o) => fromOptions.has(o.id));
  const badge = pollBadge(p, p.poll_options.map((o) => o.day), made, today);
  return (
    <NavListItem
      href={`/v/${p.public_token}`}
      strongTitle={false}
      title={p.title}
      subtitle={<span className="text-black/60 dark:text-white/60 tabular">{voters.size} đã vote{!ended && made && <> · <span className="text-primary font-medium">Đang mở</span></>}</span>}
      after={<PollStatusChip status={badge} />}
    />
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
      subtitle={<span className="text-black/60 dark:text-white/60 tabular">{bits.join(' · ')}</span>}
      after={<StatusChip status={s.status} />}
    />
  );
}
